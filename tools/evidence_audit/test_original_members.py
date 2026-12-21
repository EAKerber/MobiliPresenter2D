import hashlib
import pathlib
import sys
import tempfile
import unittest
import warnings
import zipfile
from unittest.mock import patch

sys.path.insert(0, str(pathlib.Path(".audit-baseline/tools/evidence_maintenance").resolve()))
import original_members as o


class OriginalMembersTest(unittest.TestCase):
    def make_zip(self, path, entries, comment=b""):
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
                for name, data in entries:
                    z.writestr(name, data)
                z.comment = comment
        raw = path.read_bytes()
        return {"bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}

    @patch.object(o.c, "eligible_members", return_value=True)
    def test_envelope_difference_and_member_change(self, _):
        with tempfile.TemporaryDirectory() as d:
            p = pathlib.Path(d) / "a.zip"
            a = self.make_zip(p, [("a.png", b"one")])
            first = o.member_fingerprint(p, a)
            b = self.make_zip(p, [("a.png", b"one")], b"different envelope")
            self.assertNotEqual(a["sha256"], b["sha256"])
            self.assertEqual(first, o.member_fingerprint(p, b))
            c = self.make_zip(p, [("a.png", b"two")])
            self.assertNotEqual(first, o.member_fingerprint(p, c))
            with self.assertRaises(ValueError):
                o.member_fingerprint(p, a)

    @patch.object(o.c, "eligible_members", return_value=True)
    def test_duplicate_and_traversal_rejected(self, _):
        with tempfile.TemporaryDirectory() as d:
            p = pathlib.Path(d) / "a.zip"
            item = self.make_zip(p, [("a.png", b"one"), ("a.png", b"two")])
            with self.assertRaises(ValueError):
                o.member_fingerprint(p, item)
            item = self.make_zip(p, [("../a.png", b"one")])
            with self.assertRaises((ValueError, RuntimeError)):
                o.member_fingerprint(p, item)


if __name__ == "__main__":
    unittest.main()
