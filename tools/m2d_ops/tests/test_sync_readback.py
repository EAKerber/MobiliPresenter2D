import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "sync_readback.py"


class ReadbackProjectionTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.art = self.root / "artifact"
        self.art.mkdir()
        self.refs = {"main": "a" * 40, "development": "b" * 40, "designSystem": "c" * 40}
        self.plan = "d" * 40
        self.files = {
            "observation": {"refs": self.refs, "observationId": "fixture", "planPinMatches": True, "sourceBlobs": {"plan": self.plan}},
            "validation": {"observation_integrity": "PASS", "planPinMatches": True, "planCheck": {"complete": True}, "invalid_edges": [], "dependency_cycles": []},
            "status": {"observationId": "fixture", "refs": self.refs, "total": 125, "registered_claims_not_independent_validation": {"reconciliation": {"done": 22, "partial": 34, "unreviewed": 69}}},
            "pilot-candidates": {"invalid_edges": [], "dependency_cycles": [], "candidates": [{"id": "TST-002", "state": "asserted_dependency_pending"}], "edges": [], "bites": []},
            "pilot-notes": {"reviewLedger": [{"reviewerType": "agent"}]},
        }
        self.files["observation"]["entries"] = [
            {"id": f"FIX-{i:03}", "reconciliation": state}
            for i, state in enumerate(["done"] * 22 + ["partial"] * 34 + ["unreviewed"] * 69)
        ]
        self.reseal()
        self.register = self.root / "docs/architecture/plan-v0.9-execution-register.json"
        self.register.parent.mkdir(parents=True)
        self.register.write_text(json.dumps({"schema": "PlanV09OperationalRegister/1", "planSource": {"blobSha": self.plan}, "entries": [{"id": "TST-002", "reconciliation": "partial"}], "pilotControl": {"version": "M2D-V5-125ID/1", "nextAction": "keep"}}), encoding="utf-8")
        self.before = self.register.read_bytes()
        self.output = self.root / "github-output"
        self.output.write_text("existing=true\n", encoding="utf-8")
        self.args = ["--artifact-dir", str(self.art), "--repo", str(self.root), "--run-id", "123", "--run-number", "4", "--run-started-at", "2026-11-30T00:00:00Z", "--product-main-sha", self.refs["main"], "--product-development-sha", self.refs["development"], "--design-system-main-sha", self.refs["designSystem"], "--artifact-id", "456", "--artifact-digest", "sha256:" + "e" * 64, "--artifact-expires-at", "2026-12-14T00:00:00Z"]

    def reseal(self):
        observation = self.files["observation"]
        raw = {key: value for key, value in observation.items() if key != "observationId"}
        observation["observationId"] = hashlib.sha256(json.dumps(raw, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        self.files["status"]["observationId"] = observation["observationId"]

    def run_cli(self, *extra, missing=None, units="22"):
        for key, value in self.files.items():
            path = self.art / f"m2d-operations-{key}.json"
            if key == missing:
                path.unlink(missing_ok=True)
            else:
                path.write_text(json.dumps(value), encoding="utf-8")
        (self.art / "m2d-operations-unit-test-count.txt").write_text(units, encoding="utf-8")
        return subprocess.run([sys.executable, str(SCRIPT), *self.args, *extra], capture_output=True, text=True, env={**os.environ, "GITHUB_OUTPUT": str(self.output)})

    def unchanged(self):
        self.assertEqual(self.register.read_bytes(), self.before)
        self.assertEqual(self.output.read_text(), "existing=true\n")

    def test_projection_idempotent_and_no_writes(self):
        first = self.run_cli("--output-only")
        second = self.run_cli("--output-only")
        self.assertEqual(first.returncode, 0, first.stderr)
        self.assertEqual(first.stdout, second.stdout)
        data = json.loads(first.stdout)
        self.assertEqual(data["schema"], "M2DOpsReadback/1")
        self.assertEqual(data["registerReconciliation"]["partial"], 34)
        self.assertEqual(data["latestReadback"]["graphPilot"]["humanDispositions"], 0)
        self.assertEqual(data["latestReadback"]["graphPilot"]["assertedDependencyWarnings"], ["TST-002"])
        self.unchanged()

    def test_projection_accepts_zero_reconciliation_state(self):
        for entry in self.files["observation"]["entries"]:
            if entry["reconciliation"] == "unreviewed":
                entry["reconciliation"] = "partial"
        self.files["status"]["registered_claims_not_independent_validation"]["reconciliation"] = {
            "done": 22, "partial": 103, "unreviewed": 0
        }
        self.reseal()
        result = self.run_cli("--output-only")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout)["registerReconciliation"]["unreviewed"], 0)
        self.unchanged()

    def test_legacy_equivalence_and_idempotence(self):
        projection = json.loads(self.run_cli("--output-only").stdout)
        first = self.run_cli()
        self.assertEqual(first.returncode, 0, first.stderr)
        saved = json.loads(self.register.read_text())
        self.assertEqual(saved["pilotControl"]["latestReadback"], projection["latestReadback"])
        self.assertEqual(saved["pilotControl"]["registerReconciliation"], projection["registerReconciliation"])
        self.assertEqual(saved["entries"], json.loads(self.before)["entries"])
        self.assertEqual(saved["pilotControl"]["nextAction"], "keep")
        self.assertFalse(json.loads(self.run_cli().stdout)["changed"])

    def test_failure_cases_no_writes(self):
        cases = [
            ("observation", "refs", {**self.refs, "development": "f" * 40}),
            ("status", "observationId", "different"),
            ("validation", "observation_integrity", "SKIPPED"),
            ("validation", "planPinMatches", False),
            ("validation", "invalid_edges", ["bad"]),
            ("validation", "dependency_cycles", ["TST-002"]),
            ("status", "total", 124),
            ("status", "registered_claims_not_independent_validation", {"reconciliation": {"done": 22, "partial": 34, "unreviewed": 68}}),
        ]
        for file, key, value in cases:
            with self.subTest(file=file, key=key):
                old = self.files[file][key]
                self.files[file][key] = value
                try:
                    result = self.run_cli("--output-only")
                    self.assertNotEqual(result.returncode, 0)
                    self.assertEqual(result.stdout, "")
                    self.unchanged()
                finally:
                    self.files[file][key] = old

    def test_adversarial_projection_inputs(self):
        cases = [
            ("status", "registered_claims_not_independent_validation", {"reconciliation": {"done": -1, "partial": 57, "unreviewed": 69}}),
            ("status", "registered_claims_not_independent_validation", {"reconciliation": {"done": 21, "partial": 35, "unreviewed": 69}}),
            ("validation", "invalid_edges", None),
            ("pilot-candidates", "invalid_edges", ["bad"]),
            ("observation", "entries", []),
        ]
        for file, key, value in cases:
            with self.subTest(file=file, key=key):
                old = self.files[file][key]
                self.files[file][key] = value
                try:
                    result = self.run_cli("--output-only")
                    self.assertNotEqual(result.returncode, 0)
                    self.assertEqual(result.stdout, "")
                    self.unchanged()
                finally:
                    self.files[file][key] = old
        for arg, value in [("--artifact-digest", "sha256:fake"), ("--artifact-expires-at", "2026-11-29T00:00:00Z")]:
            with self.subTest(arg=arg):
                index = self.args.index(arg) + 1
                old = self.args[index]
                self.args[index] = value
                try:
                    result = self.run_cli("--output-only")
                    self.assertNotEqual(result.returncode, 0)
                    self.assertEqual(result.stdout, "")
                    self.unchanged()
                finally:
                    self.args[index] = old

    def test_missing_artifact_and_missing_units(self):
        for kwargs in ({"missing": "pilot-notes"}, {"units": "0"}):
            with self.subTest(**kwargs):
                result = self.run_cli("--output-only", **kwargs)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(result.stdout, "")
                self.unchanged()


class WorkflowRetentionTests(unittest.TestCase):
    def test_only_readback_inputs_are_uploaded_for_a_bounded_period(self):
        import re
        import runpy

        inputs = runpy.run_path(str(SCRIPT))["FILES"]
        workflow = SCRIPT.parents[2] / ".github/workflows/development-m2d-ops-live-snapshot.yml"
        text = workflow.read_text(encoding="utf-8")
        upload = text.split("      - name: Upload M2D Operations shadow-pilot evidence", 1)[1]
        upload = upload.split("\n  project-validated-readback:", 1)[0]
        files = re.findall(r"(?m)^            \$\{\{ runner\.temp \}\}/([^\s]+)", upload)
        self.assertCountEqual(files, [*inputs.values(), "m2d-operations-captured-at.txt"])
        retention = re.search(r"(?m)^          retention-days: (\d+)\s*$", upload)
        self.assertIsNotNone(retention)
        self.assertGreaterEqual(int(retention.group(1)), 1)
        self.assertLessEqual(int(retention.group(1)), 3)

if __name__ == "__main__":
    unittest.main()
