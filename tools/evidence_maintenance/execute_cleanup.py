#!/usr/bin/env python3
"""Execute a specifically approved, freshly revalidated evidence cleanup plan.

Only the protected main-branch workflow may invoke this program. Archives
restore member names and bytes, not the original ZIP envelope.
"""
import argparse
import collections
import http.client
import json
import os
import pathlib
import re
import sys
import tempfile
import time

import cleanup_review as c
import m2d_evidence_migrate as m
import runner as r

P = pathlib.Path
SCHEMA = "m2d-cleanup-execution/1"
BATCH = 200
BATCH_BYTES = 2_000_000_000
SCOPED_PLAN_NAMES = ("generated_current_asset_review_v1", c.FOCUS_SCOPE, c.BROWSER_SCOPE, c.CONSOLIDATED_SCOPE)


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
    "GitHub transient read failed": "github_transient_read",
    "missing rate headers": "github_rate_metadata_missing",
    "missing signed URL": "github_signed_url_missing",
    "invalid three-part plan": "invalid_plan",
    "invalid cleanup part": "invalid_plan",
    "artifact outside consolidated scope": "protected_artifact",
}


def failure_code(exc):
    # Only fixed known keys; do not publish arbitrary dictionary keys or values.
    if isinstance(exc, KeyError) and exc.args:
        if exc.args[0] in ('x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset'):
            return 'github_rate_metadata_missing'
        if exc.args[0] == 'location':
            return 'github_signed_url_missing'
    return c.READ_FAILURE_CODES.get(str(exc).lower(), FAILURE_CODES.get(str(exc), "unclassified"))


def approved_plan(raw, digest):
    require(re.fullmatch(r"[0-9a-f]{64}", digest) and m.sha_bytes(raw) == digest,
            "plan digest mismatch")
    plan = json.loads(raw)
    require(plan["schema"] == c.SCHEMA and plan["state"] == "review_only"
            and plan["repo"] == r.REPO and (plan["inventory_complete"] is True or
                (plan.get("scope") in SCOPED_PLAN_NAMES and plan.get("scope_verified") is True)),
            "invalid plan")
    candidates = {}
    for item in plan["candidates"]:
        i = item["artifact"]
        require(isinstance(i.get("name"), str) and not c.is_explicit_receipt(i["name"])
                and c.is_visual_name(i["name"], i.get("run_id")),
                "receipt or artifact outside visual scope")
        if plan.get("scope") == c.FOCUS_SCOPE:
            require(c.is_focus_name(i["name"], i.get("run_id")), "artifact outside focus scope")
        if plan.get("scope") == c.BROWSER_SCOPE:
            require(c.browser_family(i["name"], i.get("run_id")), "artifact outside browser scope")
        if plan.get("scope") == c.CONSOLIDATED_SCOPE:
            require(c.consolidated_name(i["name"], i.get("run_id")) and
                    item["source_proof"].get("kind") == "source_zip_recheck", "artifact outside consolidated scope")
        require(i["repo"] == r.REPO and re.fullmatch(r"[1-9][0-9]*", i["id"])
                and i["id"] not in candidates, "invalid candidate")
        candidates[i["id"]] = item
    require(len(candidates) == plan["candidate_count"], "candidate count mismatch")
    policy = plan.get('duplicate_policy')
    require(policy in (None, c.DUPLICATE_POLICY), 'invalid duplicate policy')
    if policy:
        require(plan.get('scope') == c.CONSOLIDATED_SCOPE, 'invalid duplicate scope')
    for item in candidates.values():
        retained = item.get('retained_artifact')
        if policy:
            require(isinstance(retained, dict) and retained.get('repo') == r.REPO and
                    re.fullmatch(r'[1-9][0-9]*', retained.get('id', '')) and retained['id'] not in candidates and
                    re.fullmatch(r'[0-9a-f]{64}', item.get('retained_manifest_sha256', '')), 'invalid retained artifact')
        else:
            require(retained is None and 'retained_manifest_sha256' not in item, 'unexpected retained artifact')
    if plan.get("scope") == c.CONSOLIDATED_SCOPE:
        chosen, overflow, parts = c.partition_three(list(candidates.values()))
        require(not overflow and len(chosen) == len(candidates) and plan.get("parts") == parts and
                plan.get("candidate_bytes") == sum(p["bytes"] for p in parts), "invalid three-part plan")
    return plan, candidates


