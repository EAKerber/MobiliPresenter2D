import pathlib
import tempfile
import unittest
import zipfile
from unittest import mock

import compare_zip_members as c


class ZipComparisonTests(unittest.TestCase):
    def make(self, root, name, members, compression=zipfile.ZIP_DEFLATED):
        path = root / name
        with zipfile.ZipFile(path, "w", compression=compression) as z:
            for key, value in members:
                z.writestr(key, value)
        return path

    def test_equivalent_content_different_envelopes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            a = self.make(root, "a.zip", [("x", b"abc"), ("y", b"def")])
            b = self.make(root, "b.zip", [("y", b"def"), ("x", b"abc")], zipfile.ZIP_STORED)
            result = c.compare([a, b])
            self.assertEqual(result["equivalentMemberSets"], [[0, 1]])
            self.assertEqual(result["redundantUncompressedBytes"], 6)
            self.assertEqual(len(list(root.iterdir())), 2)

    def test_identical_content_at_different_paths(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            a = self.make(root, "a.zip", [("x", b"abc")])
            b = self.make(root, "b.zip", [("z", b"abc")])
            result = c.compare([a, b])
            self.assertEqual(len(result["duplicateMembers"]), 1)
            self.assertEqual(result["equivalentMemberSets"], [])

    def test_crc_candidates_require_sha(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            a = self.make(root, "a.zip", [("x", b"abc")])
            b = self.make(root, "b.zip", [("x", b"abc")])
            with mock.patch.object(c, "digest", side_effect=["first", "second"]):
                result = c.compare([a, b])
            self.assertEqual(result["duplicateMembers"], [])
            self.assertEqual(result["equivalentMemberSets"], [])

    def test_unsafe_members_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = self.make(pathlib.Path(tmp), "bad.zip", [("../outside", b"abc")])
            with self.assertRaises(ValueError):
                c.compare([path])

    def test_corrupt_archive_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "bad.zip"
            path.write_bytes(b"not a zip")
            with self.assertRaises(zipfile.BadZipFile):
                c.compare([path])


if __name__ == "__main__":
    unittest.main()
