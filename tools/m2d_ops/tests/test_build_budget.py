import json
from pathlib import Path
import subprocess
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from build_budget import project


class BuildBudgetTest(unittest.TestCase):
    def setUp(self):
        self.observation = {
            "cycleStart": "2027-01-01T00:00:00Z",
            "cycleEnd": "2027-02-01T00:00:00Z",
            "observedAt": "2027-01-01T12:00:00Z",
            "usedMinutes": 113,
            "unaccountedTeamMinutes": 2,
            "inFlightSeconds": [61],
            "plannedSeconds": [15, 21],
        }
        self.now = "2027-01-01T12:30:00Z"

    def test_projection_rounds_each_build_and_reserves_margin(self):
        result = project(self.observation, self.now)
        self.assertEqual(result["recommendation"], "within_budget")
        self.assertEqual(result["inFlightEstimatedMinutes"], "2")
        self.assertEqual(result["plannedEstimatedMinutes"], "2")
        self.assertEqual(result["projectedMinutes"], "119")
        self.assertEqual(result["remainingAfterReserveMinutes"], "166")

    def test_exact_limit_is_allowed_but_over_limit_requires_review(self):
        self.observation["usedMinutes"] = 279
        self.assertEqual(project(self.observation, self.now)["recommendation"], "within_budget")
        self.observation["usedMinutes"] = "279.01"
        self.assertIn("projected_budget_exceeded", project(self.observation, self.now)["reasons"])

    def test_stale_team_measurement_and_cycle_boundary_require_review(self):
        self.assertIn("team_measurement_stale", project(self.observation, "2027-01-01T13:00:01Z")["reasons"])
        self.assertIn("batch_may_cross_billing_cycle", project(self.observation, "2027-01-31T23:59:00Z")["reasons"])
        with self.assertRaises(ValueError):
            project(self.observation, "2027-02-01T00:00:00Z")

    def test_missing_or_invalid_observation_never_passes(self):
        for key, value in [("usedMinutes", None), ("usedMinutes", "NaN"),
                           ("unaccountedTeamMinutes", None), ("inFlightSeconds", None),
                           ("plannedSeconds", [0]), ("reserveMinutes", 301),
                           ("observedAt", "2027-01-01T12:00:00"), ("usedMinutes", True)]:
            with self.subTest(key=key, value=value):
                with self.assertRaises(ValueError):
                    project({**self.observation, key: value}, self.now)

    def test_cli_reports_review_without_network(self):
        command = [sys.executable, str(Path(__file__).resolve().parents[1] / "build_budget.py"),
                   "-", "--now", self.now]
        result = subprocess.run(command, input=json.dumps({**self.observation, "usedMinutes": 300}),
                                text=True, capture_output=True, check=False)
        self.assertEqual(result.returncode, 1)
        self.assertEqual(json.loads(result.stdout)["recommendation"], "review")
        invalid = subprocess.run(command, input="{}", text=True, capture_output=True, check=False)
        self.assertEqual(invalid.returncode, 2)
        self.assertEqual(json.loads(invalid.stderr)["recommendation"], "review")


if __name__ == "__main__":
    unittest.main()