def select_part(plan, candidates, part):
    if plan.get("scope") == c.CONSOLIDATED_SCOPE:
        require(type(part) is int and 1 <= part <= c.PART_COUNT, "invalid cleanup part")
        require(plan.get("main_sha") == os.environ.get("GITHUB_SHA"), "main changed")
        return {aid: candidates[aid] for aid in plan["parts"][part - 1]["ids"]}
    require(part is None, "invalid cleanup part")
    return candidates


def hydrate_approved(root, drive, plan_sha, run_id, attempt, part=None):
    """Read back only pinned manifests and their content-addressed packs."""
    require(re.fullmatch(r"[1-9][0-9]*", run_id) and
            re.fullmatch(r"[1-9][0-9]*", attempt) and
            re.fullmatch(r"[0-9a-f]{64}", plan_sha), "invalid approval identity")
    rel = f"maintenance-v1/cleanup-plans/{run_id}-{attempt}-{plan_sha}.json"
    plan, candidates = approved_plan(drive.cmd("cat", r.REMOTE + rel), plan_sha)
    candidates = select_part(plan, candidates, part)
    drive.identity()
    base = root / "archive"
    base.mkdir(parents=True, exist_ok=True)
    identities = [x["artifact"] for x in candidates.values()]
    for item in candidates.values():
        if plan.get('duplicate_policy'):
            identities.append(item['retained_artifact'])
        proof = item["source_proof"]
        if proof.get("kind") == "receipt_digest_alias":
            alias = proof.get("receipt_artifact_id", "")
            require(re.fullmatch(r"[1-9][0-9]*", alias), "invalid candidate")
            identities.append({"repo": r.REPO, "id": alias})
    paths = sorted({m.manifestfile(root, i).relative_to(base).as_posix() for i in identities})
    if part is not None and not candidates:
        return
    require(paths and all(m.valid_archive_rel(p) for p in paths), "invalid candidate")
    drive.readback_batch(base, paths)
    manifests = [m.read_manifest(base / p) for p in paths]
    require(all(m.manifestfile(root, x["artifact"]) == base / p
                for p, x in zip(paths, manifests)), "manifest changed")

def hydrate_packs(root, drive, items):
    base = root / "archive"
    manifests = []
    for item in items:
        manifest = m.read_manifest(m.manifestfile(root, item['artifact']))
        manifests.append(manifest)
        if 'retained_artifact' in item:
            path = m.manifestfile(root, item['retained_artifact'])
            retained = m.read_manifest(path)
            require(m.sha(path) == item['retained_manifest_sha256'] and
                    r.same_source(item['retained_artifact'], retained['artifact']) and
                    retained['restore_scope'] == c.RESTORE_SCOPE and
                    c.member_map(manifest) == c.member_map(retained), 'retained manifest mismatch')
            manifests.append(retained)
    packs = sorted({entry["pack"] for manifest in manifests for entry in manifest["members"]})
    rels = ["packs/" + h + ".zip" for h in packs]
    require(rels and all(m.valid_archive_rel(p) for p in rels), "manifest changed")
    drive.readback_batch(base, rels)
    cache = set()
    for manifest in manifests:
        m.validate_manifest(root, manifest, cache)


