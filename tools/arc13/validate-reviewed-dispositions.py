#!/usr/bin/env python3
"""Fail-closed validation for a bounded ARC-13 reviewed-disposition overlay."""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path
from v10_revalidation import historical, load as load_v10, verify as verify_v10, normalize

ROOT = Path(__file__).resolve().parents[2]
INVENTORY = ROOT / "architecture/arc13/ui-text-candidates.json"


def fail(message: str) -> int:
    print("Reviewed disposition validation failed: " + message, file=sys.stderr)
    return 1


def source_sha256(data: bytes) -> str:
    return hashlib.sha256(normalize(data)).hexdigest()


def git_blob_sha(data: bytes) -> str:
    header = b"blob " + str(len(data)).encode("ascii") + bytes((0,))
    return hashlib.sha1(header + data).hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--overlay",
        type=Path,
        default=Path("docs/architecture/arc13/loc006-admin-runtime-copy-reviewed-overlay-2026-11-30.json"),
        help="review overlay path relative to the repository root",
    )
    args = parser.parse_args()
    overlay_path = args.overlay if args.overlay.is_absolute() else ROOT / args.overlay
    try:
        v10 = load_v10(overlay_path)
        overlay = json.loads(overlay_path.read_text(encoding="utf-8"))
        inventory_bytes = historical("architecture/arc13/ui-text-candidates.json") if v10 else INVENTORY.read_bytes()
        inventory = json.loads(inventory_bytes)
    except (OSError, ValueError) as error:
        return fail(str(error))

    if overlay.get("schema") != "ARC13ReviewedDispositionOverlay/1":
        return fail("unsupported overlay schema")
    if inventory.get("schemaVersion") != overlay["inventory"].get("schemaVersion"):
        return fail("generated inventory schema version changed")
    if inventory.get("generator") != overlay["inventory"].get("generator"):
        return fail("inventory generator identity changed")
    if not set(overlay.get("taxonomy", [])).issubset(set(inventory.get("classificationCategories", []))):
        return fail("overlay taxonomy contains a category unsupported by the generated inventory")
    if inventory.get("status") != "candidate-unreviewed":
        return fail("generated inventory must retain candidate-unreviewed status")
    if any(entry.get("classification") != "unreviewed" for entry in inventory.get("entries", [])):
        return fail("generated occurrences must remain unreviewed")

    review_path = ROOT / overlay["sourceReview"]
    try:
        review_bytes = historical(overlay["sourceReview"]) if v10 else normalize(review_path.read_bytes())
        if v10 and normalize(review_path.read_bytes()) != normalize(review_bytes):
            return fail("historical source review changed; revalidate the overlay")
    except OSError as error:
        return fail(f"source review receipt unavailable: {error}")
    if git_blob_sha(review_bytes) != overlay.get("sourceReviewBlob"):
        return fail("source review receipt blob changed; refresh the overlay pin")

    inventory_by_id: dict[str, list[dict]] = {}
    for entry in inventory.get("entries", []):
        inventory_by_id.setdefault(entry.get("id"), []).append(entry)

    item_ids = [item.get("id") for item in overlay.get("items", [])]
    expected_item_count = overlay.get("expectedItemCount", sum(overlay.get("expectedCounts", {}).values()))
    if len(item_ids) != expected_item_count or len(set(item_ids)) != expected_item_count:
        return fail(f"overlay must contain exactly {expected_item_count} unique IDs")
    if set(overlay.get("expectedCounts", {})) != set(overlay.get("taxonomy", [])):
        return fail("taxonomy and expected count categories differ")

    counts: Counter[str] = Counter()
    for item in overlay["items"]:
        identifier = item["id"]
        matches = inventory_by_id.get(identifier, [])
        if len(matches) != 1:
            return fail(f"{identifier}: expected exactly one generated candidate, found {len(matches)}")
        actual = matches[0]
        expected = item.get("expected", {})
        for field in ("source", "sourceSha256", "line", "column", "sink", "expression", "owner", "routeConsumers"):
            if actual.get(field) != expected.get(field):
                return fail(f"{identifier}: {field} changed; refresh source review")
        if actual.get("classification") != "unreviewed":
            return fail(f"{identifier}: generated classification was changed outside the overlay")
        disposition = item.get("disposition", {})
        category = disposition.get("classification")
        if category not in overlay["taxonomy"]:
            return fail(f"{identifier}: unsupported disposition category {category!r}")
        if not disposition.get("rationale"):
            return fail(f"{identifier}: disposition needs a rationale")
        if disposition.get("state") not in ("reviewed", "held"):
            return fail(f"{identifier}: disposition state must be reviewed or held")
        if (category == "unknown") != (disposition["state"] == "held"):
            return fail(f"{identifier}: unknown must be held; resolved categories must be reviewed")
        counts[category] += 1

    for path, pin in overlay.get("pinnedSources", {}).items():
        source = ROOT / path
        try:
            raw = historical(path) if v10 else normalize(source.read_bytes())
        except OSError as error:
            return fail(f"{path}: {error}")
        if git_blob_sha(raw) != pin.get("gitBlob"):
            return fail(f"{path}: Git blob changed; review the overlay again")
        if hashlib.sha256(raw).hexdigest() != pin.get("sha256"):
            return fail(f"{path}: SHA-256 changed; review the overlay again")
        for item in overlay["items"]:
            if item["expected"]["source"] == path and item["expected"]["sourceSha256"] != pin["sha256"]:
                return fail(f"{item['id']}: source SHA-256 pin is inconsistent")

    expected_counts = overlay["expectedCounts"]
    actual_counts = {key: counts[key] for key in expected_counts}
    if actual_counts != expected_counts:
        return fail(f"disposition counts differ: {actual_counts!r}")

    current_revalidation = None
    if v10:
        try:
            current_revalidation = verify_v10(v10, overlay)
        except (OSError, ValueError) as error:
            return fail(str(error))

    print(json.dumps({
        "status": "pass",
        "reviewed": sum(count for key, count in counts.items() if key != "unknown"),
        "held": counts["unknown"],
        "counts": actual_counts,
        "selectedEntriesRemainGeneratedUnreviewed": True,
        "inventoryBlobAtValidation": git_blob_sha(inventory_bytes),
        "baselineInventoryBlob": overlay["inventory"].get("baselineBlob"),
        "v10CurrentRevalidation": current_revalidation,
    }, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
