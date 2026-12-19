#!/usr/bin/env python3
"""Execute a specifically approved, freshly revalidated evidence cleanup plan.

Only the protected main-branch workflow may invoke this program. Archives
restore member names and bytes, not the original ZIP envelope.
"""
import argparse
import http.client
import json
import os
import pathlib
import re
import sys
import time

import cleanup_review as c
import m2d_evidence_migrate as m
import runner as r

P = pathlib.Path
SCHEMA = "m2d-cleanup-execution/1"
BATCH = 50


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


# Only exact, fixed messages may be published. Never log raw exceptions.
FAILURE_CODES = {
    "other active workflow": "concurrent_workflow",
    "incomplete inventory": "inventory_incomplete",
    "inventory changed while preparing plan": "inventory_changed",
    "state changed while preparing plan": "review_state_changed",
    "refs changed during scan": "references_changed",
    "repository references changed; prepare a new plan": "references_changed",
    "main changed during review": "main_changed",
    "references changed before execution": "references_changed",
    "references changed during execution": "references_changed",
    "plan digest mismatch": "plan_digest",
    "invalid plan": "invalid_plan",
    "invalid candidate": "invalid_candidate",
    "candidate count mismatch": "invalid_plan",
    "receipt or artifact outside visual scope": "protected_artifact",
    "artifact identity changed": "source_changed",
    "run not eligible": "run_not_eligible",
    "manifest changed": "manifest_changed",
    "protected or mixed members": "protected_members",
    "Drive quota": "drive_quota",
    "journal readback failed": "journal_readback",
    "journal mismatch": "journal_mismatch",
    "unresolved deletion intent": "unresolved_intent",
    "delete failed or uncertain": "delete_uncertain",
    "read-only subprocess failed": "read_only_subprocess",
    "incomplete run listing": "run_listing_incomplete",
    "unsupported live identity": "unsupported_identity",
    "unexpected restore contract": "restore_contract",
}


def failure_code(exc):
    return FAILURE_CODES.get(str(exc), "unclassified")


def approved_plan(raw, digest):
    require(re.fullmatch(r"[0-9a-f]{64}", digest) and m.sha_bytes(raw) == digest,
            "plan digest mismatch")
    plan = json.loads(raw)
    require(plan["schema"] == c.SCHEMA and plan["state"] == "review_only"
            and plan["repo"] == r.REPO and plan["inventory_complete"] is True,
            "invalid plan")
    candidates = {}
    for item in plan["candidates"]:
        i = item["artifact"]
        require(isinstance(i.get("name"), str) and not c.is_explicit_receipt(i["name"])
                and c.is_visual_name(i["name"], i.get("run_id")),
                "receipt or artifact outside visual scope")
        require(i["repo"] == r.REPO and re.fullmatch(r"[1-9][0-9]*", i["id"])
                and i["id"] not in candidates, "invalid candidate")
        candidates[i["id"]] = item
    require(len(candidates) == plan["candidate_count"], "candidate count mismatch")
    return plan, candidates


def revalidate(root, drive, approved, candidates):
    """Recheck only the approved identities against current repository state."""
    state = c.refs()
    stalled = c.quiet()
    index = c.scan(root, state, [x["artifact"] for x in candidates.values()])
    proofs = c.receipt_proofs(root, drive)
    cutoff = c.dt.datetime.now(c.dt.timezone.utc) - c.dt.timedelta(days=c.HISTORY_DAYS)
    allowed = {}
    for aid, item in candidates.items():
        i = item["artifact"]
        if c.hold_reason(i, None, state, stalled, index, cutoff):
            continue
        p = m.manifestfile(root, i)
        manifest = m.read_manifest(p)
        if not (r.same_source(i, manifest["artifact"])
                and manifest["restore_scope"] == c.RESTORE_SCOPE
                and m.sha(p) == item["manifest_sha256"] and c.visual_members(manifest)):
            continue
        proof = item["source_proof"]
        if proof.get("kind") == "hosted_receipt":
            valid = proofs.get(aid) == proof
        elif proof.get("kind") == "receipt_digest_alias":
            alias = proof.get("receipt_artifact_id")
            valid = alias in proofs and proofs[alias] == proof.get("source")
            if valid:
                other = m.read_manifest(m.manifestfile(root, {"repo": r.REPO, "id": alias}))
                valid = (other["artifact"]["sha256"] == i["sha256"]
                         and other["artifact"]["bytes"] == i["bytes"]
                         and c.member_map(other) == c.member_map(manifest))
        else:
            valid = False
        if valid:
            allowed[aid] = item
    require(c.refs() == state and c.quiet() == stalled, "references changed before execution")
    return allowed, state, stalled


