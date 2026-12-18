import io
import unittest
import zipfile
from zip_index_survey import scan


class IndexTests(unittest.TestCase):
    def test_reads_only_image_metadata(self):
        stream = io.BytesIO()
        with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("a.png", b"same")
            z.writestr("b.png", b"same")
            z.writestr("summary.json", b"{}")
        stream.seek(0)
        rows = scan(stream)
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0], rows[1])


if __name__ == "__main__":
    unittest.main()
