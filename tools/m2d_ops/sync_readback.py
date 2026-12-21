#!/usr/bin/env python3
"""Synchronize a validated M2D snapshot into the execution register."""

from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import re
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sys


FILES = {
    "observation": "m2d-operations-observation.json",
    "validation": "m2d-operations-validation.json",
    "status": "m2d-operations-status.json",
    "pilot": "m2d-operations-pilot-candidates.json",
    "notes": "m2d-operations-pilot-notes.json",
    "unit_count": "m2d-operations-unit-test-count.txt",
}
REGISTER = Path("docs/architecture/plan-v0.9-execution-register.json")


def read_json(path: Path) -> dict:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"expected JSON object: {path}")
    return value


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def make_readback(artifact_dir: Path, args: argparse.Namespace) -> tuple[dict, dict, str]:
    files = {key: artifact_dir / name for key, name in FILES.items()}
    require(all(path.is_file() for path in files.values()), "snapshot artifact is incomplete")

    observation = read_json(files["observation"])
    validation = read_json(files["validation"])
    status = read_json(files["status"])
    pilot = read_json(files["pilot"])
    notes = read_json(files["notes"])

    refs = observation.get("refs", {})
    require(refs.get("main") == args.product_main_sha, "snapshot Product main SHA mismatch")
    require(refs.get("development") == args.product_development_sha, "snapshot Product development SHA mismatch")
    require(refs.get("designSystem") == args.design_system_main_sha, "snapshot Design System SHA mismatch")
    require(observation.get("planPinMatches") is True, "snapshot plan pin does not match")
    require(status.get("observationId") == observation.get("observationId"), "status belongs to another observation")
    require(status.get("refs") == refs, "status refs differ from the captured observation")
    require(validation.get("observation_integrity") == "PASS", "observation integrity did not pass")
    require(validation.get("planPinMatches") is True, "validation plan pin did not pass")
    require(validation.get("planCheck", {}).get("complete") is True, "plan/register ID check did not pass")
    require(not validation.get("invalid_edges"), "snapshot contains invalid dependency edges")
    require(not validation.get("dependency_cycles"), "snapshot contains dependency cycles")
    require(status.get("total") == 125, "expected 125 registered objectives")

    unit_count_text = files["unit_count"].read_text(encoding="utf-8").strip()
    require(unit_count_text.isdigit() and int(unit_count_text) > 0, "invalid unit-test count")
    require(args.artifact_id.isdigit(), "invalid artifact ID")
    require(args.artifact_digest.startswith("sha256:"), "invalid artifact digest")
    require(args.artifact_expires_at.endswith("Z"), "invalid artifact expiration timestamp")

    candidates = pilot.get("candidates", [])
    edges = pilot.get("edges", [])
    bites = pilot.get("bites", [])
    warnings = sorted({
        candidate["id"]
        for candidate in candidates
        if candidate.get("id") and candidate.get("state") == "asserted_dependency_pending"
    })
    human_dispositions = sum(
        1 for row in notes.get("reviewLedger", [])
        if str(row.get("reviewerType", "")).lower() == "human"
    )
    captured_date = datetime.fromisoformat(args.run_started_at.replace("Z", "+00:00")).astimezone(timezone.utc).date().isoformat()

    readback = {
        "workflow": "Development M2D Operations live snapshot",
        "runNumber": args.run_number,
        "workflowRunId": int(args.run_id),
        "capturedAt": args.run_started_at,
        "productMainSha": refs["main"],
        "productDevelopmentSha": refs["development"],
        "designSystemMainSha": refs["designSystem"],
        "designSystemPlanSha": observation["sourceBlobs"]["plan"],
        "registeredIds": status["total"],
        "unitTestsPassed": int(unit_count_text),
        "graphPilot": {
            "declaredEdges": len(edges),
            "invalidEdges": len(pilot.get("invalid_edges", [])),
            "cycles": len(pilot.get("dependency_cycles", [])),
            "reviewableSlices": sum(1 for bite in bites if bite.get("state") == "slice_review_candidate"),
            "assertedDependencyWarnings": warnings,
            "humanDispositions": human_dispositions,
        },
        "artifactId": int(args.artifact_id),
        "artifactDigest": args.artifact_digest,
        "artifactExpiresAt": args.artifact_expires_at,
        "conclusion": "success",
        "elapsedSecondsMeaning": "automation_only",
    }

    reconciliation = status.get("registered_claims_not_independent_validation", {}).get("reconciliation", {})
    expected_states = {"done", "partial", "unreviewed"}
    require(expected_states.issubset(reconciliation.keys()), "snapshot lacks register reconciliation counts")
    counts = {state: int(reconciliation[state]) for state in sorted(expected_states)}
    require(sum(counts.values()) == status["total"], "register reconciliation counts do not sum to 125")

    if getattr(args, "output_only", False):
        # A projection is still derived from a trusted, prevalidated artifact.
        # Reject inconsistent inputs without expanding the legacy write path.
        require(re.fullmatch(r"sha256:[0-9a-f]{64}", args.artifact_digest) is not None, "invalid artifact digest format")
        captured = datetime.fromisoformat(args.run_started_at.replace("Z", "+00:00"))
        expires = datetime.fromisoformat(args.artifact_expires_at.replace("Z", "+00:00"))
        require(captured.tzinfo is not None and expires > captured, "artifact expiry must follow capture")
        for report in (validation, pilot):
            require(report.get("invalid_edges") == [] and report.get("dependency_cycles") == [], "missing or inconsistent graph validation")
        require(all(type(reconciliation[state]) is int and reconciliation[state] >= 0 for state in expected_states), "invalid reconciliation count")
        raw_observation = {key: value for key, value in observation.items() if key != "observationId"}
        sealed = hashlib.sha256(json.dumps(raw_observation, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        require(observation.get("observationId") == sealed, "observation seal mismatch")
        entries = observation.get("entries")
        require(isinstance(entries, list) and len(entries) == status["total"], "observation entry count mismatch")
        ids = [entry.get("id") for entry in entries]
        require(all(isinstance(i, str) and i for i in ids) and len(set(ids)) == len(ids), "invalid or duplicate observation IDs")
        observed = Counter(entry.get("reconciliation") for entry in entries)
        require(set(observed).issubset(expected_states) and all(observed[state] == counts[state] for state in expected_states), "reconciliation differs from observation entries")

    register_summary = {
        "registeredIds": status["total"],
        **counts,
        "meaning": "Direct counts from entries[].reconciliation at the exact Product development capture SHA; status counts, not the unique obligation denominator or throughput.",
        "sourceRef": "development",
        "sourceSha": refs["development"],
    }
    return readback, register_summary, captured_date


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-dir", type=Path, required=True)
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--run-number", type=int, required=True)
    parser.add_argument("--run-started-at", required=True)
    parser.add_argument("--product-main-sha", required=True)
    parser.add_argument("--product-development-sha", required=True)
    parser.add_argument("--design-system-main-sha", required=True)
    parser.add_argument("--artifact-id", required=True)
    parser.add_argument("--artifact-digest", required=True)
    parser.add_argument("--artifact-expires-at", required=True)
    parser.add_argument("--output-only", action="store_true", help="Emit the captured readback as JSON without writing the register or GITHUB_OUTPUT.")
    args = parser.parse_args()

    try:
        readback, reconciliation, captured_date = make_readback(args.artifact_dir, args)
        register_path = args.repo / REGISTER
        register = read_json(register_path)
        require(register.get("schema") == "PlanV09OperationalRegister/1", "unsupported execution register schema")
        require(register.get("planSource", {}).get("blobSha") == readback["designSystemPlanSha"], "execution register plan pin differs from snapshot")
        require(isinstance(register.get("entries"), list), "execution register entries are missing")
        pilot_control = register.get("pilotControl")
        require(isinstance(pilot_control, dict), "pilotControl block is missing")
        require(pilot_control.get("version") == "M2D-V5-125ID/1", "unsupported pilotControl version")

        if args.output_only:
            print(json.dumps({
                "schema": "M2DOpsReadback/1",
                "latestReadback": readback,
                "registerReconciliation": reconciliation,
            }, ensure_ascii=False, sort_keys=True))
            return 0

        pilot_control["latestReadback"] = readback
        pilot_control["registerReconciliation"] = reconciliation
        register["updatedAt"] = captured_date
        rendered = json.dumps(register, ensure_ascii=False, indent=2) + "\n"
        old = register_path.read_text(encoding="utf-8")
        changed = rendered != old
        if changed:
            register_path.write_text(rendered, encoding="utf-8", newline="\n")

        output = os.environ.get("GITHUB_OUTPUT")
        if output:
            with open(output, "a", encoding="utf-8") as stream:
                stream.write(f"changed={'true' if changed else 'false'}\n")
        print(
            json.dumps(
                {
                    "changed": changed,
                    "runId": readback["workflowRunId"],
                    "productDevelopmentSha": readback["productDevelopmentSha"],
                    "artifactId": readback["artifactId"],
                },
                ensure_ascii=False,
                sort_keys=True,
            )
        )
    except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError) as error:
        print(f"M2D_READBACK_SYNC_FAILED: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
