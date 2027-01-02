"""Offline promotion review of supplied observations. Never authorizes or executes a merge."""
import re

import build_budget
from ops_batch_budget_audit import audit_concurrency

SHA = re.compile(r"[0-9a-f]{40}")
EFFECTS = ("pushWorkflows", "closeWorkflows", "cleanup", "deploy", "rollback")


def review(record, now):
    """Check a review against supplied current refs, tree and budget observations."""
    if not isinstance(record, dict):
        raise ValueError("review must be an object")
    reasons = []
    def require(condition, reason):
        if not condition:
            reasons.append(reason)
    for name in ("base", "candidate", "observedBase", "observedCandidate"):
        require(isinstance(record.get(name), str) and bool(SHA.fullmatch(record[name])), "invalid_" + name)
    require(record.get("base") == record.get("observedBase"), "base_changed")
    require(record.get("candidate") == record.get("observedCandidate"), "candidate_changed")
    for name in ("batch", "owner", "expectedEffect", "recovery"):
        require(isinstance(record.get(name), str) and bool(record[name].strip()), "missing_" + name)
    evidence = record.get("evidence")
    require(isinstance(evidence, list) and bool(evidence) and all(
        isinstance(e, dict) and e.get("sha") == record.get("candidate")
        and isinstance(e.get("reference"), str) and bool(e["reference"].strip())
        for e in evidence), "candidate_evidence_missing_or_mismatched")
    effects = record.get("effects")
    for name in EFFECTS:
        item = effects.get(name) if isinstance(effects, dict) else None
        require(isinstance(item, str) and bool(item.strip()), "unreviewed_" + name)
    # A review is an explicit scoped observation, never inferred from tests.
    decision = record.get("decision")
    require(isinstance(decision, dict) and decision.get("state") == "approved"
            and decision.get("base") == record.get("base")
            and decision.get("candidate") == record.get("candidate")
            and isinstance(decision.get("reviewer"), str) and bool(decision["reviewer"].strip()),
            "scoped_agreement_missing")
    try:
        budget = build_budget.project(record.get("budget"), now)
        require(budget["recommendation"] == "within_budget", "budget_requires_review")
    except (ValueError, TypeError):
        budget = None
        reasons.append("budget_unverifiable")
    concurrency = None
    if budget is not None:
        try:
            concurrency = audit_concurrency(
                {"buildObservation": record.get("buildObservation")},
                record["budget"], budget["checkedAt"], build_budget)
            require(concurrency["status"] == "available", "team_capacity_unverified")
        except (ValueError, TypeError, KeyError):
            reasons.append("team_capacity_unverifiable")
    return {"status": "review" if reasons else "record_consistent", "reasons": reasons,
            "concurrency": concurrency,
            "budget": budget, "authority": "supplied observations only; verify live refs, gates, permission and deploy before promotion"}

def check_agreement(protection, runs, ref, base, candidate):
    """Compare supplied effective requirements with exact-SHA checks.

    Empty requirements are distinct from an unavailable protection observation.
    This does not establish semantic test coverage or live branch protection.
    """
    if (not isinstance(base, str) or not SHA.fullmatch(base)
            or not isinstance(candidate, str) or not SHA.fullmatch(candidate)
            or not isinstance(protection, dict) or protection.get("ref") != ref
            or protection.get("sha") != base or protection.get("complete") is not True
            or not isinstance(protection.get("requiredChecks"), list)
            or not isinstance(runs, list)):
        return {"status": "unknown", "checks": []}
    checks = []
    for requirement in protection["requiredChecks"]:
        if (not isinstance(requirement, dict) or not isinstance(requirement.get("name"), str)
                or not requirement["name"] or "appId" not in requirement):
            checks.append({"status": "unknown_requirement"})
            continue
        matches = [r for r in runs if isinstance(r, dict) and r.get("sha") == candidate
                   and r.get("name") == requirement["name"]
                   and (requirement["appId"] is None or r.get("appId") == requirement["appId"])]
        # Do not select a convenient success among ambiguous reruns.
        state = ("missing" if not matches else "ambiguous" if len(matches) != 1 else
                 "passed" if matches[0].get("status") == "completed"
                 and matches[0].get("conclusion") == "success" else "not_passed")
        checks.append({"name": requirement["name"], "appId": requirement["appId"], "status": state})
    return {"status": ("no_required_checks" if not checks else
                       "matched" if all(c["status"] == "passed" for c in checks) else "review"),
            "checks": checks}


def main(argv=None):
    import argparse
    import json
    import sys
    from datetime import datetime, timezone

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("record", help="review JSON file, or - for stdin")
    parser.add_argument("--now", help="ISO timestamp with timezone")
    args = parser.parse_args(argv)
    try:
        if args.record == "-":
            record = json.load(sys.stdin)
        else:
            with open(args.record, encoding="utf-8") as source:
                record = json.load(source)
        result = review(record, args.now or datetime.now(timezone.utc).isoformat())
    except (OSError, ValueError, TypeError) as error:
        print(json.dumps({"status": "review", "error": str(error)}), file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["status"] == "record_consistent" else 1


if __name__ == "__main__":
    raise SystemExit(main())
