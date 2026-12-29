import unittest
from unittest.mock import patch
from types import SimpleNamespace
from tools import development_vis002_reference_pin_audit as audit


class MainLineageTests(unittest.TestCase):
    def test_advanced_main_preserves_historical_base(self):
        current = "a" * 40
        with patch.object(audit, "git", side_effect=[current, audit.MAIN]), \
             patch.object(audit.subprocess, "run", return_value=SimpleNamespace(returncode=1, stdout="", stderr="")):
            self.assertEqual(audit.verify_main_lineage(), current)

    def test_divergent_main_and_runtime_activation_fail_closed(self):
        with patch.object(audit, "git", side_effect=["a" * 40, "b" * 40]):
            with self.assertRaisesRegex(RuntimeError, "MAIN_HISTORY_DIVERGED"):
                audit.verify_main_lineage()
        with patch.object(audit, "git", side_effect=["a" * 40, audit.MAIN]), \
             patch.object(audit.subprocess, "run", return_value=SimpleNamespace(returncode=0, stdout="app/example.css", stderr="")):
            with self.assertRaisesRegex(RuntimeError, "MAIN_REFERENCE_ACTIVATED"):
                audit.verify_main_lineage()

    def test_scan_error_is_not_treated_as_no_matches(self):
        with patch.object(audit, "git", side_effect=[audit.MAIN, audit.MAIN]), \
             patch.object(audit.subprocess, "run", return_value=SimpleNamespace(returncode=2, stdout="", stderr="error")):
            with self.assertRaisesRegex(RuntimeError, "MAIN_RUNTIME_SCAN_FAILED"):
                audit.verify_main_lineage()

    def test_reference_data_remains_immutable(self):
        self.assertEqual(audit.PINNED_FILES, {
            "design-system/audits/p-token-01b-current-css-literal-observations.json",
            "design-system/pins/vis-002/v0.1.0/PIN.json",
            "design-system/pins/vis-002/v0.1.0/approved-palette-reference.css",
            "design-system/pins/vis-002/v0.1.0/approved-palette-reference.manifest.json",
        })
        self.assertTrue(audit.PINNED_FILES.isdisjoint(audit.EVOLVED_FILES))
