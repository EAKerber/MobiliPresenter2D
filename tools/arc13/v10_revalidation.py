"""Verify the bounded v1.0 carry-forward of historical ARC-13 dispositions."""

import difflib
import functools
import hashlib
import json
import subprocess
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BASE = "9e046a7644a1dacdee844f402ef6d03167496b1d"
MANIFEST = ROOT / "docs/architecture/arc13/v10-source-revalidation.json"
INVENTORY = "architecture/arc13/ui-text-candidates.json"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def normalize(data):
    return data.replace(b"\r\n", b"\n")


def blob(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()


@functools.lru_cache(maxsize=None)
def historical(path):
    require(not Path(path).is_absolute() and ".." not in Path(path).parts, "invalid historical path")
    return subprocess.check_output(["git", "show", BASE + ":" + path], cwd=ROOT)


def load(overlay_path):
    if not MANIFEST.exists():
        return None
    manifest = json.loads(MANIFEST.read_bytes())
    require(manifest["schema"] == "M2DARC13SourceRevalidation/1" and manifest["baselineCommit"] == BASE,
            "unexpected v10 revalidation baseline")
    name = overlay_path.relative_to(ROOT).as_posix()
    record = manifest["overlays"].get(name)
    if record is None:
        return None
    original = historical(name)
    require(blob(original) == record["baselineBlob"] and normalize(overlay_path.read_bytes()) == normalize(original),
            "historical overlay changed; review v10 carry-forward")
    return manifest, record


def identity(item):
    return tuple(item.get(k) for k in ("source", "sink", "expression", "owner")) + (tuple(item.get("routeConsumers") or []),)


@functools.lru_cache(maxsize=None)
def line_map(source):
    before = normalize(historical(source)).decode("utf-8").splitlines()
    after = normalize((ROOT / source).read_bytes()).decode("utf-8").splitlines()
    return {block.a + i + 1: block.b + i + 1
            for block in difflib.SequenceMatcher(None, before, after, autojunk=False).get_matching_blocks()
            for i in range(block.size)}


def verify(context, overlay):
    manifest, record = context
    current = json.loads((ROOT / INVENTORY).read_bytes())
    require(current["schemaVersion"] == 4 and current["status"] == "candidate-unreviewed", "current inventory authority changed")
    entries = defaultdict(list)
    identities = defaultdict(list)
    for entry in current["entries"]:
        entries[entry["id"]].append(entry)
        identities[identity(entry)].append(entry)
    require(set(record["items"]) == {item["id"] for item in overlay["items"]}, "historical item coverage changed")
    for source in overlay["pinnedSources"]:
        actual = hashlib.sha256(normalize((ROOT / source).read_bytes())).hexdigest()
        require(actual == manifest["sourcePins"].get(source), source + ": current source changed; revalidate")
    carried = held = 0
    for item in overlay["items"]:
        expected = item["expected"]
        source = expected["source"]
        require(source in manifest["sourcePins"], source + ": current source not pinned")
        target = record["items"][item["id"]]
        if target is None:
            require(not identities[identity(expected)], item["id"] + ": superseded occurrence reappeared")
            held += 1
            continue
        matches = entries[target]
        require(len(matches) == 1, item["id"] + ": current occurrence missing or ambiguous")
        actual = matches[0]
        position = manifest.get("positionMoves", {}).get(item["id"])
        if position is None:
            line, column = line_map(source).get(expected["line"]), expected["column"]
        else:
            old_line, old_column, line, column = position
            require((old_line, old_column) == (expected["line"], expected["column"]),
                    item["id"] + ": historical position changed")
            before = normalize(historical(source)).decode("utf-8").splitlines()
            after = normalize((ROOT / source).read_bytes()).decode("utf-8").splitlines()
            expression = expected["expression"]
            require(before[old_line - 1][old_column - 1:].startswith(expression)
                    and after[line - 1][column - 1:].startswith(expression),
                    item["id"] + ": moved text changed")
        require(identity(actual) == identity(expected) and actual["column"] == column
                and actual["line"] == line
                and actual["sourceSha256"] == manifest["sourcePins"][source]
                and actual["classification"] == "unreviewed", item["id"] + ": current occurrence changed")
        carried += 1
    return {"carriedExactOccurrences": carried, "supersededUnreviewed": held}
