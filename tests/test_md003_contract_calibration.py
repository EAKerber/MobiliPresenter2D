import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class ContractCalibration(unittest.TestCase):
    def test_independent_contract_consumer_readback(self):
        baseline = json.loads((ROOT / "docs/architecture/metrics/md-003-status-baseline-2026-12-30.json").read_text(encoding="utf8"))
        calibration = baseline["contractCalibration"]
        matrix = json.loads((ROOT / calibration["matrix"]).read_text(encoding="utf8"))
        expected = {}
        for entry in matrix["entries"]:
            for candidate in entry.get("obligationSlices", []):
                consumer = candidate.get("consumer", {}).get("path")
                if not consumer:
                    role = "Rendered Viewer price" if entry["id"] == "ARC-11" else "Admin authoring, explicit Save and fresh reload consumer"
                    consumer = next(step["path"] for step in candidate["steps"] if step["role"] == role)
                expected[candidate["id"]] = (entry["id"], consumer)
        lifecycle = next(entry for entry in matrix["entries"] if entry["id"] == "ARC-06")
        selected = {"ARC-06-viewer-scene", "ARC-06-public-header", "ARC-06-private-navigation"}
        for candidate in lifecycle["lifecycleSlices"]:
            if candidate["id"] in selected:
                expected[candidate["id"]] = ("ARC-06", candidate["consumer"]["path"])
        actual = {row["id"]: (row["contract"], row["consumer"]) for row in calibration["rows"]}
        self.assertEqual(len(actual), len(calibration["rows"]))
        self.assertEqual(actual, expected)
        self.assertEqual(len(set(actual.values())), len(actual))
        self.assertEqual(calibration["totals"]["candidates"], len(actual))
        for field, allowed in [("effort", {1, 2, 4}), ("criticality", {1, 2, 3})]:
            values = [row[field] for row in calibration["rows"]]
            self.assertTrue(set(values) <= allowed)
            self.assertEqual(calibration["totals"][field], sum(values))
        self.assertIn("Not a canonical", calibration["scope"])


if __name__ == "__main__":
    unittest.main()
