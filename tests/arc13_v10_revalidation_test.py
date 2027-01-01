"""Negative contracts for carrying historical ARC-13 occurrences forward."""

import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools/arc13"))
import v10_revalidation as revalidation


class RevalidationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = "app/config/sample.js"
        path = self.root / self.source
        path.parent.mkdir(parents=True)
        path.write_bytes(b"status.textContent = label;\n")
        self.sha = hashlib.sha256(path.read_bytes()).hexdigest()
        self.expected = {"source": self.source, "sink": "property:textContent", "expression": "label",
                         "owner": "config", "routeConsumers": ["/config/"], "line": 1, "column": 1}
        self.overlay = {"pinnedSources": {self.source: {}}, "items": [{"id": "old", "expected": self.expected}]}
        self.context = ({"sourcePins": {self.source: self.sha}}, {"items": {"old": "new"}})
        self.inventory = self.root / revalidation.INVENTORY
        self.inventory.parent.mkdir(parents=True)
        self.entry = {**self.expected, "id": "new", "sourceSha256": self.sha, "classification": "unreviewed"}
        self.write_inventory([self.entry])

    def write_inventory(self, entries):
        self.inventory.write_text(json.dumps({"schemaVersion": 4, "status": "candidate-unreviewed", "entries": entries}))

    def verify(self):
        with patch.object(revalidation, "ROOT", self.root), patch.object(revalidation, "line_map", return_value={1: 1}):
            return revalidation.verify(self.context, self.overlay)

    def test_exact_occurrence_only(self):
        self.assertEqual(self.verify()["carriedExactOccurrences"], 1)
        self.write_inventory([{**self.entry, "owner": "admin"}])
        with self.assertRaisesRegex(ValueError, "current occurrence changed"):
            self.verify()

    def test_changed_source_pin_fails_closed(self):
        (self.root / self.source).write_bytes(b"changed\n")
        with self.assertRaisesRegex(ValueError, "current source changed"):
            self.verify()

    def test_superseded_occurrence_reappearance_fails(self):
        self.context[1]["items"]["old"] = None
        with self.assertRaisesRegex(ValueError, "superseded occurrence reappeared"):
            self.verify()
        self.write_inventory([])
        self.assertEqual(self.verify()["supersededUnreviewed"], 1)


if __name__ == "__main__":
    unittest.main()
