#!/usr/bin/env python3
"""Read-only retention map. Never downloads or deletes artifact content."""
import collections
import datetime as dt
import json
import os
import pathlib
import sys
import tempfile
import time

sys.path.insert(0, str(pathlib.Path(".audit-baseline/tools/evidence_maintenance").resolve()))
import cleanup_review as c
import runner as r
from git_metadata_policy import metadata_index, classify
from original_members import compare

def emit(stage, **values):
    print(json.dumps({"stage": stage, **values}, sort_keys=True), flush=True)

def references(index, item):
    found = []
    for kind, key in zip(("artifact_id", "artifact_name", "run_id", "head_sha"), c.artifact_tokens(item)):
        for hit in index.hits.get(key, []):
            if hit.get("historical") and not hit.get("consumer") and not hit.get("dependency_cue"):
                continue
            found.append({"kind": kind, "source": hit["source"], "line": hit["line"],
                          "consumer": hit["consumer"], "dependency": hit["dependency_cue"],
                          "historical": hit["historical"], "narrative": hit["narrative"],
                          "line_sha256": hit["sha256"]})
    return found

def active_heads():
    from urllib.request import Request, build_opener
    from urllib.error import HTTPError, URLError
    import github_readonly as g
    active, complete = {}, True
    opener = build_opener(g.NoRedirect())
    own = os.environ["GITHUB_RUN_ID"]
    for repo in c.REPOS:
        for status in ("queued", "in_progress", "requested", "waiting", "pending"):
            url = g.checked_url("https://api.github.com/repos/" + repo +
                                "/actions/runs?status=" + status + "&per_page=100", repo)
            seen, expected = set(), None
            while url and len(seen) < 1000:
                req = Request(url, headers={"Authorization": "Bearer " + os.environ["GH_TOKEN"],
                                           "Accept": "application/vnd.github+json",
                                           "User-Agent": "MobiliPresenter2D-retention-map"})
                try:
                    with opener.open(req, timeout=30) as response:
                        data = json.load(response)
                        link = g.next_page(response.headers.get("Link", ""))
                except (HTTPError, URLError, TimeoutError):
                    complete = False
                    break
                if expected is None:
                    expected = data["total_count"]
                elif expected != data["total_count"]:
                    complete = False
                for run in data["workflow_runs"]:
                    rid = str(run["id"])
                    if rid in seen:
                        complete = False
                    seen.add(rid)
                    if repo == r.REPO and rid == own:
                        continue
                    active[repo + ":" + rid] = {"head_sha": run["head_sha"]}
                url = g.following_url(link, url, repo) if link else None
            if url or expected != len(seen):
                complete = False
            emit("active_inventory", repo=repo, status=status, observed=len(seen), expected=expected)
    return active, complete

def semantic_references(index, item):
    import re
    seen, direct, executable, head_code, counts = set(), [], [], [], collections.Counter()
    for kind, key in zip(("artifact_id", "artifact_name", "run_id", "head_sha"), c.artifact_tokens(item)):
        for hit in index.hits.get(key, []):
            source = hit["source"]
            match = re.match(r"^([^@]+)@([0-9a-f]{40}):(.+):(\d+)$", source)
            if match:
                repo, sha, path, line = match.groups()
                suffix = pathlib.PurePosixPath(path).suffix.lower()
                category = ("workflow" if path.startswith(".github/workflows/") else
                            "code" if suffix in {".py", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".ps1", ".sh", ".yml", ".yaml"} else
                            "test" if path.startswith("tests/") else
                            "data" if suffix == ".json" else "document")
                if path.startswith("tests/"):
                    category = "test"
                identity = (kind, repo, path, line)
            else:
                category = "discussion"
                identity = (kind, source)
            if identity in seen:
                continue
            seen.add(identity)
            counts[kind + "/" + category] += 1
            record = {"kind": kind, "source": source, "consumer": hit["consumer"],
                      "dependency": hit["dependency_cue"], "historical": hit["historical"]}
            if kind == "head_sha" and category in ("workflow", "code", "test"):
                head_code.append(record)
            if kind != "head_sha" and category in ("workflow", "code"):
                direct.append(record)
            if category in ("workflow", "code") and hit["consumer"]:
                executable.append(record)
    return {"counts": dict(counts), "direct_code": direct, "consumer_code": executable, "head_code": head_code}

def main():
    api = r.ReadOnlyAPI(os.environ["GH_TOKEN"], time.time() + 5400)
    try:
        items = c.scoped_inventory(api, consolidated=True)
    finally:
        api.close()
    state = c.refs()
    active, active_complete = active_heads()
    emit("inventory", count=len(items), bytes=sum(x["bytes"] for x in items),
         scope="consolidated visual families", global_inventory_complete=False)
    with tempfile.TemporaryDirectory() as temp:
        c.References = metadata_index(c.References)
        index = c.scan(pathlib.Path(temp), state, items)
        counts = collections.Counter()
        sizes = collections.Counter()
        candidate_ids = set()
        batches = []
        batch, size = [], 0
        for item in sorted(items, key=lambda x: (-x["bytes"], int(x["id"]))):
            reason = c.hold_reason(item, None, state, active, index, dt.datetime.now(dt.timezone.utc))
            run = None
            if reason == "operational_or_unclear_reference":
                policy = classify(item, index)
                if policy == "commit_metadata_only":
                    reason = None
                else:
                    reason = policy
            if reason is None:
                run = c.gh(r.REPO, "actions/runs/" + item["run_id"])
                if run.get("head_sha") != item["head_sha"] or str(run.get("id")) != item["run_id"]:
                    reason = "run_identity"
                elif run.get("status") != "completed":
                    reason = "run_incomplete"
                elif run.get("conclusion") not in ("success", "failure"):
                    reason = "run_other_conclusion"
                elif run.get("event") not in ("push", "pull_request"):
                    reason = "run_dispatch" if run.get("event") == "workflow_dispatch" else "run_other_event"
            reason = reason or ("requires_archive_and_original_verification" if active_complete else "active_inventory_incomplete")
            counts[reason] += 1
            sizes[reason] += item["bytes"]
            refs = references(index, item)
            if reason == "operational_or_unclear_reference":
                emit("semantic_map", id=item["id"], bytes=item["bytes"], **semantic_references(index, item))
            emit("artifact_map", id=item["id"], name=item["name"], bytes=item["bytes"],
                 run_id=item["run_id"], reason=reason,
                 run_event=run.get("event") if run else None,
                 run_conclusion=run.get("conclusion") if run else None,
                 reference_count=len(refs), references=refs[:10])
            if reason == "requires_archive_and_original_verification":
                candidate_ids.add(item["id"])
                if batch and (len(batch) >= 200 or size + item["bytes"] > 2000000000):
                    batches.append({"ids": batch, "bytes": size})
                    batch, size = [], 0
                batch.append(item["id"])
                size += item["bytes"]
        if batch:
            batches.append({"ids": batch, "bytes": size})
        if active_complete and candidate_ids:
            download_api = r.ReadOnlyAPI(os.environ["GH_TOKEN"], time.time() + 5400)
            try:
                compare(items, candidate_ids, download_api, emit)
            finally:
                download_api.close()
        if c.refs() != state:
            raise RuntimeError("references changed; discard this map")
        emit("summary", counts=dict(counts), bytes=dict(sizes),
             tentative_batches=batches, active_inventory_complete=active_complete, deletion_authorized=False,
             note="Existing cleanup must independently validate manifests, original ZIP members and run gates.")
if __name__ == "__main__":
    main()
