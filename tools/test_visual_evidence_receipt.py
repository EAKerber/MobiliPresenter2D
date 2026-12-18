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


if __name__ == "__main__":
    unittest.main()
