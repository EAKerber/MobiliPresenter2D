import unittest
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import actions_health


def run(rid, **kw):
    return dict(id=rid, workflow_id=5, status="queued", conclusion=None,
                created_at="2026-12-02T17:07:46Z", updated_at="2026-12-02T17:22:44Z",
                run_attempt=1, jobsComplete=True, jobs=[]) | kw


def observation(*runs, complete=True):
    return {"schema": "M2DActionsObservation/1", "repository": "fixture/product",
            "observedAt": "2026-12-08T22:00:00Z", "runs": list(runs),
            "coverage": {"activeComplete": complete, "jobsComplete": complete}}


class ActionsHealthTests(unittest.TestCase):
    def test_real_incident_shape(self):
        o = observation(
            run(46931737363, jobs=[{"status": "completed", "conclusion": "success"}]),
            run(47899716814, created_at="2026-12-07T19:14:13Z", updated_at="2026-12-07T19:14:13Z"),
            run(48002558820, status="completed", conclusion="success",
                created_at="2026-12-08T06:28:48Z", updated_at="2026-12-08T06:30:11Z"))
        result = actions_health.diagnose(o)
        self.assertEqual([x["kind"] for x in result["findings"]],
                         ["stale_active_all_jobs_terminal", "stale_active_no_jobs"])
        self.assertTrue(all(x["laterSameWorkflowSuccess"] == 48002558820 for x in result["findings"]))
        self.assertEqual(result["authority"], "advisory_only")

    def test_recent_active_and_other_workflow_not_matched(self):
        o = observation(run(1), run(2, created_at="2026-12-08T21:58:00Z", updated_at="2026-12-08T21:59:00Z"),
                        run(3, workflow_id=6, status="completed", conclusion="success",
                            created_at="2026-12-08T20:00:00Z", updated_at="2026-12-08T20:01:00Z"))
        findings = actions_health.diagnose(o)["findings"]
        self.assertEqual(len(findings), 1)
        self.assertIsNone(findings[0]["laterSameWorkflowSuccess"])

    def test_unknown_and_truncated_not_empty(self):
        o = observation(run(1, jobsComplete=False, jobs=[]), complete=False)
        r = actions_health.diagnose(o)
        self.assertEqual(r["activeObservation"], "partial_or_unknown")
        self.assertEqual(r["findings"][0]["kind"], "stale_active_jobs_unknown")
        self.assertIsNone(r["findings"][0]["jobCount"])

    def test_waiting_running_and_startup_failure_distinct(self):
        r = actions_health.diagnose(observation(run(1, status="waiting"),
            run(2, status="in_progress", jobs=[{"status": "in_progress"}]),
            run(3, status="completed", conclusion="startup_failure")))
        self.assertEqual([x["kind"] for x in r["findings"]],
                         ["stale_waiting_review", "stale_active_with_jobs", "startup_failure_no_jobs"])

    def test_future_timestamp_and_duplicate_ids(self):
        r = actions_health.diagnose(observation(run(1, updated_at="2026-12-09T00:00:00Z")))
        self.assertEqual(r["findings"][0]["kind"], "unknown_time_window")
        self.assertEqual(r["activeObservation"], "partial_or_unknown")
        with self.assertRaises(ValueError):
            actions_health.diagnose(observation(run(1), run(1)))

    def test_threshold_exact_and_rendering(self):
        r = actions_health.diagnose(observation(run(1, updated_at="2026-12-08T21:30:00Z")))
        self.assertEqual(r["findings"][0]["minutesSinceUpdate"], 30)
        self.assertIn("Run `1`", actions_health.markdown(r))