def approved_proofs(root, drive, candidates):
    """Verify only the immutable receipts named by the approved plan."""
    receipts, proofs = {}, {}
    for aid, item in candidates.items():
        proof = item["source_proof"]
        if proof.get("kind") == "source_zip_recheck":
            continue
        if proof.get("kind") == "hosted_receipt":
            target, receipt_proof = aid, proof
        elif proof.get("kind") == "receipt_digest_alias":
            target, receipt_proof = proof["receipt_artifact_id"], proof["source"]
        else:
            raise RuntimeError("invalid candidate")
        require(re.fullmatch(r"[1-9][0-9]*", target), "invalid candidate")
        rel = receipt_proof["receipt"]
        match = re.fullmatch(r"maintenance-v1/runs/([1-9][0-9]*)-([1-9][0-9]*)/batch-([1-4])\.json", rel)
        require(match and receipt_proof["kind"] == "hosted_receipt", "invalid candidate")
        if rel not in receipts:
            raw = drive.cmd("cat", r.REMOTE + rel)
            receipt = json.loads(raw)
            require(m.sha_bytes(raw) == receipt_proof["receipt_sha256"] and
                    receipt["schema"] == "m2d-hosted-migration-receipt/1" and
                    (receipt["run_id"], receipt["attempt"], str(receipt["batch"])) == match.groups()
                    and receipt["deletion_authorized"] is False
                    and receipt["publication"]["status"] == "published_verified",
                    "receipt changed")
            receipts[rel] = receipt
        receipt = receipts[rel]
        rows = [x for x in receipt["newly_verified_originals"] if x["artifact"]["id"] == target]
        require(len(rows) == 1, "receipt changed")
        row = rows[0]
        p = m.manifestfile(root, {"repo": r.REPO, "id": target})
        manifest = m.read_manifest(p)
        name = p.relative_to(root / "archive").as_posix()
        require(r.same_source(row["artifact"], manifest["artifact"]) and
                m.sha(p) == receipt_proof["manifest_sha256"] == row["manifest_sha256"]
                == receipt["publication"]["files_sha256"][name], "receipt changed")
        proofs[target] = receipt_proof
    return proofs


def revalidate(root, drive, approved, candidates):
    """Recheck only the approved identities against current repository state."""
    state = c.refs()
    scoped = approved.get("scope") in SCOPED_PLAN_NAMES
    stalled = c.active_heads() if scoped else c.quiet()
    index = c.scan(root, state, [x["artifact"] for x in candidates.values()])
    index.allow_commit_metadata = approved.get('duplicate_policy') == c.DUPLICATE_POLICY
    proofs = approved_proofs(root, drive, candidates)
    cutoff = c.dt.datetime.now(c.dt.timezone.utc) - c.dt.timedelta(days=c.HISTORY_DAYS)
    allowed, reasons = {}, collections.Counter()
    for aid, item in candidates.items():
        i = item["artifact"]
        reason = c.hold_reason(i, None, state, stalled, index, cutoff)
        if reason:
            reasons[reason] += 1
            continue
        p = m.manifestfile(root, i)
        manifest = m.read_manifest(p)
        if not (r.same_source(i, manifest["artifact"])
                and manifest["restore_scope"] == c.RESTORE_SCOPE
                and m.sha(p) == item["manifest_sha256"] and c.eligible_members(i, manifest)):
            reasons["manifest_or_scope"] += 1
            continue
        proof = item["source_proof"]
        if proof.get("kind") == "hosted_receipt":
            valid = proofs.get(aid) == proof
        elif proof.get("kind") == "source_zip_recheck":
            valid = True  # Verified against the original immediately before DELETE.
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
        else:
            reasons["receipt_proof"] += 1
    require(c.refs() == state, "references changed before execution")
    if scoped:
        current = c.active_heads()
        for aid in list(allowed):
            if any(x["head_sha"] == allowed[aid]["artifact"]["head_sha"] for x in current.values()):
                del allowed[aid]
                reasons["active_head"] += 1
    else:
        require(c.quiet() == stalled, "references changed before execution")
    return allowed, state, stalled, reasons


class RunIneligible(RuntimeError):
    def __init__(self, reason):
        super().__init__("run not eligible")
        self.reason = reason


