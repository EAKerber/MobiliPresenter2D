import importlib.util
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("seam_builder", ROOT / "app/tools/build-front-seam-masks.py")
builder = importlib.util.module_from_spec(SPEC)
previous_bytecode_setting = sys.dont_write_bytecode
try:
    sys.dont_write_bytecode = True
    SPEC.loader.exec_module(builder)
finally:
    sys.dont_write_bytecode = previous_bytecode_setting


class SeamBuildTest(unittest.TestCase):
    def test_equal_pixels_preserve_original_png_bytes(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "mask.png"
            image = Image.new("RGBA", (32, 32), (10, 20, 30, 128))
            image.save(output, compress_level=0)
            original = output.read_bytes()
            self.assertFalse(builder.save_if_pixels_changed(image, output))
            self.assertEqual(output.read_bytes(), original)
            image.putpixel((0, 0), (1, 2, 3, 4))
            self.assertTrue(builder.save_if_pixels_changed(image, output))
            with Image.open(output) as saved:
                self.assertEqual(saved.getpixel((0, 0)), (1, 2, 3, 4))


if __name__ == "__main__":
    unittest.main()
