"""Read-only comparison of original GitHub ZIP member bytes."""
import collections
import hashlib
import json
import pathlib
import stat
import tempfile
import zipfile

import cleanup_review as c
import runner as r
import m2d_evidence_migrate as m


def member_fingerprint(path, item):
    if path.stat().st_size != item["bytes"] or m.sha(path) != item["sha256"]:
        raise ValueError("source identity")
    members = {}
    with zipfile.ZipFile(path) as archive:
        entries = archive.infolist()
        if len(entries) > m.MAX_ENTRIES or sum(e.file_size for e in entries) > m.MAX_EXPANDED:
            raise ValueError("archive limits")
        for entry in entries:
            if entry.is_dir():
                continue
            m.safe_name(entry.filename)
            if (entry.filename in members or stat.S_ISLNK(entry.external_attr >> 16)
                    or entry.flag_bits & 1 or entry.file_size > m.MAX_MEMBER):
                raise ValueError("unsafe member")
            data = m.get_member(archive, entry)
            members[entry.filename] = (hashlib.sha256(data).hexdigest(), len(data))
    if not members or not c.eligible_members(item, {"members": [{"path": p, "sha256": h, "size": n} for p, (h, n) in members.items()]}):
        raise ValueError("outside eligible member scope")
    raw = json.dumps(sorted(members.items()), ensure_ascii=True, separators=(",", ":")).encode()
    return hashlib.sha256(raw).hexdigest()


def compare(items, candidate_ids, api, emit):
    # Equal ZIP size is a discovery filter only. A match requires every member's
    # name, size and SHA-256 to agree after both original ZIPs are verified.
    sizes = {i["bytes"] for i in items if i["id"] in candidate_ids}
    cohort = [i for i in items if i["bytes"] in sizes]
    groups = collections.defaultdict(list)
    failures = collections.Counter()
    with tempfile.TemporaryDirectory() as tmp:
        path = pathlib.Path(tmp) / "source.zip"
        for item in sorted(cohort, key=lambda i: int(i["id"])):
            try:
                r.download(api.download_url(item["id"]), item, path)
                fingerprint = member_fingerprint(path, item)
                groups[fingerprint].append(item)
            except (RuntimeError, ValueError, OSError, zipfile.BadZipFile) as exc:
                failures[type(exc).__name__] += 1
            finally:
                path.unlink(missing_ok=True)
    count = size = 0
    for fingerprint, group in groups.items():
        if len(group) < 2:
            continue
        # Always retain one original, preferring an artifact outside the
        # candidate set. This output is diagnostic and cannot authorize deletion.
        survivor = min(group, key=lambda i: (i["id"] in candidate_ids, int(i["id"])))
        for item in group:
            if item["id"] == survivor["id"] or item["id"] not in candidate_ids:
                continue
            count += 1
            size += item["bytes"]
            emit("original_member_match", id=item["id"], keep_id=survivor["id"],
                 bytes=item["bytes"], member_fingerprint=fingerprint)
    emit("original_comparison_summary", inspected=sum(map(len, groups.values())),
         attempted=len(cohort), failures=dict(failures), candidate_matches=count,
         candidate_bytes=size, deletion_authorized=False,
         note="Drive pack readback and production gates remain required.")
