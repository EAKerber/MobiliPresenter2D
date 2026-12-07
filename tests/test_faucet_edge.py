import json,tempfile,unittest
from pathlib import Path
from PIL import Image,ImageChops
from tools.materialize_faucet_edge import ROOT,run

class FaucetEdgeTests(unittest.TestCase):
    def test_generated_interior_and_background_are_rejected(self):
        root=ROOT/'review-assets/faucet-edge-donor'
        cfg=json.loads((root/'config.json').read_text())
        expected=json.loads((root/'generated/gate.json').read_text())
        band=Image.open(ROOT/cfg['allowedBand']).convert('L')
        alpha=Image.open(ROOT/cfg['object']).getchannel('A').point(lambda p:255 if p else 0)
        allowed=ImageChops.multiply(band,alpha).crop(tuple(cfg['crop']))
        donor=Image.open(root/'donor-crop.png').convert('RGB')
        poison=Image.new('RGB',donor.size,(0,255,0));poison.paste(donor,(0,0),allowed)
        with tempfile.TemporaryDirectory() as d:
            d=Path(d);poison.save(d/'donor.png');actual=run(d/'donor.png',d/'out')
            for key in ('rgbChangedPixels','alphaChangedPixels','outsideEdgePixels','interiorChangedPixels','sceneChangedPixels','sceneOutsideEdgePixels'):
                self.assertEqual(actual[key],expected[key],key)

            # PNG encoder output may vary by platform. Compare the decoded
            # raster to the approved reference, not its container bytes.
            generated=Image.open(root/'generated/faucet.png').convert('RGBA')
            candidate=Image.open(d/'out/faucet.png').convert('RGBA')
            self.assertEqual(candidate.tobytes(),generated.tobytes())

            # The poisoned donor must affect only the authorized edge in the
            # source frame; compare every output pixel to that composition.
            x0,y0,_,_=cfg['crop']
            with Image.open(ROOT/cfg['object']) as object_file:
                object_image=object_file.convert('RGBA')
            full=Image.new('RGB',object_image.size)
            full.paste(poison,(x0,y0))
            with Image.open(ROOT/cfg['allowedBand']) as band_file:
                band_full=band_file.convert('L')
            object_alpha=object_image.getchannel('A')
            full_allowed=ImageChops.multiply(band_full,object_alpha.point(lambda p:255 if p else 0))
            replacement_alpha=ImageChops.multiply(full_allowed,object_alpha)
            source=Image.open(ROOT/cfg['source']).convert('RGB')
            expected_scene=Image.composite(full,source,replacement_alpha)
            scene=Image.open(d/'out/scene.png').convert('RGB')
            self.assertEqual(scene.tobytes(),expected_scene.tobytes())
