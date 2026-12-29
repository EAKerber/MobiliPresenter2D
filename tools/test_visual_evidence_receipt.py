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

    def test_mobile_images_require_explicit_review(self):
        root = Path(__file__).resolve().parents[1]
        workflow = (root / ".github/workflows/mobile-browser.yml").read_text(encoding="utf8")
        glass = (root / "tests/exposed-sides-glass.cjs").read_text(encoding="utf8")
        self.assertIn("default: false", workflow)
        self.assertEqual(workflow.count("M2D_CAPTURE_REVIEW:"), 3)
        self.assertIn("createVisualReview(browser,output,process.env.M2D_CAPTURE_REVIEW===", glass)
        self.assertNotIn(".screenshot(", glass)
        mobile = (root / "tests/mobile-pip-main-browser.cjs").read_text(encoding="utf8")
        self.assertIn("createVisualReview(", mobile)
        self.assertIn("captureReview(stackedPage,", mobile)
        self.assertIn("captureReview(page,", mobile)
        self.assertNotIn(".screenshot(", mobile)
        helper = (root / "tests/ci/visual-review.cjs").read_text(encoding="utf8")
        self.assertIn("mask: [sensitive]", helper)
        css03 = (root / "tests/css-03-module-number-browser.cjs").read_text(encoding="utf8")
        self.assertIn('process.env.M2D_CSS03_CAPTURE_REVIEW === "1" && process.env.M2D_CSS03_SKIP_CROPS !== "1"', css03)
        automatic = workflow.split("- name: Save structured review results")[1].split("- name: Save mobile review")[0]
        review = workflow.split("- name: Save mobile review")[1].split("- name: Stop local")[0]
        self.assertIn("!/tmp/mobile-browser-review/**/*.png", automatic)
        self.assertIn("!/tmp/glass-occlusion-review/**/*.png", automatic)
        self.assertIn("github.event_name == 'workflow_dispatch' && inputs.publish_review", review)
        self.assertIn("retention-days: 3", review)


    def test_variant_images_require_explicit_review(self):
        root = Path(__file__).resolve().parents[1]
        workflow = (root / ".github/workflows/variant-fidelity.yml").read_text(encoding="utf8")
        receipt = workflow.split("- name: Upload compact evidence receipt")[1].split("- name: Upload full visual review")[0]
        review = workflow.split("- name: Upload full visual review")[1]
        self.assertIn("variant-fidelity-receipt.json", receipt)
        self.assertIn("retention-days: 14", receipt)
        self.assertIn("github.event_name == 'workflow_dispatch' && inputs.publish_review", review)
        self.assertNotIn("failure()", review)
        self.assertIn("retention-days: 3", review)



if __name__ == "__main__":
    unittest.main()
