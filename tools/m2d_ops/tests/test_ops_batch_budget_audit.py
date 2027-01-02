import importlib.util
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("audit", HERE.parent / "ops_batch_budget_audit.py")
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)
budget = audit.load_budget(HERE.parents[2])


class AuditTest(unittest.TestCase):
    def setUp(self):
        self.record = {
            "pre": {"cycleStart": "2027-01-01T00:00:00Z", "cycleEnd": "2027-02-01T00:00:00Z",
                    "observedAt": "2027-01-02T01:00:00Z", "usedMinutes": 10,
                    "unaccountedTeamMinutes": 0, "inFlightSeconds": [], "plannedSeconds": [20]},
            "checkedAt": "2027-01-02T01:10:00Z",
            "deploys": [{"id": "a" * 24, "seconds": 20}]}

    def test_observation_reconciles_active_builds_and_capacity(self):
        self.record["pre"]["inFlightSeconds"] = [61]
        self.record["buildObservation"] = {
            "scope": "team", "source": "operator: dashboard active builds",
            "observedAt": self.record["pre"]["observedAt"], "complete": True,
            "maxConcurrentBuilds": 1,
            "active": [{"id": "b" * 24, "startedAt": "2027-01-02T00:59:00Z",
                        "estimatedRemainingSeconds": 61}]}
        result = audit.audit(self.record, budget)
        self.assertEqual(result["concurrency"]["status"], "wait_for_capacity")
        self.assertEqual(result["concurrency"]["availableSlots"], 0)
        self.assertEqual(result["operationalRecommendation"], "review")
        self.record["buildObservation"]["maxConcurrentBuilds"] = 2
        self.assertEqual(audit.audit(self.record, budget)["operationalRecommendation"], "within_budget")
        self.record["buildObservation"]["complete"] = False
        self.assertIsNone(audit.audit(self.record, budget)["concurrency"]["availableSlots"])

    def test_unobserved_or_inconsistent_concurrency_does_not_pass(self):
        self.assertEqual(audit.audit(self.record, budget)["operationalRecommendation"], "review")
        snapshot = {"scope": "team", "source": "dashboard", "observedAt": self.record["pre"]["observedAt"],
                    "complete": True, "maxConcurrentBuilds": 1, "active": []}
        for changes in ({"source": ""}, {"scope": "site"}, {"observedAt": "2027-01-02T01:01:00Z"},
                        {"maxConcurrentBuilds": True}, {"active": [
                            {"id": "a" * 24, "startedAt": "2027-01-02T01:01:00Z",
                             "estimatedRemainingSeconds": 1}]}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                audit.audit({**self.record, "buildObservation": {**snapshot, **changes}}, budget)
        self.record["pre"]["inFlightSeconds"] = [20]
        with self.assertRaises(ValueError):
            audit.audit({**self.record, "buildObservation": snapshot}, budget)
        snapshot["active"] = [{"id": "a" * 24, "startedAt": "2027-01-02T00:00:00Z",
                               "estimatedRemainingSeconds": 20}] * 2
        with self.assertRaises(ValueError):
            audit.audit({**self.record, "buildObservation": snapshot}, budget)

    def test_interval_overlap_requires_complete_timestamps(self):
        first = {**self.record["deploys"][0], "buildStartedAt": "2027-01-02T01:10:00Z",
                 "buildFinishedAt": "2027-01-02T01:11:00Z", "buildIntervalSource": "deploy detail"}
        second = {"id": "b" * 24, "seconds": 20, "buildStartedAt": "2027-01-02T01:10:30Z",
                  "buildFinishedAt": "2027-01-02T01:12:00Z", "buildIntervalSource": "deploy detail"}
        self.record["deploys"] = [first, second]
        self.assertEqual(audit.audit(self.record, budget)["buildIntervals"]["peakConcurrentBuilds"], 2)
        del second["buildIntervalSource"]
        with self.assertRaises(ValueError):
            audit.audit(self.record, budget)
        second["buildIntervalSource"] = "deploy detail"
        second["buildStartedAt"] = first["buildFinishedAt"]
        self.assertEqual(audit.audit(self.record, budget)["buildIntervals"]["peakConcurrentBuilds"], 1)
        del second["buildStartedAt"]
        with self.assertRaises(ValueError):
            audit.audit(self.record, budget)
        del second["buildFinishedAt"]
        result = audit.audit(self.record, budget)["buildIntervals"]
        self.assertIsNone(result["peakConcurrentBuilds"])
        self.assertEqual(result["observedLowerBound"], 1)
    def test_pending_is_not_zero(self):
        result = audit.audit(self.record, budget)
        self.assertIsNone(result["teamDeltaMinutes"])
        self.assertEqual(result["estimatedDeployMinutes"], "1")

    def test_team_delta_is_separate(self):
        self.record["post"] = {"observedAt": "2027-01-02T02:00:00Z", "usedMinutes": 12}
        result = audit.audit(self.record, budget)
        self.assertEqual(result["teamDeltaMinutes"], "2")
        self.assertEqual(result["observedDeploySeconds"], "20")

    def test_duplicate_and_invalid_post_fail(self):
        self.record["deploys"] *= 2
        with self.assertRaises(ValueError):
            audit.audit(self.record, budget)
        self.record["deploys"].pop()
        self.record["post"] = {"observedAt": "2027-02-01T00:00:00Z", "usedMinutes": 12}
        with self.assertRaises(ValueError):
            audit.audit(self.record, budget)


if __name__ == "__main__":
    unittest.main()
