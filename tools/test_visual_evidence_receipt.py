import hashlib
import tempfile
import unittest
from pathlib import Path
from visual_evidence_receipt import inventory


class InventoryTests(unittest.TestCase):
    def test_inventory_is_sorted_and_hashes_bytes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "z.png").write_bytes(b"same")
            (root / "a.png").write_bytes(b"same")
            rows = inventory(root)
            self.assertEqual([r["path"] for r in rows], ["a.png", "z.png"])
            self.assertEqual(rows[0]["sha256"], hashlib.sha256(b"same").hexdigest())
            self.assertEqual(rows[0]["bytes"], 4)

    def test_empty_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(ValueError):
                inventory(directory)


class UploadPolicyTests(unittest.TestCase):
    def test_large_visual_reviews_require_explicit_request(self):
        root = Path(__file__).resolve().parents[1]
        for name in ("candidate-assets", "variant-fidelity"):
            with self.subTest(workflow=name):
                workflow = (root / ".github" / "workflows" / (name + ".yml")).read_text(encoding="utf-8")
                full = workflow.split("- name: Upload full visual review when needed", 1)[1].split("\n      - ", 1)[0]
                self.assertIn("workflow_dispatch", full)
                self.assertIn("inputs.publish_review", full)
                self.assertNotIn("failure()", full)
                self.assertIn("retention-days:", full)
                receipt = workflow.split("- name: Upload compact evidence receipt", 1)[1].split("\n      - ", 1)[0]
                self.assertIn("!cancelled()", receipt)
                self.assertIn("retention-days:", receipt)


    def test_browser_reviews_are_opt_in(self):
        root = Path(__file__).resolve().parents[1]
        for name in ("mobile-browser", "flow-layout-browser", "stone-browser",
                     "summary-pricing-browser", "keyboard-browser", "admin-hierarchy-browser"):
            with self.subTest(workflow=name):
                workflow = (root / ".github" / "workflows" / (name + ".yml")).read_text(encoding="utf-8")
                self.assertIn("inputs.publish_review", workflow)
                full = workflow.split("inputs.publish_review", 1)[1]
                self.assertIn("retention-days:", full)
                self.assertNotIn("failure() || cancelled()", full)

    def test_requested_variant_and_summary_images_expire(self):
        root = Path(__file__).resolve().parents[1]
        for name, marker in (("variant-fidelity", "Upload full visual review when needed"),
                             ("summary-pricing-browser", "Save interface review")):
            with self.subTest(workflow=name):
                workflow = (root / ".github/workflows" / (name + ".yml")).read_text(encoding="utf8")
                review = workflow.split("- name: " + marker, 1)[1].split(chr(10) + "      - ", 1)[0]
                self.assertIn("github.event_name == 'workflow_dispatch' && inputs.publish_review", review)
                self.assertNotIn("failure()", review)
                self.assertIn("retention-days: 3", review)

    def test_viewer_diagnostics_are_bounded(self):
        root = Path(__file__).resolve().parents[1]
        workflow = (root / ".github" / "workflows" / "viewer-base-price-contract-gate.yml").read_text(encoding="utf-8")
        diagnostics = workflow.split("- name: Attach browser diagnostics", 1)[1]
        self.assertIn("failure()", diagnostics)
        self.assertIn("inputs.publish_review", diagnostics)
        self.assertIn("retention-days: 3", diagnostics)


if __name__ == "__main__":
    unittest.main()
