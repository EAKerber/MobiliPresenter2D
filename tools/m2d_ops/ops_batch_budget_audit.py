"""Pair operator-supplied team measurements using the existing offline budget tool."""
import argparse
import importlib.util
import json
from pathlib import Path
import re
import sys
from decimal import Decimal


def load_budget(root):
    sys.dont_write_bytecode = True
    path = Path(root) / "tools/m2d_ops/build_budget.py"
    spec = importlib.util.spec_from_file_location("existing_build_budget", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def audit_concurrency(record, pre, checked, budget):
    """Reconcile an optional operator-supplied team snapshot with the projection."""
    snapshot = record.get("buildObservation")
    if snapshot is None:
        return {"status": "unknown", "reason": "team_build_observation_missing"}
    if not isinstance(snapshot, dict) or snapshot.get("scope") != "team":
        raise ValueError("buildObservation must describe the team scope")
    source = snapshot.get("source")
    if not isinstance(source, str) or not source.strip() or len(source) > 200:
        raise ValueError("buildObservation.source must identify the observation")
    observed = budget.timestamp(snapshot.get("observedAt"), "buildObservation.observedAt")
    if observed != budget.timestamp(pre["observedAt"], "observedAt"):
        raise ValueError("build observation and budget projection must share a timestamp")
    if observed > budget.timestamp(checked, "checkedAt"):
        raise ValueError("build observation is in the future")
    complete = snapshot.get("complete")
    limit = snapshot.get("maxConcurrentBuilds")
    active = snapshot.get("active")
    if not isinstance(complete, bool) or isinstance(limit, bool) or not isinstance(limit, int) or limit < 1:
        raise ValueError("build observation requires completeness and a positive concurrency limit")
    if not isinstance(active, list):
        raise ValueError("buildObservation.active must be an explicit list")
    ids, estimates, active_records = set(), [], []
    for build in active:
        if not isinstance(build, dict):
            raise ValueError("active build must be an object")
        ident = build.get("id")
        if not isinstance(ident, str) or not re.fullmatch(r"[a-f0-9]{24}", ident) or ident in ids:
            raise ValueError("invalid or duplicate active build id")
        ids.add(ident)
        started = budget.timestamp(build.get("startedAt"), "active.startedAt")
        if started > observed:
            raise ValueError("active build starts after the observation")
        remaining = budget.number(build.get("estimatedRemainingSeconds"), "active.estimatedRemainingSeconds")
        if remaining <= 0:
            raise ValueError("active build remaining estimate must be positive")
        estimates.append(remaining)
        active_records.append({"id": ident, "startedAt": started.isoformat(),
                               "estimatedRemainingSeconds": str(remaining)})
    _, projected_active = budget.build_minutes(pre.get("inFlightSeconds"), "inFlightSeconds")
    if sorted(estimates) != sorted(projected_active):
        raise ValueError("active build estimates do not match inFlightSeconds")
    slots = max(0, limit - len(ids))
    planned = pre.get("plannedSeconds")
    if not complete:
        status = "unknown"
    elif len(ids) > limit:
        status = "limit_exceeded"
    elif planned and not slots:
        status = "wait_for_capacity"
    else:
        status = "available"
    return {"status": status, "source": source, "observedAt": observed.isoformat(),
            "complete": complete, "maxConcurrentBuilds": limit, "activeIds": sorted(ids),
            "observedActiveCount": len(ids), "availableSlots": slots if complete else None,
            "active": sorted(active_records, key=lambda row: row["id"]),
            "limit": "Operator-supplied snapshot; estimates are not billed minutes."}

def audit_build_intervals(deploys, budget):
    """Measure overlap only for a complete set of explicit build intervals."""
    events = []
    intervals = []
    missing = 0
    for deploy in deploys:
        start = deploy.get("buildStartedAt")
        end = deploy.get("buildFinishedAt")
        if start is None and end is None:
            missing += 1
            continue
        if start is None or end is None:
            raise ValueError("build interval requires both start and finish")
        source = deploy.get("buildIntervalSource")
        if not isinstance(source, str) or not source.strip() or len(source) > 200:
            raise ValueError("build interval requires an observation source")
        start = budget.timestamp(start, "buildStartedAt")
        end = budget.timestamp(end, "buildFinishedAt")
        if end <= start:
            raise ValueError("build interval must have positive duration")
        # End before start at the same instant, so adjacent builds do not overlap.
        events.extend([(start, 1), (end, -1)])
        intervals.append({"id": deploy["id"], "source": source,
                          "startedAt": start.isoformat(), "finishedAt": end.isoformat()})
    current = peak = 0
    for _, change in sorted(events):
        current += change
        peak = max(peak, current)
    return {"status": "unknown" if missing or not deploys else "observed",
            "intervalCount": len(deploys) - missing,
            "peakConcurrentBuilds": peak if not missing and deploys else None,
            "observedLowerBound": peak if events else None,
            "intervals": sorted(intervals, key=lambda row: row["id"])}

def audit(record, budget):
    pre = record["pre"]
    checked = record["checkedAt"]
    projection = budget.project(pre, checked)
    concurrency = audit_concurrency(record, pre, checked, budget)
    deploys = record.get("deploys", [])
    if not isinstance(deploys, list):
        raise ValueError("deploys must be a list")
    ids = set()
    seconds = []
    for deploy in deploys:
        ident = deploy.get("id", "")
        if not re.fullmatch(r"[a-f0-9]{24}", ident) or ident in ids:
            raise ValueError("invalid or duplicate deploy id")
        ids.add(ident)
        duration = budget.number(deploy.get("seconds"), "deploy seconds")
        if duration <= 0:
            raise ValueError("deploy duration must be positive")
        seconds.append(duration)
    result = {"projection": projection, "deployIds": sorted(ids),
              "observedDeploySeconds": str(sum(seconds, Decimal(0))),
              "estimatedDeployMinutes": str(budget.build_minutes(seconds, "deploy seconds")[0]),
              "post": None, "teamDeltaMinutes": None, "concurrency": concurrency,
              "buildIntervals": audit_build_intervals(deploys, budget),
              "operationalRecommendation": ("within_budget" if projection["recommendation"] == "within_budget"
                  and concurrency["status"] == "available" else "review"),
              "limit": "Team delta is not attributable to this batch; deploy seconds are not billed minutes."}
    post = record.get("post")
    if post is None:
        return result
    start = budget.timestamp(pre["cycleStart"], "cycleStart")
    end = budget.timestamp(pre["cycleEnd"], "cycleEnd")
    observed = budget.timestamp(post["observedAt"], "post.observedAt")
    if not budget.timestamp(checked, "checkedAt") < observed < end or observed < start:
        raise ValueError("post observation must follow pre-check in the same cycle")
    used = budget.number(post.get("usedMinutes"), "post.usedMinutes")
    prior = budget.number(pre.get("usedMinutes"), "usedMinutes")
    if used < prior:
        raise ValueError("team measurement decreased; reconcile provider readings")
    result["post"] = {"observedAt": observed.isoformat(), "usedMinutes": str(used)}
    result["teamDeltaMinutes"] = str(used - prior)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("product_root")
    parser.add_argument("record")
    args = parser.parse_args()
    try:
        record = json.loads(Path(args.record).read_text(encoding="utf-8-sig"))
        print(json.dumps(audit(record, load_budget(args.product_root)), indent=2))
    except (ValueError, KeyError, OSError, TypeError) as error:
        parser.exit(2, str(error) + "\n")


if __name__ == "__main__":
    main()
