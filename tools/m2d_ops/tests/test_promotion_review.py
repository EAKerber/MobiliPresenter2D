from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from promotion_review import review, EFFECTS, check_agreement


class PromotionReviewTest(unittest.TestCase):
    def setUp(self):
        self.now = "2027-01-01T12:10:00Z"
        self.base = "a" * 40
        self.candidate = "b" * 40
        self.record = {
            "base": self.base, "observedBase": self.base,
            "candidate": self.candidate, "observedCandidate": self.candidate,
            "batch": "batch-1", "owner": "operator", "expectedEffect": "code only",
            "recovery": "revert promotion commit via reviewed PR",
            "evidence": [{"sha": self.candidate, "reference": "local test report"}],
            "effects": {name: "reviewed; no additional effect" for name in EFFECTS},
            "decision": {"state": "approved", "base": self.base, "candidate": self.candidate, "reviewer": "reviewer"},
            "buildObservation": {"scope": "team", "source": "synthetic team panel",
                                 "observedAt": "2027-01-01T12:00:00Z",
                                 "complete": True, "maxConcurrentBuilds": 1, "active": []},
            "budget": {"cycleStart": "2027-01-01T00:00:00Z", "cycleEnd": "2027-02-01T00:00:00Z",
                       "observedAt": "2027-01-01T12:00:00Z", "usedMinutes": 100,
                       "unaccountedTeamMinutes": 0, "inFlightSeconds": [], "plannedSeconds": [30]}
        }

    def test_effective_check_agreement_requires_exact_ref_sha_and_issuer(self):
        protection = {"ref": "main", "sha": self.base, "complete": True,
                      "requiredChecks": [{"name": "gate", "appId": 42}]}
        run = {"name": "gate", "appId": 42, "sha": self.candidate,
               "status": "completed", "conclusion": "success"}
        self.assertEqual(check_agreement(protection, [run], "main", self.base, self.candidate)["status"], "matched")
        for bad in ({**run, "sha": self.base}, {**run, "appId": 99}):
            self.assertEqual(check_agreement(protection, [bad], "main", self.base, self.candidate)["checks"][0]["status"], "missing")
        self.assertEqual(check_agreement(protection, [run, run], "main", self.base, self.candidate)["status"], "review")
        self.assertEqual(check_agreement(protection, [run], "development", self.base, self.candidate)["status"], "unknown")
        self.assertEqual(check_agreement({**protection, "complete": False}, [], "main", self.base, self.candidate)["status"], "unknown")
        self.assertEqual(check_agreement({**protection, "requiredChecks": []}, [], "main", self.base, self.candidate)["status"], "no_required_checks")

    def test_consistent_record_is_advisory(self):
        result = review(self.record, self.now)
        self.assertEqual(result["status"], "record_consistent")
        self.assertIn("verify live", result["authority"])

    def test_changed_refs_invalidate_old_review(self):
        self.record["observedBase"] = "c" * 40
        self.record["observedCandidate"] = "d" * 40
        result = review(self.record, self.now)
        self.assertIn("base_changed", result["reasons"])
        self.assertIn("candidate_changed", result["reasons"])

    def test_missing_effects_and_wrong_evidence_and_agreement(self):
        del self.record["effects"]["rollback"]
        self.record["evidence"][0]["sha"] = self.base
        self.record["decision"]["candidate"] = self.base
        reasons = review(self.record, self.now)["reasons"]
        self.assertIn("unreviewed_rollback", reasons)
        self.assertIn("candidate_evidence_missing_or_mismatched", reasons)
        self.assertIn("scoped_agreement_missing", reasons)

    def test_cli_reports_consistency_and_requires_complete_record(self):
        import json
        import subprocess
        script = str(Path(__file__).resolve().parents[1] / "promotion_review.py")
        args = [sys.executable, script, "-", "--now", self.now]
        valid = subprocess.run(args, input=json.dumps(self.record), text=True, capture_output=True)
        self.assertEqual(valid.returncode, 0)
        self.assertEqual(json.loads(valid.stdout)["status"], "record_consistent")
        invalid = subprocess.run(args, input="{}", text=True, capture_output=True)
        self.assertNotEqual(invalid.returncode, 0)
        self.assertEqual(json.loads(invalid.stdout)["status"], "review")

    def test_budget_unknown_or_stale_never_consistent(self):
        self.record["budget"]["inFlightSeconds"] = None
        self.assertIn("budget_unverifiable", review(self.record, self.now)["reasons"])
        self.record["budget"]["inFlightSeconds"] = []
        self.assertIn("budget_requires_review", review(self.record, "2027-01-01T13:00:01Z")["reasons"])

    def test_team_capacity_must_be_complete_and_match_budget(self):
        snapshot = self.record.pop("buildObservation")
        self.assertIn("team_capacity_unverified", review(self.record, self.now)["reasons"])
        self.record["buildObservation"] = {**snapshot, "complete": False}
        self.assertIn("team_capacity_unverified", review(self.record, self.now)["reasons"])
        self.record["buildObservation"] = {**snapshot, "scope": "project"}
        self.assertIn("team_capacity_unverifiable", review(self.record, self.now)["reasons"])
        self.record["buildObservation"] = {**snapshot, "active": [{
            "id": "c" * 24, "startedAt": "2027-01-01T11:59:00Z", "estimatedRemainingSeconds": 20}]}
        self.assertIn("team_capacity_unverifiable", review(self.record, self.now)["reasons"])
        self.record["budget"]["inFlightSeconds"] = [20]
        self.assertIn("team_capacity_unverified", review(self.record, self.now)["reasons"])


if __name__ == "__main__":
    unittest.main()