def run_hold_reason(run, artifact):
    if str(run.get("id")) != artifact["run_id"]:
        return "run_id_mismatch"
    if run.get("head_sha") != artifact["head_sha"]:
        return "run_sha_mismatch"
    if run.get("status") != "completed":
        return "run_incomplete"
    # Failed historical browser runs can still be preserved by the verified
    # Drive receipt. Current references and site paths remain protected.
    conclusion = run.get("conclusion")
    if conclusion not in ("success", "failure"):
        return "run_other_conclusion"
    event = run.get("event")
    if event not in ("push", "pull_request"):
        return "run_dispatch" if event == "workflow_dispatch" else "run_other_event"
    return None


def verify_live(item, api):
    i = item["artifact"]
    status, _, raw = api.get("/" + i["id"])
    require(status == 200 and r.same_source(i, r.identity(json.loads(raw))),
            "artifact identity changed")
    run = c.gh(r.REPO, "actions/runs/" + i["run_id"])
    reason = run_hold_reason(run, i)
    if reason:
        raise RunIneligible(reason)


def verify_original(root, item, api):
    if item["source_proof"]["kind"] != "source_zip_recheck":
        return
    i = item["artifact"]
    manifest = m.read_manifest(m.manifestfile(root, i))
    # Fetch the original through GitHub's signed URL and compare every member.
    # Neither the signed URL nor filenames are published.
    with tempfile.TemporaryDirectory() as tmp:
        path = P(tmp) / "original.zip"
        r.download(api.download_url(i["id"]), i, path)
        c.check_original(path, i, manifest)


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


def bounded_batch(pending, allowed):
    size = 0
    for aid in pending[:BATCH]:
        n = allowed[aid]["artifact"]["bytes"]
        if size + n > BATCH_BYTES:
            break
        size += n
        yield aid


def execution_guard(state, stalled, scoped, items):
    require(c.refs() == state, "references changed before execution")
    if scoped:
        active = c.active_heads()
        heads = {x["head_sha"] for x in active.values()}
        require(not any(x["artifact"]["head_sha"] in heads for x in items),
                "references changed before execution")
    else:
        require(c.quiet() == stalled, "references changed before execution")