def verify_live(item, api):
    i = item["artifact"]
    status, _, raw = api.get("/" + i["id"])
    require(status == 200 and r.same_source(i, r.identity(json.loads(raw))),
            "artifact identity changed")
    run = c.gh(r.REPO, "actions/runs/" + i["run_id"])
    require(str(run["id"]) == i["run_id"] and run["head_sha"] == i["head_sha"]
            and run["status"] == "completed" and run["conclusion"] == "success"
            and run["event"] in ("push", "pull_request"), "run not eligible")


def journal_record(item, plan_sha, state):
    return {"schema": SCHEMA, "plan_sha256": plan_sha, "state": state,
            "artifact": item["artifact"], "manifest_sha256": item["manifest_sha256"]}


def write_record(root, drive, item, plan_sha, state):
    record = journal_record(item, plan_sha, state)
    raw = m.canonical(record)
    path = root / "journal.json"
    m.atomic(path, raw)
    rel = journal_path(plan_sha, item["artifact"]["id"], state)
    require(drive.used() + len(raw) + 1_000_000 <= m.CAP, "Drive quota")
    drive.cmd("copyto", str(path), r.REMOTE + rel, "--immutable", "--checksum")
    require(m.sha_bytes(drive.cmd("cat", r.REMOTE + rel)) == m.sha_bytes(raw),
            "journal readback failed")


def journal_path(plan_sha, aid, state):
    require(re.fullmatch(r"[0-9a-f]{64}", plan_sha) and
            re.fullmatch(r"[1-9][0-9]*", aid) and state in ("intent", "deleted"),
            "invalid journal path")
    return f"maintenance-v1/cleanup-executions/{plan_sha}/{state}-{aid}.json"


def read_journal(root, drive, plan_sha, candidates):
    # Copy only this plan's journal into an empty local directory. No sync/delete.
    directory = root / "execution-journal"
    directory.mkdir()
    drive.cmd("copy", r.REMOTE + "maintenance-v1", str(directory),
              "--include", f"cleanup-executions/{plan_sha}/*.json", "--immutable")
    folder = directory / "cleanup-executions" / plan_sha
    done, intents = set(), set()
    if not folder.exists():
        return done, intents
    for path in folder.iterdir():
        match = re.fullmatch(r"(intent|deleted)-([1-9][0-9]*)\.json", path.name)
        require(match and path.is_file() and not path.is_symlink(), "invalid journal")
        state, aid = match.groups()
        require(aid in candidates and json.loads(path.read_bytes()) ==
                journal_record(candidates[aid], plan_sha, state), "journal mismatch")
        (done if state == "deleted" else intents).add(aid)
    require(done <= intents, "missing intent")
    return done, intents


def delete_exact(aid, token):
    require(re.fullmatch(r"[1-9][0-9]*", aid), "invalid artifact ID")
    conn = http.client.HTTPSConnection("api.github.com", timeout=45)
    try:
        conn.request("DELETE", f"/repos/{r.REPO}/actions/artifacts/{aid}",
                     headers={"Authorization": "Bearer " + token,
                              "Accept": "application/vnd.github+json",
                              "X-GitHub-Api-Version": "2022-11-28",
                              "User-Agent": "M2D-evidence-cleanup"})
        response = conn.getresponse()
        response.read()
        require(response.status == 204, "delete failed or uncertain")
    finally:
        conn.close()


