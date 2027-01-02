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