def execute(root, drive, api, plan_sha, run_id, attempt, part=None):
    require(re.fullmatch(r"[1-9][0-9]*", run_id) and
            re.fullmatch(r"[1-9][0-9]*", attempt) and
            re.fullmatch(r"[0-9a-f]{64}", plan_sha), "invalid approval identity")
    rel = f"maintenance-v1/cleanup-plans/{run_id}-{attempt}-{plan_sha}.json"
    raw = drive.cmd("cat", r.REMOTE + rel)
    approved, all_candidates = approved_plan(raw, plan_sha)
    candidates = select_part(approved, all_candidates, part)
    done, intents = r.private_call(read_journal, root, drive, plan_sha, all_candidates)
    # An intent without a receipt may indicate a crash after DELETE. Verify the
    # source still exists before retrying; a missing source requires review.
    for aid in intents - done:
        try:
            verify_live(all_candidates[aid], api)
        except r.Gone:
            raise RuntimeError("unresolved deletion intent") from None
    part_done = done & candidates.keys()
    if part is not None and not candidates:
        return {"deleted": 0, "completed": len(done), "part": part, "part_completed": 0,
                "remaining_eligible": 0, "held": 0, "held_reasons": {}}
    allowed, state, stalled, reasons = revalidate(root, drive, approved, candidates)
    require(state[r.REPO]["branches"]["main"] == os.environ["GITHUB_SHA"],
            "main changed during review")
    pending = [aid for aid in candidates if aid not in done and aid in allowed]
    scoped = approved.get("scope") in SCOPED_PLAN_NAMES
    execution_guard(state, stalled, scoped, [allowed[aid] for aid in pending])
    # An archived visual artifact can originate from a failed run. Hold those
    # individually; they must never prevent eligible artifacts from progressing.
    live_pending = []
    for aid in pending:
        try:
            verify_live(allowed[aid], api)
        except RuntimeError as exc:
            if str(exc) != "run not eligible":
                raise
            reason = exc.reason if isinstance(exc, RunIneligible) else "run_not_eligible"
            reasons[reason] = reasons.get(reason, 0) + 1
        else:
            live_pending.append(aid)
    pending = live_pending
    deleted = 0
    batch = list(pending) if part is not None else list(bounded_batch(pending, allowed))
    if batch:
        r.private_call(hydrate_packs, root, drive, [allowed[aid] for aid in batch])
    for position, aid in enumerate(batch):
        if position and position % 10 == 0:
            execution_guard(state, stalled, scoped, [allowed[x] for x in pending[position:]])
        item = allowed[aid]
        # Recheck the exact source and completed run immediately before deletion.
        verify_live(item, api)
        p = m.manifestfile(root, item["artifact"])
        require(m.sha(p) == item["manifest_sha256"], "manifest changed")
        require(c.eligible_members(item["artifact"], m.read_manifest(p)), "protected or mixed members")
        verify_original(root, item, api)
        if approved.get('duplicate_policy'):
            retained = item['retained_artifact']
            retained_item = {'artifact': retained, 'source_proof': {'kind': 'source_zip_recheck'}}
            status, _, raw = api.get('/' + retained['id'])
            require(status == 200 and r.same_source(retained, r.identity(json.loads(raw))), 'retained identity changed')
            retained_path = m.manifestfile(root, retained)
            retained_manifest = m.read_manifest(retained_path)
            source_manifest = m.read_manifest(p)
            require(m.sha(retained_path) == item['retained_manifest_sha256'] and
                    r.same_source(retained, retained_manifest['artifact']) and
                    c.member_map(source_manifest) == c.member_map(retained_manifest), 'retained manifest mismatch')
            verify_original(root, retained_item, api)
        if aid not in intents:
            r.private_call(write_record, root, drive, item, plan_sha, "intent")
        verify_live(item, api)
        delete_exact(aid, api.token)
        r.private_call(write_record, root, drive, item, plan_sha, "deleted")
        deleted += 1
        time.sleep(1)  # Pace mutating API requests.
    return {"deleted": deleted, "completed": len(done) + deleted,
            **({"part": part, "part_completed": len(part_done) + deleted} if part is not None else {}),
            "remaining_eligible": len(pending) - deleted,
            "held": len(candidates) - len(part_done) - len(pending),
            "held_reasons": dict(reasons)}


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
        part_text = os.environ.get("CLEANUP_PART", "")
        require(not part_text or part_text in ("1", "2", "3"), "invalid cleanup part")
        part = int(part_text) if part_text else None
        require(os.environ.get("CAMPAIGN_SHA") == os.environ.get("GITHUB_SHA"),
                "main changed")
        stage = "hydrate"
        args.store.mkdir(parents=True, exist_ok=True)
        m.FOLDER = r.private_call(r.discover_folder, P(os.environ["RCLONE_CONFIG"]))
        drive = m.Drive(r.REMOTE)
        r.private_call(hydrate_approved, args.store, drive, plan_sha,
                       os.environ["PLAN_RUN_ID"], os.environ["PLAN_ATTEMPT"], part)
        api = r.ReadOnlyAPI(os.environ["GH_TOKEN"], time.time() + r.WORK_SECONDS)
        try:
            stage = "review_and_execute"
            result = r.private_call(execute, args.store, drive, api, plan_sha,
                                    os.environ["PLAN_RUN_ID"], os.environ["PLAN_ATTEMPT"], part)
        finally:
            api.close()
        r.emit("cleanup_result", **result)
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as out:
                out.write("continue_campaign=" +
                          ("true" if part is None and result["deleted"] and result["remaining_eligible"] else "false") + "\n")
    except Exception as exc:
        # Do not expose credentials, signed URLs, paths, or private plan data.
        r.emit("cleanup_stopped", stage_failed=stage, error_type=type(exc).__name__,
               failure_code=failure_code(exc))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

