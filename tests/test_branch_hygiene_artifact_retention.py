import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RETENTION = {
    "branch-hygiene-bounded.yml": {"m2d-branch-batch-audit-": 14, "m2d-branch-batch-receipt-": 30},
    "branch-hygiene-merged-pr-cleanup.yml": {"m2d-merged-pr-head-cleanup-": 30},
    "branch-hygiene.yml": {"branch-hygiene-": 14},
    "candidate-assets.yml": {"tst018-historical-replay-": 14},
    "module02-fidelity.yml": {"historical-r4-module02-": 30},
    "vis002c-v03-product-pin.yml": {"vis002c-v03-scoped-raster-": 14},
}


class ArtifactRetentionTest(unittest.TestCase):
    def test_scoped_artifacts_have_explicit_retention(self):
        for filename, rules in RETENTION.items():
            workflow = (ROOT / ".github" / "workflows" / filename).read_text(encoding="utf-8")
            for prefix, days in rules.items():
                with self.subTest(workflow=filename, artifact=prefix):
                    steps = re.split(r"(?m)^      - ", workflow)
                    steps = [re.split(r"(?m)(?<=\n) {0,6}\S", step, maxsplit=1)[0] for step in steps]
                    matches = [step for step in steps if re.search(r"(?m)^          name: " + re.escape(prefix), step)]
                    self.assertEqual(len(matches), 1)
                    self.assertIn("actions/upload-artifact@", matches[0])
                    self.assertRegex(matches[0], r"(?m)^          retention-days: " + str(days) + r"\s*$")
                    lines = matches[0].splitlines()
                    retention = next(i for i, line in enumerate(lines) if line.startswith("          retention-days:"))
                    parent = next((line for line in reversed(lines[:retention]) if line.strip() and len(line) - len(line.lstrip()) < 10), "")
                    self.assertEqual(parent.strip(), "with:")


if __name__ == "__main__":
    unittest.main()
