import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class VisualEvidenceRetention(unittest.TestCase):
    def test_recurring_runs_upload_reports_and_review_is_explicit(self):
        for name, report, images in [
            ("development-viewer-nav005-semantic.yml", "artifacts/viewer-secondary-header/report.json", "artifacts/viewer-secondary-header/*.png"),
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

    def test_legacy_ux_gate_retains_images_only_on_request(self):
        workflow = (ROOT / ".github/workflows/ux-auth-viewer-integration-gate.yml").read_text(encoding="utf8")
        uploads = [step for step in re.split(r"(?m)^      - ", workflow)
                   if "uses: actions/upload-artifact@v4" in step]
        self.assertEqual(len(uploads), 2)
        self.assertNotIn("*.png", uploads[0])
        self.assertIn("artifacts/viewer-overview-editorial/report.json", uploads[0])
        self.assertIn("github.event_name == 'workflow_dispatch' && inputs.publish_review", uploads[1])
        self.assertIn("artifacts/viewer-overview-editorial/*.png", uploads[1])
        self.assertIn("retention-days: 3", uploads[1])
        source = (ROOT / "tests/viewer-overview-editorial-browser-gate.mjs").read_text(encoding="utf8")
        self.assertIn('publishReview?await page.locator(".block-overview").screenshot', source)
        self.assertIn("if(publishReview&&c.id===ids[2])", source)
        self.assertIn("baselineSha:process.env.BASELINE_SHA", source)
        self.assertIn("ref: 026f04aa88beae41d1242288421b658670d048d4", workflow)

    def test_mobile_glass_and_css_crops_require_explicit_review(self):
        glass = (ROOT / "tests/exposed-sides-glass.cjs").read_text(encoding="utf8")
        css = (ROOT / "tests/css-03-module-number-browser.cjs").read_text(encoding="utf8")
        mobile = (ROOT / ".github/workflows/mobile-browser.yml").read_text(encoding="utf8")
        css_workflow = (ROOT / ".github/workflows/development-css00-readback.yml").read_text(encoding="utf8")
        self.assertIn("createVisualReview(browser,output,process.env.M2D_CAPTURE_REVIEW===", glass)
        self.assertIn("await review(page,name+'.png'", glass)
        self.assertIn('process.env.M2D_CAPTURE_REVIEW === "1"', css)
        for workflow in [mobile, css_workflow]:
            self.assertRegex(workflow, r"M2D_CAPTURE_REVIEW:.*workflow_dispatch.*inputs.publish_review")
        review = mobile.split("- name: Save mobile review")[1].split("- name:")[0]
        self.assertIn("retention-days: 3", review)

    def test_public_menu_diagnostics_do_not_publish_unrequested_images(self):
        workflow = (ROOT / ".github/workflows/p-comp-01-public-menu-gate.yml").read_text(encoding="utf8")
        source = (ROOT / "tests/public-header-controller-gate.mjs").read_text(encoding="utf8")
        self.assertRegex(workflow, r"publish_review:\s+description:.*\s+type: boolean\s+default: false")
        uploads = [step for step in re.split(r"(?m)^      - ", workflow)
                   if "uses: actions/upload-artifact@v4" in step]
        self.assertEqual(len(uploads), 2)
        self.assertNotIn(".png", uploads[0])
        self.assertIn("artifacts/p-comp-01/*.json", uploads[0])
        self.assertIn("retention-days: 7", uploads[0])
        self.assertIn("github.event_name == 'workflow_dispatch' && inputs.publish_review", uploads[1])
        self.assertIn("retention-days: 3", uploads[1])
        self.assertIn('const publishReview=process.env.PUBLISH_REVIEW==="true"', source)
        for line in source.splitlines():
            if "await writeFile(prefix+" in line and ".png" in line:
                self.assertIn("if(publishReview)", line)
        self.assertIn("-diagnostic.json", source)
        self.assertIn("assert.ok(after.closed.equals", source)

    def test_admin_review_uses_masked_context_and_short_retention(self):
        source = (ROOT / "tests/admin-hierarchy-browser.cjs").read_text(encoding="utf8")
        workflow = (ROOT / ".github/workflows/admin-hierarchy-browser.yml").read_text(encoding="utf8")
        self.assertIn("createVisualReview(browser, reviewDir, true", source)
        self.assertNotIn("page.screenshot(", source)
        uploads = [step for step in re.split(r"(?m)^      - ", workflow)
                   if "uses: actions/upload-artifact@v4" in step]
        self.assertEqual(len(uploads), 2)
        self.assertIn("retention-days: 14", uploads[0])
        self.assertIn("github.event_name == 'workflow_dispatch' && inputs.publish_review", uploads[1])
        self.assertIn("retention-days: 3", uploads[1])
        self.assertEqual(workflow.count("      - 'tests/ci/visual-review.cjs'"), 2)
        self.assertEqual(workflow.count("      - 'tests/test_visual_evidence_retention.py'"), 2)
        self.assertIn("python3 -B -m unittest discover -s tests -p test_visual_evidence_retention.py", workflow)

    def test_flow_review_masks_sensitive_fields_and_images_expire(self):
        flow = (ROOT / "tests/flow-layout-browser.cjs").read_text(encoding="utf8")
        helper = (ROOT / "tests/ci/visual-review.cjs").read_text(encoding="utf8")
        self.assertIn('mask: [sensitiveFields(page)]', flow)
        for field in ['type="password"', 'type="email"', 'type="tel"', 'autocomplete*="password"', 'data-sensitive']:
            self.assertIn(field, helper)
        for workflow, name in [
            ("flow-layout-browser.yml", "Save flow layout review"),
            ("keyboard-browser.yml", "Save full keyboard review when needed"),
            ("stone-browser.yml", "Save interface review"),
        ]:
            source = (ROOT / ".github/workflows" / workflow).read_text(encoding="utf8")
            steps = [step for step in re.split(r"(?m)^      - ", source)
                     if "uses: actions/upload-artifact@v4" in step and "name: " + name in step]
            self.assertTrue(steps, workflow)
            for step in steps:
                self.assertIn("github.event_name == 'workflow_dispatch' && inputs.publish_review", step)
                self.assertIn("retention-days: 3", step)

    def test_mobile_public_and_keyboard_captures_protect_sensitive_fields(self):
        for name in ["mobile-pip-main-browser.cjs", "public-pages-smoke.cjs"]:
            source = (ROOT / "tests" / name).read_text(encoding="utf8")
            self.assertIn('require("./ci/visual-review.cjs")', source)
            self.assertIn("createVisualReview(", source)
            self.assertNotIn("page.screenshot(", source)
            self.assertNotIn("stackedPage.screenshot(", source)
        keyboard = (ROOT / "tests/keyboard-browser.cjs").read_text(encoding="utf8")
        self.assertIn("mask: [sensitiveFields(keyboardDiagnosticPage)]", keyboard)
        workflow = (ROOT / ".github/workflows/public-routing-before-clerk.yml").read_text(encoding="utf8")
        self.assertEqual(workflow.count("      - 'tests/ci/visual-review.cjs'"), 2)

    def test_contextual_review_contracts_for_product_browsers(self):
        helper = (ROOT / "tests/ci/visual-review.cjs").read_text(encoding="utf8")
        for field in ["mask: [sensitive]", "browserVersion: browser.version()", "dataSource, sourceSha:", "contract"]:
            self.assertIn(field, helper)
        for name in ["mobile-pip-main-browser.cjs", "stone-browser.cjs", "summary-pricing-browser.cjs"]:
            with self.subTest(browser=name):
                source = (ROOT / "tests" / name).read_text(encoding="utf8")
                self.assertIn("createVisualReview(", source)
                self.assertIn("captureReview(", source)
                self.assertNotIn(".screenshot(", source)

    def test_browser_images_are_only_written_for_requested_review(self):
        for name in ["how-accordion-grid-browser-gate.mjs", "viewer-secondary-header-browser-gate.mjs"]:
            source = (ROOT / "tests" / name).read_text(encoding="utf8")
            self.assertIn('const publishReview=process.env.PUBLISH_REVIEW==="true"', source)
            if name.startswith("how-"):
                for line in source.splitlines():
                    if "await writeFile(" in line and ".png" in line:
                        self.assertIn("if(publishReview)", line)
            else:
                self.assertRegex(source, r"if\(publishReview&&\(width===320\|\|width===1366\)\)\{\s*await writeFile")
            self.assertIn("report.json", source)


if __name__ == "__main__":
    unittest.main()
