import hashlib
import pathlib
import tempfile
import unittest
import zipfile
from unittest.mock import patch

import cleanup_review as c
import execute_cleanup as e
import m2d_evidence_migrate as m

class BulkCleanupTests(unittest.TestCase):
    def test_generated_scope(self):
        self.assertTrue(c.is_visual_name('current-asset-review-123', '123'))
        self.assertTrue(c.is_visual_name('current-asset-review-123-2', '123'))
        self.assertFalse(c.is_visual_name('current-asset-review-124-2', '123'))
        self.assertFalse(c.is_visual_name('current-asset-review-receipt-123-2', '123'))
        def manifest(*paths):
            return {'members': [{'path': p} for p in paths]}
        self.assertTrue(c.generated_review_members(manifest(
            'variants/case.png', 'approved-stone/gate.json', 'intake.json')))
        for path in ('assets/a.png', 'variants/public/a.png', '../variants/a.png',
                     '/variants/a.png', 'variants/receipt.json', 'variants/logo.png',
                     'app/main.js', 'unknown.json', 'variants/a.exe', ''):
            self.assertFalse(c.generated_review_members(manifest('variants/a.png', path)), path)
        self.assertFalse(c.generated_review_members(manifest()))

    def test_reference_scope(self):
        i = {'id': '12345678', 'name': 'current-asset-review-98765432',
             'run_id': '98765432', 'head_sha': 'a' * 40}
        index = c.References([i])
        index.add('code', 'checkout ' + i['head_sha'], file='workflow.yml')
        self.assertFalse(index.generated_blockers(i))
        index.add('code', i['run_id'], file='workflow.yml',
                  context='gh run download ' + i['run_id'])
        self.assertIn('run_id', index.generated_blockers(i))
        exact = c.References([i])
        exact.add('code', i['name'], file='workflow.yml')
        self.assertIn('artifact_name', exact.generated_blockers(i))

    def test_batch_limits(self):
        items = {str(i): {'artifact': {'bytes': 500_000_000}} for i in range(8)}
        self.assertEqual(list(e.bounded_batch(list(items), items)), ['0', '1', '2', '3'])
        items = {str(i): {'artifact': {'bytes': 1}} for i in range(300)}
        self.assertEqual(len(list(e.bounded_batch(list(items), items))), e.BATCH)

    def test_original_recheck_compares_zip_and_members(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            original = root / 'source.zip'
            with zipfile.ZipFile(original, 'w') as z:
                z.writestr('variants/a.png', b'pixels')
            artifact = {'repo': e.r.REPO, 'id': '123', 'bytes': original.stat().st_size,
                        'sha256': m.sha(original)}
            manifest = {'members': [{'path': 'variants/a.png', 'size': 6,
                                      'sha256': m.sha_bytes(b'pixels')}]}
            item = {'artifact': artifact, 'source_proof': {'kind': 'source_zip_recheck'}}
            def copy(url, identity, dest):
                dest.write_bytes(original.read_bytes())
            with patch.object(m, 'read_manifest', return_value=manifest), \
                 patch.object(e.r, 'download', side_effect=copy):
                e.verify_original(root, item, unittest.mock.Mock())
                manifest['members'][0]['sha256'] = '0' * 64
                with self.assertRaises(RuntimeError):
                    e.verify_original(root, item, unittest.mock.Mock())

if __name__ == '__main__':
    unittest.main()
