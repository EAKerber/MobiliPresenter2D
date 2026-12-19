#!/usr/bin/env python3
"""Compare ZIP member contents without extracting files.

CRC and size are a screening index only. Candidate members are streamed through
SHA-256 before they are reported as identical. ZIP metadata is not compared.
"""
import argparse
import collections
import hashlib
import json
import pathlib
import re
import stat
import zipfile

MAX_ENTRIES = 100_000
MAX_MEMBER = 128 * 1024 * 1024
MAX_EXPANDED = 2 * 1024 * 1024 * 1024
CHUNK = 1024 * 1024


def index(archive):
    entries = archive.infolist()
    if len(entries) > MAX_ENTRIES or sum(e.file_size for e in entries) > MAX_EXPANDED:
        raise ValueError("ZIP exceeds inspection budget")
    result = {}
    for entry in entries:
        name = entry.filename
        if entry.is_dir():
            continue
        if (not name or "\x00" in name or "\\" in name or name.startswith("/")
                or re.match(r"^[A-Za-z]:", name)
                or any(p in ("", ".", "..") for p in name.split("/"))
                or name in result or entry.flag_bits & 1
                or stat.S_ISLNK(entry.external_attr >> 16)
                or not 0 <= entry.file_size <= MAX_MEMBER):
            raise ValueError("Unsafe or unsupported ZIP member")
        result[name] = entry
    return result


def digest(archive, entry):
    h = hashlib.sha256()
    size = 0
    with archive.open(entry) as stream:
        for block in iter(lambda: stream.read(CHUNK), b""):
            size += len(block)
            if size > MAX_MEMBER:
                raise ValueError("Expanded member exceeds budget")
            h.update(block)
    if size != entry.file_size:
        raise ValueError("Member size mismatch")
    return h.hexdigest()


def compare(paths):
    if not paths:
        raise ValueError("At least one ZIP is required")
    archives = []
    buckets = collections.defaultdict(list)
    maps = []
    try:
        for n, path in enumerate(paths):
            archive = zipfile.ZipFile(path)
            archives.append(archive)
            members = index(archive)
            maps.append(members)
            for name, entry in members.items():
                buckets[(entry.file_size, entry.CRC)].append((n, name))
        groups = collections.defaultdict(list)
        hashes = {}
        for (size, _), candidates in buckets.items():
            if len(candidates) < 2:
                continue
            for n, name in candidates:
                h = digest(archives[n], maps[n][name])
                hashes[(n, name)] = h
                groups[(size, h)].append({"archive": n, "path": name})
        duplicates = [{"bytes": size, "sha256": h, "members": members}
                      for (size, h), members in sorted(groups.items())
                      if len(members) > 1]
        signatures = collections.defaultdict(list)
        for n, members in enumerate(maps):
            if members and all((n, name) in hashes for name in members):
                signature = tuple(sorted((name, hashes[(n, name)]) for name in members))
                signatures[signature].append(n)
        equivalent = [v for v in signatures.values() if len(v) > 1]
        return {"schema": "M2DZipComparison/1",
                "archives": [{"index": n, "path": str(path), "members": len(maps[n])}
                             for n, path in enumerate(paths)],
                "duplicateMembers": duplicates,
                "equivalentMemberSets": equivalent,
                "redundantUncompressedBytes": sum(g["bytes"] * (len(g["members"]) - 1) for g in duplicates),
                "limits": "Member content and paths only; ZIP metadata and envelope are excluded. No deletion authorization."}
    finally:
        for archive in archives:
            archive.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archives", nargs="+", type=pathlib.Path)
    args = parser.parse_args()
    print(json.dumps(compare(args.archives), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
