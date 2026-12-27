import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class VisualEvidenceRetention(unittest.TestCase):
    def test_recurring_runs_upload_reports_and_review_is_explicit(self):
        for name, report, images in [
            ("development-css00-readback.yml", "artifacts/css-03/**/*.json", "artifacts/css-03/**/*.png"),
            ("development-accordion-semantic-reconcile.yml", "artifacts/how-accordion/report.json", "artifacts/how-accordion/*.png"),
        ]:
            with self.subTest(workflow=name):
                source = (ROOT / ".github/workflows" / name).read_text(encoding="utf8")
                self.assertRegex(source, r"publish_review:\s+description:.*\s+type: boolean\s+default: false")
                steps = re.split(r"(?m)^      - ", source)
                uploads = [step for step in steps if "uses: actions/upload-artifact@v4" in step]
                self.assertEqual(len(uploads), 2)
                self.assertIn(report, uploads[0])
                self.assertNotIn(".png", uploads[0])
                self.assertIn("retention-days: 7", uploads[0])
                self.assertIn("github.event_name == 'workflow_dispatch' && inputs.publish_review", uploads[1])
                self.assertIn(images, uploads[1])
                self.assertIn("retention-days: 3", uploads[1])


if __name__ == "__main__":
    unittest.main()
