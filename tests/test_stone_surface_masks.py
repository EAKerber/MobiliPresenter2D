import copy
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
from PIL import Image, ImageChops
from tools.build_stone_surface_masks import build, ROOT, sha

sys.path.insert(0, str(ROOT/'tools'))
from build_approved_stone import material_mask

class StoneSurfaceMasksTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.config=json.loads((ROOT/'review-assets/stone-masks/config.json').read_text())
        cls.temp=tempfile.TemporaryDirectory()
        cls.output=Path(cls.temp.name)
        cls.report=build(cls.config,ROOT,cls.output)

    @classmethod
    def tearDownClass(cls): cls.temp.cleanup()

    def test_protected_object_landmarks_not_tinted(self):
        # Independent landmarks on visible objects, not read from exclusion config.
        points={'stone-02':[(570,535),(675,533),(550,558)],'stone-03':[(1000,535),(955,564),(810,533)]}
        for record in self.report['records']:
            mask=Image.open(self.output/record['file'])
            for point in points[record['asset'][:8]]:
                self.assertEqual(mask.getpixel(point),0,(record['file'],point))
        self.assertGreater(Image.open(self.output/'stone-03-exposed-top.png').getpixel((1120,565)),0)
        self.assertGreater(Image.open(self.output/'stone-03-exposed-backsplash.png').getpixel((1120,535)),0)

    def test_reproducible_disjoint_masks_within_owner_alpha(self):
        expected=json.loads((ROOT/'review-assets/stone-masks/generated/report.json').read_text())
        expected_by_file={row['file']:row['sha256'] for row in expected['records']}
        for asset in self.config['assets']:
            alpha=Image.open(ROOT/asset['path']).convert('RGBA').getchannel('A')
            occupied=Image.new('L',alpha.size)
            for record in (r for r in self.report['records'] if r['asset']==asset['id']):
                reference_path=ROOT/'review-assets/stone-masks/generated'/record['file']
                self.assertEqual(sha(reference_path),expected_by_file[record['file']])
                with Image.open(self.output/record['file']) as mask, Image.open(reference_path) as reference:
                    self.assertEqual(mask.mode,reference.mode)
                    self.assertEqual(mask.size,reference.size)
                    self.assertEqual(mask.tobytes(),reference.tobytes())
                    self.assertIsNone(ImageChops.subtract(mask,alpha).getbbox())
                    self.assertIsNone(ImageChops.multiply(mask,occupied).getbbox())
                    occupied=ImageChops.lighter(occupied,mask.point(lambda v:255 if v else 0))

    def test_build_report_pins_canonical_config_and_keeps_historical_pin_separate(self):
        canonical_config_sha=hashlib.sha256(json.dumps(self.config,sort_keys=True).encode()).hexdigest()
        historical=json.loads((ROOT/'review-assets/stone-masks/generated/report.json').read_text())
        self.assertEqual(self.report['configSha256'],canonical_config_sha)
        self.assertEqual(historical['configSha256'],'40d3c2a237c51455ad39a2410c3d66690b1281854a4fc2f4e89e5218709a6c36')
        self.assertNotEqual(historical['configSha256'],canonical_config_sha)
        self.assertEqual(historical['semanticApproval'],'PENDING')
        self.assertFalse(historical['runtimeInstalled'])

    def test_approved_materializer_bridges_require_both_hosts(self):
        both={'module-02','module-03'}
        for asset_id,host,other in [
            ('stone-02-bridge','module-02','module-03'),
            ('stone-03-bridge','module-03','module-02'),
        ]:
            asset=next(item for item in self.config['assets'] if item['id']==asset_id)
            bridge_config=copy.deepcopy(self.config)
            bridge_config['assets']=[asset]
            full=material_mask(bridge_config,both)
            host_only=material_mask(bridge_config,{host})
            other_only=material_mask(bridge_config,{other})
            none=material_mask(bridge_config,set())
            self.assertEqual(asset.get('requiresVisibleIds'),['module-02','module-03'])
            self.assertIsNotNone(full.getbbox(),f'{asset_id} must contribute material pixels when both modules are visible')
            self.assertIsNone(host_only.getbbox(),f'{asset_id} must not survive with only its former owner visible')
            self.assertIsNone(other_only.getbbox(),f'{asset_id} must not survive with only the neighboring module visible')
            self.assertIsNone(none.getbbox(),f'{asset_id} must not survive with neither module visible')

    def test_changed_source_requires_recalibration(self):
        changed=copy.deepcopy(self.config)
        changed['assets'][0]['sha256']='0'*64
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(ValueError,'source hash drift'):
                build(changed,ROOT,Path(directory))