def execute(root, drive, api, plan_sha, run_id, attempt):
    require(re.fullmatch(r"[1-9][0-9]*", run_id) and
            re.fullmatch(r"[1-9][0-9]*", attempt) and
            re.fullmatch(r"[0-9a-f]{64}", plan_sha), "invalid approval identity")
    rel = f"maintenance-v1/cleanup-plans/{run_id}-{attempt}-{plan_sha}.json"
    raw = drive.cmd("cat", r.REMOTE + rel)
    approved, candidates = approved_plan(raw, plan_sha)
    done, intents = r.private_call(read_journal, root, drive, plan_sha, candidates)
    # An intent without a receipt may indicate a crash after DELETE. Verify the
    # source still exists before retrying; a missing source requires review.
    for aid in intents - done:
        try:
            verify_live(candidates[aid], api)
        except r.Gone:
            raise RuntimeError("unresolved deletion intent") from None
    allowed, state, stalled = revalidate(root, drive, approved, candidates)
    require(state[r.REPO]["branches"]["main"] == os.environ["GITHUB_SHA"],
            "main changed during review")
    pending = [aid for aid in candidates if aid not in done and aid in allowed]
    require(c.refs() == state and c.quiet() == stalled, "references changed before execution")
    # An archived visual artifact can originate from a failed run. Hold those
    # individually; they must never prevent eligible artifacts from progressing.
    live_pending = []
    for aid in pending:
        try:
            verify_live(allowed[aid], api)
        except RuntimeError as exc:
            if str(exc) != "run not eligible":
                raise
        else:
            live_pending.append(aid)
    pending = live_pending
    deleted = 0
    for position, aid in enumerate(pending[:BATCH]):
        if position and position % 10 == 0:
            require(c.refs() == state and c.quiet() == stalled,
                    "references changed during execution")
        item = allowed[aid]
        # Recheck the exact source and completed run immediately before deletion.
        verify_live(item, api)
        p = m.manifestfile(root, item["artifact"])
        require(m.sha(p) == item["manifest_sha256"], "manifest changed")
        require(c.visual_members(m.read_manifest(p)), "protected or mixed members")
        if aid not in intents:
            r.private_call(write_record, root, drive, item, plan_sha, "intent")
        verify_live(item, api)
        delete_exact(aid, api.token)
        r.private_call(write_record, root, drive, item, plan_sha, "deleted")
        deleted += 1
        time.sleep(1)  # Pace mutating API requests.
    return {"deleted": deleted, "completed": len(done) + deleted,
            "remaining_eligible": len(pending) - deleted,
            "held": len(candidates) - len(done) - len(pending)}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--store", required=True, type=P)
    args = p.parse_args()
    stage = "authorization"
    try:
        require(os.environ.get("GITHUB_REPOSITORY") == r.REPO and
                os.environ.get("GITHUB_REF") == "refs/heads/main" and
                os.environ.get("GITHUB_EVENT_NAME") == "workflow_dispatch" and
                os.environ.get("CONFIRM_MEMBER_ONLY") == "true", "wrong execution context")
        plan_sha = os.environ["PLAN_SHA256"]
        require(os.environ.get("CAMPAIGN_SHA") == os.environ.get("GITHUB_SHA"),
                "main changed")
        stage = "hydrate"
        args.store.mkdir(parents=True, exist_ok=True)
        m.FOLDER = r.private_call(r.discover_folder, P(os.environ["RCLONE_CONFIG"]))
        drive = m.Drive(r.REMOTE)
        r.private_call(r.hydrate, args.store, drive)
        api = r.ReadOnlyAPI(os.environ["GH_TOKEN"], time.time() + r.WORK_SECONDS)
        try:
            stage = "review_and_execute"
            result = r.private_call(execute, args.store, drive, api, plan_sha,
                                    os.environ["PLAN_RUN_ID"], os.environ["PLAN_ATTEMPT"])
        finally:
            api.close()
        r.emit("cleanup_result", **result)
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as out:
                out.write("continue_campaign=" +
                          ("true" if result["deleted"] and result["remaining_eligible"] else "false") + "\n")
    except Exception as exc:
        # Do not expose credentials, signed URLs, paths, or private plan data.
        r.emit("cleanup_stopped", stage_failed=stage, error_type=type(exc).__name__,
               failure_code=failure_code(exc))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
