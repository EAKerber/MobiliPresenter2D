#!/usr/bin/env python3
"""Read-only classification of live evidence using archived member names.
No GitHub or Drive deletion is implemented. Classification is not approval.
"""
import collections
import json
import os
import pathlib
import sys
import tempfile
import time
import unittest

import cleanup_review as c
import m2d_evidence_migrate as m
import runner as r

FAMILIES = (
    'current-asset-review', 'variant-fidelity', 'mobile-browser',
    'flow-layout-browser', 'summary-pricing', 'stone-browser',
    'public-cutover', 'keyboard-browser', 'admin-hierarchy-browser',
    'public-pages', 'tst-001-workflow-inventory', 'branch-hygiene',
)
VISUAL = {'.png', '.jpg', '.jpeg', '.webp'}
REPORT = {'.json', '.txt', '.md', '.html', '.csv', '.log'}

def family(name):
    name = name.lower()
    if c.is_explicit_receipt(name):
        return 'explicit-receipt'
    return next((f for f in FAMILIES if name == f or name.startswith(f + '-')), 'other')

def classify(manifest):
    members = manifest.get('members')
    if not isinstance(members, list) or not members:
        return 'unknown', ()
    protected = set()
    kinds = set()
    for member in members:
        path = member.get('path', '')
        p = pathlib.PurePosixPath(path)
        if not path or '\\' in path or p.is_absolute() or '..' in p.parts:
            return 'unknown', ()
        protected.update(set(x.lower() for x in p.parts) & c.PROTECTED_PATH_PARTS)
        if c.is_explicit_receipt(path):
            protected.add('receipt')
        if p.suffix.lower() in VISUAL:
            kinds.add('visual')
        elif p.suffix.lower() in REPORT:
            kinds.add('report')
        else:
            kinds.add('other')
    if protected:
        return 'protected_path', tuple(sorted(protected))
    if kinds == {'visual'}:
        return 'visual_only', ()
    if kinds <= {'visual', 'report'}:
        return 'visual_and_report' if 'visual' in kinds else 'report_only', ()
    return 'other_members', ()

STAGE = 'initialization'

def collect(root, drive):
    global STAGE
    STAGE = 'inventory'
    api = r.ReadOnlyAPI(os.environ['GH_TOKEN'], time.time() + r.WORK_SECONDS)
    try:
        total, rows, complete, diagnostic = r.audit_inventory(api)
        r.require(complete, 'inventory incomplete')
    finally:
        api.close()
    STAGE = 'drive_identity'
    drive.identity()
    STAGE = 'drive_inventory'
    remote = drive.inventory()
    selected = []
    for row in rows:
        if row.get('expired'):
            continue
        i = r.identity(row)
        rel = m.manifestfile(root, i).relative_to(root / 'archive').as_posix()
        selected.append((i, rel))
    paths = sorted({rel for _, rel in selected if rel in remote})
    base = root / 'archive'
    base.mkdir(parents=True, exist_ok=True)
    STAGE = 'manifest_readback'
    for batch in m.publish_batches([(base / p, p, '', remote[p]) for p in paths]):
        drive.readback_batch(base, [entry[1] for entry in batch])
    STAGE = 'manifest_classification'
    groups = {}
    for i, rel in selected:
        if rel not in remote:
            kind, protected = 'no_manifest', ()
        else:
            manifest = m.read_manifest(base / rel)
            r.require(r.same_source(i, manifest['artifact']), 'source mismatch')
            kind, protected = classify(manifest)
        key = family(i['name'])
        group = groups.setdefault(key, {'count': 0, 'bytes': 0, 'classes': {}, 'protected_parts': {}})
        group['count'] += 1
        group['bytes'] += i['bytes']
        cell = group['classes'].setdefault(kind, {'count': 0, 'bytes': 0})
        cell['count'] += 1
        cell['bytes'] += i['bytes']
        for part in protected:
            group['protected_parts'][part] = group['protected_parts'].get(part, 0) + 1
    return {'live_count': len(selected), 'families': groups, 'deletion_authorized': False,
            'limits': 'Manifest names only. Pack integrity, provenance, references and current consumers require separate verification.'}

class Tests(unittest.TestCase):
    def test_classes(self):
        def manifest(*paths):
            return {'members': [{'path': p} for p in paths]}
        self.assertEqual(classify(manifest('variants/a.png', 'intake.json'))[0], 'visual_and_report')
        self.assertEqual(classify(manifest('variants/a.png'))[0], 'visual_only')
        self.assertEqual(classify(manifest('app/assets/a.png'))[0], 'protected_path')
        self.assertEqual(classify(manifest('../a.png'))[0], 'unknown')
        self.assertEqual(classify(manifest('a.exe'))[0], 'other_members')
        self.assertEqual(classify(manifest('receipt.json'))[0], 'protected_path')
        self.assertEqual(family('current-asset-review-123-1'), 'current-asset-review')
        self.assertEqual(family('current-asset-review-receipt-123-1'), 'explicit-receipt')

def main():
    if '--self-test' in sys.argv:
        unittest.main(argv=[sys.argv[0]])
        return
    r.require(os.environ.get('GITHUB_REPOSITORY') == r.REPO and
              os.environ.get('GITHUB_REF') == 'refs/heads/main', 'wrong execution context')
    try:
        with tempfile.TemporaryDirectory() as tmp:
            m.FOLDER = r.private_call(r.discover_folder, pathlib.Path(os.environ['RCLONE_CONFIG']))
            drive = m.Drive(r.REMOTE)
            result = r.private_call(collect, pathlib.Path(tmp), drive)
        r.emit('manifest_classification', **result)
    except Exception as exc:
        r.emit('manifest_classification_failed', stage_failed=STAGE, error_type=type(exc).__name__)
        sys.exit(1)

if __name__ == '__main__':
    main()
