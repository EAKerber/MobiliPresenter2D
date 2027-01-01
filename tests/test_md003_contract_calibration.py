import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def pinned_bytes(test, commit, path, blob):
    # Read the historical tree, not a later revision of the working crosswalk.
    import hashlib
    import subprocess

    # Squash may remove the source commit from reachable history. Read the
    # exact pinned blob when the commit is absent, and verify its hash below.
    has_commit = not subprocess.run(["git", "cat-file", "-e", commit + "^{commit}"], cwd=ROOT, capture_output=True).returncode
    args = ["git", "show", commit + ":" + path] if has_commit else ["git", "cat-file", "blob", blob]
    raw = subprocess.check_output(args, cwd=ROOT)
    test.assertEqual(hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest(), blob, path)
    return raw


class ContractCalibration(unittest.TestCase):
    def test_bounded_weights_follow_contract_consumer_risk(self):
        baseline = json.loads((ROOT / "docs/architecture/metrics/md-003-status-baseline-2026-12-30.json").read_text(encoding="utf8"))
        # The scoped rubric distinguishes static provenance, navigation/runtime,
        # and authority boundaries. These weights are not measured time.
        calibration = baseline["contractCalibration"]
        matrix = json.loads((ROOT / calibration["matrix"]).read_text(encoding="utf8"))
        slices = {s["id"]: s for entry in matrix["entries"]
                  for s in entry.get("obligationSlices", []) + entry.get("lifecycleSlices", [])}
        for row in calibration["rows"]:
            contract, consumer = row["contract"], row["consumer"]
            source = slices[row["id"]]
            if contract in ("ARC-11", "ARC-12"):
                expected = (4, 3)
            elif contract in ("ARC-03", "ARC-06", "ARC-10", "ARC-13"):
                runtime = contract == "ARC-06" or "runtime" in (source.get("route") or "")
                effort = 2 if runtime or row["id"] == "ARC-10-04" else 1
                risk = 3 if row["id"] in ("ARC-13-07", "ARC-06-private-navigation") else (
                    1 if contract == "ARC-13" and not runtime else 2)
                expected = (effort, risk)
            else:
                self.fail(f"Unclassified contract {contract}: {consumer}")
            self.assertEqual((row["effort"], row["criticality"]), expected, row["id"])

        weights = {
            "admin-v5-save-publication": (4, 3),
            "buyer-configuration-endpoint": (4, 3),
            "admin-configuration-bootstrap": (4, 3),
            "grant-administration": (4, 3),
            "private-edge-gate": (2, 3),
            "private-navigation": (2, 2),
            "temporary-session-logout": (2, 3),
            "temporary-session-redeem": (4, 3),
            "admin-staff-grant-management": (4, 3),
        }
        for row in baseline["boundedNonArcCalibration"]["rows"]:
            self.assertIn(row["consumer"], weights)
            self.assertEqual((row["effort"], row["criticality"]), weights[row["consumer"]],
                             (row["contract"], row["consumer"]))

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

    def test_declared_arc_denominator(self):
        import subprocess
        data = json.loads((ROOT / "docs/architecture/metrics/md-003-status-baseline-2026-12-30-arc.json").read_text(encoding="utf8"))
        source = data["source"]
        revision = source["declaredMatrixCommit"] + ":" + source["matrix"]
        if subprocess.run(["git", "cat-file", "-e", revision], cwd=ROOT, capture_output=True).returncode:
            self.skipTest("Pinned source commit unavailable in this checkout")
        self.assertEqual(subprocess.check_output(["git", "rev-parse", revision], cwd=ROOT, text=True).strip(), source["declaredMatrixBlob"])
        matrix = json.loads(subprocess.check_output(["git", "show", revision], cwd=ROOT))
        risk = {"ARC-01": 3, "ARC-02": 2, "ARC-03": 2, "ARC-04": 2, "ARC-05": 2,
                "ARC-06": 3, "ARC-07": 3, "ARC-08": 2, "ARC-10": 2, "ARC-11": 3,
                "ARC-12": 3, "ARC-13": 2, "ARC-14": 2, "ARC-15": 3}
        self.assertEqual(data["criticalityByContract"], risk)
        expected, unresolved, declared = {}, [], 0
        for entry in matrix["entries"]:
            original = entry["id"]
            contract = "ARC-13" if original == "ARC-09" else original
            for consumer in entry["consumers"]:
                if not consumer.get("path"):
                    unresolved.append({"contract": original, "reason": consumer["scope"]})
                    continue
                declared += 1
                path = consumer["path"]
                expected.setdefault((contract, path), {})[original] = consumer["blobSha"]
        actual = {}
        for row in data["rows"]:
            key = (row["contract"], row["consumer"])
            self.assertNotIn(key, actual)
            actual[key] = row["declaredPins"]
            effort = 4 if key[0] in ("ARC-11", "ARC-12") or key[1].startswith("netlify/") else 1 if key[1].endswith(".html") else 2
            self.assertEqual(row["effort"], effort)
            self.assertEqual(row["criticality"], risk[key[0]])
            self.assertRegex(row["consumerBlob"], r"^[0-9a-f]{40}$")
        self.assertEqual(actual, expected)
        self.assertEqual(data["unresolved"], unresolved)
        self.assertEqual(data["totals"], {
            "declaredPairs": declared, "canonicalPairs": len(actual),
            "effort": sum(r["effort"] for r in data["rows"]),
            "criticality": sum(r["criticality"] for r in data["rows"]),
            "driftedPairs": sum(any(pin != r["consumerBlob"] for pin in r["declaredPins"].values()) for r in data["rows"]),
            "unresolvedScopes": len(unresolved),
        })

    def test_declared_arc_source_tree(self):
        import subprocess
        data = json.loads((ROOT / "docs/architecture/metrics/md-003-status-baseline-2026-12-30-arc.json").read_text(encoding="utf8"))
        commit = data["source"]["commit"]
        found = subprocess.run(["git", "cat-file", "-e", commit + "^{commit}"], cwd=ROOT, capture_output=True)
        if found.returncode:
            self.skipTest("Pinned source commit unavailable in this checkout")
        listing = subprocess.check_output(["git", "ls-tree", "-r", "--full-tree", commit, "--", data["source"]["matrix"], *sorted({r["consumer"] for r in data["rows"]})], cwd=ROOT, text=True)
        blobs = {}
        for line in listing.splitlines():
            metadata, name = line.split("\t", 1)
            blobs[name] = metadata.split()[2]
        self.assertEqual(blobs[data["source"]["matrix"]], data["source"]["matrixBlob"])
        for row in data["rows"]:
            self.assertEqual(blobs[row["consumer"]], row["consumerBlob"])


    def test_registered_dimensions_independent_readback(self):
        import hashlib
        from collections import Counter

        baseline = json.loads((ROOT / "docs/architecture/metrics/md-003-status-baseline-2026-12-30.json").read_text(encoding="utf8"))
        fields = baseline["fields"]
        rows = baseline["rows"]
        self.assertEqual(fields, ["id", "priority", "reconciliation", "local", "development",
                                  "main", "technicalValidation", "approvalPublication"])
        self.assertEqual(len(rows), 125)
        self.assertEqual(len({row[0] for row in rows}), 125)
        self.assertTrue(all(len(row) == len(fields) for row in rows))
        encoded = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode("utf8")
        self.assertEqual(hashlib.sha256(encoded).hexdigest(), baseline["projectionSha256"])
        self.assertEqual(dict(Counter(row[1] for row in rows)), baseline["priorityCounts"])
        for index, field in enumerate(fields[2:], start=2):
            counts = Counter(row[index] for row in rows)
            dimension = baseline["dimensions"][field]
            self.assertEqual(dict(counts), dimension["counts"], field)
            self.assertEqual(counts["done"], dimension["done"], field)
            self.assertEqual(len(rows) - counts["not_applicable"], dimension["applicable"], field)
            self.assertEqual(counts["unknown"], dimension["unknown"], field)
        self.assertIn("not measured", baseline["rules"]["effort"])

    def test_registered_dimensions_match_pinned_source(self):
        import subprocess

        baseline = json.loads((ROOT / "docs/architecture/metrics/md-003-status-baseline-2026-12-30.json").read_text(encoding="utf8"))
        source = baseline["source"]
        revision = source["commit"] + ":" + source["path"]
        probe = subprocess.run(["git", "cat-file", "-e", revision], cwd=ROOT, capture_output=True)
        if probe.returncode:
            self.skipTest("Pinned register commit unavailable in this checkout")
        blob = subprocess.check_output(["git", "rev-parse", revision], cwd=ROOT, text=True).strip()
        self.assertEqual(blob, source["blob"])
        register = json.loads(subprocess.check_output(["git", "show", revision], cwd=ROOT))
        entries = sorted(register["entries"], key=lambda entry: entry["id"])
        self.assertEqual([[entry[field] for field in baseline["fields"]] for entry in entries], baseline["rows"])

    def test_bounded_non_arc_contract_consumer_pairs(self):
        from collections import defaultdict
        import hashlib

        baseline = json.loads((ROOT / "docs/architecture/metrics/md-003-status-baseline-2026-12-30.json").read_text(encoding="utf8"))
        calibration = baseline["boundedNonArcCalibration"]
        aliases = calibration["rules"]["consumerNormalization"]
        expected = defaultdict(list)
        for path, blob in calibration["source"]["blobs"].items():
            raw = pinned_bytes(self, calibration["source"]["commit"], path, blob)
            crosswalk = json.loads(raw)
            assertions = crosswalk["assertions"] + ([crosswalk["adminStaffProof"]] if "adminStaffProof" in crosswalk else [])
            for assertion in assertions:
                for contract in assertion["contract"]:
                    expected[(contract, aliases[assertion["consumer"]])].append([path, assertion["assertionId"]])
        actual = {}
        for row in calibration["rows"]:
            key = (row["contract"], row["consumer"])
            self.assertNotIn(key, actual)
            self.assertIn(row["effort"], (1, 2, 4))
            self.assertIn(row["criticality"], (1, 2, 3))
            actual[key] = sorted(row["assertions"])
        self.assertEqual(actual, {key: sorted(value) for key, value in expected.items()})
        self.assertEqual(calibration["totals"], {
            "pairs": len(actual), "effort": sum(row["effort"] for row in calibration["rows"]),
            "criticality": sum(row["criticality"] for row in calibration["rows"]),
        })

    def test_public_browser_accessibility_slice(self):
        import hashlib
        baseline = json.loads((ROOT / "docs/architecture/metrics/md-003-status-baseline-2026-12-30.json").read_text(encoding="utf8"))
        calibration = baseline["publicAccessibilityCalibration"]
        source = calibration["source"]
        raw = pinned_bytes(self, source["commit"], source["path"], source["blob"])
        crosswalk = json.loads(raw)
        assertions = {a["assertionId"]: a for a in crosswalk["assertions"]}
        selected = ["public-browser-zoom", "public-default-font"]
        expected = {c: selected for c in ("CMP-004", "TST-021")}
        for assertion_id in selected:
            contracts = assertions[assertion_id]["contract"]
            self.assertTrue(all(any(c == label.split()[0] for label in contracts) for c in expected))
        actual = {}
        for row in calibration["rows"]:
            self.assertEqual(row["consumer"], "public-browser-accessibility")
            self.assertNotIn(row["contract"], actual)
            self.assertEqual((row["effort"], row["criticality"]), (2, 2))
            actual[row["contract"]] = row["assertions"]
        self.assertEqual(actual, expected)
        self.assertEqual(calibration["totals"], {"pairs": 2, "effort": 4, "criticality": 4})


    def test_public_navigation_and_interaction_slices(self):
        import hashlib
        baseline = json.loads((ROOT / "docs/architecture/metrics/md-003-status-baseline-2026-12-30.json").read_text(encoding="utf8"))
        navigation = baseline["publicNavigationCalibration"]
        interaction = baseline["publicInteractionCalibration"]
        self.assertEqual(navigation["source"], interaction["source"])
        source = navigation["source"]
        raw = pinned_bytes(self, source["commit"], source["path"], source["blob"])
        assertions = {a["assertionId"]: a for a in json.loads(raw)["assertions"]}
        expected = {
            ("NAV-004", "public-header-navigation"): ["nav-routes-controller-theme-state", "menu-keyboard-pointer-and-focus"],
            ("NAV-005", "public-header-navigation"): ["nav-routes-controller-theme-state", "menu-keyboard-pointer-and-focus", "public-header-fit-and-how-hero-visibility"],
            ("NAV-005", "viewer-first-level-header"): ["viewer-shared-first-level-header"],
            ("CMP-003", "landing-carousel"): ["development-carousel-and-theme-state"],
            ("CMP-013", "how-economy-disclosure"): ["about-skip-link-and-how-economy-disclosure"],
            ("TST-021", "public-video-fullscreen"): ["development-public-video-fullscreen"],
        }
        actual = {}
        for calibration in (navigation, interaction):
            for row in calibration["rows"]:
                key = (row["contract"], row["consumer"])
                self.assertNotIn(key, actual)
                self.assertEqual((row["effort"], row["criticality"]), (2, 2))
                actual[key] = row["assertions"]
                for assertion_id in row["assertions"]:
                    labels = assertions[assertion_id]["contract"]
                    if row["contract"] == "CMP-013":
                        self.assertEqual(row["consumer"], "how-economy-disclosure")
                        self.assertEqual(row["sourceLabel"], "Como funciona economy disclosure semantics")
                        self.assertIn(row["sourceLabel"], labels)
                        browser_source = row["supportingSource"]
                        browser = pinned_bytes(self, source["commit"], browser_source["path"], browser_source["blob"]).decode("utf8")
                        for anchor in ('id+" one shared details panel"', 'id+" selecting another card collapses previous"',
                                       'id+" panel follows the active card row"'):
                            self.assertIn(anchor, browser)
                    else:
                        self.assertIn(row["contract"], [label.split()[0] for label in labels])
            count = len(calibration["rows"])
            self.assertEqual(calibration["totals"], {"pairs": count, "effort": count * 2, "criticality": count * 2})
        self.assertEqual(actual, expected)


    def test_current_status_readback_from_pinned_register(self):
        from collections import Counter
        data = json.loads((ROOT / "docs/architecture/metrics/md-003-status-baseline-2026-12-31-readback.json").read_text(encoding="utf8"))
        source = data["source"]
        entries = json.loads(pinned_bytes(self, source["commit"], source["path"], source["blob"]))["entries"]
        self.assertEqual(len(entries), 125)
        self.assertEqual(len({e["id"] for e in entries}), 125)
        for field, actual in data["dimensions"].items():
            counts = Counter(e[field] for e in entries)
            denominator = len(entries) - counts["not_applicable"]
            upper = counts["done"] + sum(counts[k] for k in ("partial", "unknown", "unreviewed", "blocked"))
            percent = lambda n: ((10000 * n + denominator // 2) // denominator) / 100 if denominator else None
            self.assertEqual(actual, {"counts": dict(counts), "applicable": denominator,
                                      "confirmedPct": percent(counts["done"]), "possibleUpperPct": percent(upper)})
        for scope in data["contractScopes"]:
            pinned_bytes(self, source["commit"], scope["path"], scope["blob"])

    def test_bounded_weighted_tracks_from_pinned_sources(self):
        data = json.loads((ROOT / "docs/architecture/metrics/md-003-bounded-weighted-readback-2027-01-01.json").read_text(encoding="utf8"))
        source = data["source"]
        register = json.loads(pinned_bytes(self, source["commit"], source["register"], source["registerBlob"]))
        calibration = json.loads(pinned_bytes(self, source["commit"], source["calibration"], source["calibrationBlob"]))
        statuses = {row["id"]: row for row in register["entries"]}
        pairs = [(row["contract"], row["consumer"], row) for group in data["scope"]["groups"] for row in calibration[group]["rows"]]
        self.assertEqual(len(pairs), data["scope"]["pairs"])
        self.assertEqual(len({(contract, consumer) for contract, consumer, _ in pairs}), len(pairs))
        for field, weights in data["tracks"].items():
            for weight, actual in weights.items():
                applicable = confirmed = possible = 0
                for contract, _, row in pairs:
                    status = statuses.get(contract, {}).get(field, "unknown")
                    if status == "not_applicable":
                        continue
                    applicable += row[weight]
                    if status == "done":
                        confirmed += row[weight]
                    if status in ("done", "partial", "unknown", "unreviewed", "blocked"):
                        possible += row[weight]
                pct = lambda value: ((10000 * value + applicable // 2) // applicable) / 100 if applicable else None
                self.assertEqual(actual, {"applicableWeight": applicable, "confirmedWeight": confirmed,
                    "possibleWeight": possible, "confirmedPct": pct(confirmed), "possibleUpperPct": pct(possible)})

if __name__ == "__main__":
    unittest.main()
