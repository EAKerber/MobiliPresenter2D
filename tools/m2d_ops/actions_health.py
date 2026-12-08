"""Advisory Actions diagnostics over a supplied observation; no network or mutation."""
from datetime import datetime, timezone

ACTIVE = {"queued", "pending", "in_progress", "waiting", "requested"}
TERMINAL = {"completed"}


def timestamp(value):
    if not isinstance(value, str):
        raise ValueError("missing timestamp")
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("timestamp must be timezone-aware")
    return dt.astimezone(timezone.utc)


def diagnose(observation, stale_minutes=30):
    if observation.get("schema") != "M2DActionsObservation/1":
        raise ValueError("unsupported Actions observation")
    if type(stale_minutes) is not int or stale_minutes < 1:
        raise ValueError("stale_minutes must be a positive integer")
    now = timestamp(observation["observedAt"])
    runs = observation["runs"]
    coverage = observation["coverage"]
    if not isinstance(runs, list) or not isinstance(coverage, dict):
        raise ValueError("invalid Actions observation")
    complete = coverage.get("activeComplete") is True and coverage.get("jobsComplete") is True
    seen = set()
    later_success = {}
    for run in runs:
        rid = run["id"]
        wid = run["workflow_id"]
        if type(rid) is not int or type(wid) is not int or rid in seen:
            raise ValueError("invalid or duplicate workflow run identity")
        seen.add(rid)
        if run.get("status") == "completed" and run.get("conclusion") == "success":
            created = timestamp(run["created_at"])
            if created <= now and (wid not in later_success or created > later_success[wid][0]):
                later_success[wid] = (created, rid)
    findings = []
    for run in runs:
        status = run.get("status")
        startup = status == "completed" and run.get("conclusion") == "startup_failure"
        if status not in ACTIVE and not startup:
            continue
        try:
            created = timestamp(run["created_at"])
            updated = timestamp(run["updated_at"])
            if not created <= updated <= now:
                raise ValueError("inconsistent time window")
        except (KeyError, TypeError, ValueError):
            complete = False
            findings.append({"runId": run["id"], "kind": "unknown_time_window", "status": status})
            continue
        age = int((now - updated).total_seconds() // 60)
        if not startup and age < stale_minutes:
            continue
        jobs = run.get("jobs")
        known = run.get("jobsComplete") is True and isinstance(jobs, list)
        if not known:
            complete = False
            kind = "startup_failure_jobs_unknown" if startup else "stale_active_jobs_unknown"
        elif startup:
            kind = "startup_failure_no_jobs" if not jobs else "startup_failure_with_jobs"
        elif status == "waiting":
            kind = "stale_waiting_review"
        elif not jobs:
            kind = "stale_active_no_jobs"
        elif all(j.get("status") in TERMINAL for j in jobs):
            kind = "stale_active_all_jobs_terminal"
        else:
            kind = "stale_active_with_jobs"
        newer = later_success.get(run["workflow_id"])
        findings.append({
            "runId": run["id"], "workflowId": run["workflow_id"],
            "attempt": run.get("run_attempt"), "headSha": run.get("head_sha"),
            "status": status, "conclusion": run.get("conclusion"),
            "minutesSinceUpdate": age, "kind": kind,
            "jobCount": len(jobs) if known else None,
            "laterSameWorkflowSuccess": newer[1] if newer and newer[0] > created else None,
        })
    return {
        "schema": "M2DActionsHealth/1", "repository": observation["repository"],
        "observedAt": observation["observedAt"], "staleMinutes": stale_minutes,
        "coverage": coverage, "activeObservation": "complete_at_capture" if complete else "partial_or_unknown",
        "findings": sorted(findings, key=lambda x: x["runId"]),
        "authority": "advisory_only",
        "limits": ["Not a root-cause diagnosis or proof of execution.",
                   "Later success is matched by workflow ID, not concurrency group.",
                   "A missing finding is not proof of health; recent completed runs are sampled.",
                   "No cancellation, retry, gate approval or branch retirement is authorized."],
    }


def markdown(report):
    lines = ["## Actions health (advisory)", "",
             "- Active observation: " + report["activeObservation"],
             "- Stale threshold (minutes since last update): " + str(report["staleMinutes"]),
             "- Findings: " + str(len(report["findings"]))]
    for finding in report["findings"]:
        newer = finding.get("laterSameWorkflowSuccess")
        lines.append("- Run `" + str(finding["runId"]) + "`: " + finding["kind"]
                     + ("; later same-workflow success `" + str(newer) + "`" if newer else ""))
    lines.extend("- " + limit for limit in report["limits"])
    return "\n".join(lines) + "\n"
