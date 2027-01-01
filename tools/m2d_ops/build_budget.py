"""Advisory, offline Netlify team build-minute projection.

Input is an operator-supplied observation, not a billing API response. Each
build is rounded up to a minute as a conservative planning estimate; the
provider's observed team total remains the authority. No network or deploys.
"""

import argparse
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_CEILING
import json
import sys


def timestamp(value, field):
    if not isinstance(value, str):
        raise ValueError(f"{field} must be an ISO timestamp with timezone")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as error:
        raise ValueError(f"{field} must be an ISO timestamp with timezone") from error
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise ValueError(f"{field} must include a timezone")
    return parsed.astimezone(timezone.utc)


def number(value, field):
    if isinstance(value, bool) or not isinstance(value, (int, float, str, Decimal)):
        raise ValueError(f"{field} must be a nonnegative finite number")
    try:
        result = Decimal(str(value))
    except InvalidOperation as error:
        raise ValueError(f"{field} must be a nonnegative finite number") from error
    if not result.is_finite() or result < 0 or result > 1_000_000_000:
        raise ValueError(f"{field} must be a nonnegative finite number")
    return result


def build_minutes(values, field):
    if not isinstance(values, list):
        raise ValueError(f"{field} must be an explicit list of build durations in seconds")
    seconds = [number(value, field) for value in values]
    if any(value == 0 for value in seconds):
        raise ValueError(f"{field} durations must be positive; use an empty list for none")
    return sum((value / 60).to_integral_value(rounding=ROUND_CEILING) for value in seconds), seconds


def project(observation, now):
    """Return a conservative recommendation; missing measurements never pass."""
    if not isinstance(observation, dict):
        raise ValueError("observation must be an object")
    start = timestamp(observation.get("cycleStart"), "cycleStart")
    end = timestamp(observation.get("cycleEnd"), "cycleEnd")
    measured = timestamp(observation.get("observedAt"), "observedAt")
    current = timestamp(now, "now")
    if not start <= measured <= current < end:
        raise ValueError("observation and now must be ordered within the same billing cycle")
    used = number(observation.get("usedMinutes"), "usedMinutes")
    other = number(observation.get("unaccountedTeamMinutes"), "unaccountedTeamMinutes")
    allowance = number(observation.get("allowanceMinutes", 300), "allowanceMinutes")
    reserve = number(observation.get("reserveMinutes", 15), "reserveMinutes")
    freshness = number(observation.get("freshnessMinutes", 60), "freshnessMinutes")
    if allowance == 0 or reserve > allowance or freshness == 0:
        raise ValueError("allowance and freshness must be positive and reserve cannot exceed allowance")
    running, running_seconds = build_minutes(observation.get("inFlightSeconds"), "inFlightSeconds")
    planned, planned_seconds = build_minutes(observation.get("plannedSeconds"), "plannedSeconds")
    projected = used + other + running + planned
    reasons = []
    if Decimal(str((current - measured).total_seconds())) > freshness * 60:
        reasons.append("team_measurement_stale")
    # This serial upper bound also handles unknown concurrency conservatively.
    duration = sum(running_seconds + planned_seconds, Decimal(0))
    if duration >= Decimal(str((end - current).total_seconds())):
        reasons.append("batch_may_cross_billing_cycle")
    if projected + reserve > allowance:
        reasons.append("projected_budget_exceeded")
    return {
        "recommendation": "review" if reasons else "within_budget",
        "reasons": reasons,
        "observedAt": measured.isoformat(),
        "checkedAt": current.isoformat(),
        "usedMinutes": str(used),
        "unaccountedTeamMinutes": str(other),
        "inFlightEstimatedMinutes": str(running),
        "plannedEstimatedMinutes": str(planned),
        "projectedMinutes": str(projected),
        "reserveMinutes": str(reserve),
        "allowanceMinutes": str(allowance),
        "remainingAfterReserveMinutes": str(allowance - projected - reserve),
        "authority": "operator_supplied_team_measurement; per-build rounding is an estimate",
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("observation", help="JSON observation file; use - for stdin")
    parser.add_argument("--now", help="ISO timestamp with timezone; defaults to current UTC")
    args = parser.parse_args(argv)
    try:
        if args.observation == "-":
            observation = json.load(sys.stdin)
        else:
            with open(args.observation, encoding="utf-8") as source:
                observation = json.load(source)
        now = args.now or datetime.now(timezone.utc).isoformat()
        result = project(observation, now)
    except (OSError, ValueError) as error:
        print(json.dumps({"recommendation": "review", "error": str(error)}), file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["recommendation"] == "within_budget" else 1


if __name__ == "__main__":
    sys.exit(main())
