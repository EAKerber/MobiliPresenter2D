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

def main():
    api = r.ReadOnlyAPI(os.environ["GH_TOKEN"], time.time() + 5400)
    try:
        items = c.scoped_inventory(api, consolidated=True)
    finally:
        api.close()
    state = c.refs()
    active = c.active_heads()
    emit("inventory", count=len(items), bytes=sum(x["bytes"] for x in items),
         scope="consolidated visual families", global_inventory_complete=False)
    with tempfile.TemporaryDirectory() as temp:
        index = c.scan(pathlib.Path(temp), state, items)
        counts = collections.Counter()
        sizes = collections.Counter()
        batches = []
        batch, size = [], 0
        for item in sorted(items, key=lambda x: (-x["bytes"], int(x["id"]))):
            reason = c.hold_reason(item, None, state, active, index, dt.datetime.now(dt.timezone.utc))
            run = None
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
            reason = reason or "requires_archive_and_original_verification"
            counts[reason] += 1
            sizes[reason] += item["bytes"]
            refs = references(index, item)
            emit("artifact_map", id=item["id"], name=item["name"], bytes=item["bytes"],
                 run_id=item["run_id"], reason=reason,
                 run_event=run.get("event") if run else None,
                 run_conclusion=run.get("conclusion") if run else None,
                 reference_count=len(refs), references=refs[:10])
            if reason == "requires_archive_and_original_verification":
                if batch and (len(batch) >= 200 or size + item["bytes"] > 2000000000):
                    batches.append({"ids": batch, "bytes": size})
                    batch, size = [], 0
                batch.append(item["id"])
                size += item["bytes"]
        if batch:
            batches.append({"ids": batch, "bytes": size})
        if c.refs() != state:
            raise RuntimeError("references changed; discard this map")
        emit("summary", counts=dict(counts), bytes=dict(sizes),
             tentative_batches=batches, deletion_authorized=False,
             note="Existing cleanup must independently validate manifests, original ZIP members and run gates.")
if __name__ == "__main__":
    main()
