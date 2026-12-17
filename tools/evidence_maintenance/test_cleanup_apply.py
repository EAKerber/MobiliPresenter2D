import datetime as dt
import pathlib
import json
import subprocess
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import cleanup_apply as a


class CleanupApplyTests(unittest.TestCase):
    def setUp(self):
        self.i = {'repo': a.r.REPO, 'id': '12345678901', 'run_id': '98765432101',
                  'name': 'example-98765432101', 'family': 'example',
                  'head_sha': 'a' * 40, 'head_branch': 'old',
                  'created_at': '2026-01-01T00:00:00Z', 'bytes': 3,
                  'sha256': a.m.sha_bytes(b'zip')}
        self.entry = {'artifact': self.i, 'manifest_sha256': 'b' * 64,
                      'source_proof': {'kind': 'hosted_receipt'},
                      'run_state': 'requires_fresh_completed_automatic_run_check'}
        self.run = {'id': int(self.i['run_id']), 'repository': {'full_name': a.r.REPO},
                    'head_sha': self.i['head_sha'], 'head_branch': 'old',
                    'status': 'completed', 'conclusion': 'success', 'event': 'push',
                    'run_attempt': 1, 'updated_at': '2026-01-02T00:00:00Z'}

    def test_automatic_run_requires_matching_completed_automatic_source(self):
        self.assertTrue(a.automatic_run(self.run, self.i))
        for change in ({'status': 'in_progress'}, {'conclusion': None},
                       {'event': 'workflow_dispatch'}, {'head_sha': 'c' * 40},
                       {'repository': {'full_name': 'other/repo'}}, {'run_attempt': 0}):
            with self.subTest(change=change):
                self.assertFalse(a.automatic_run({**self.run, **change}, self.i))

    def test_plan_digest_and_candidate_count_are_pinned(self):
        plan = {'schema': a.c.SCHEMA, 'state': 'review_only', 'deletion_authorized': False,
                'inventory_complete': True, 'repo': a.r.REPO, 'candidate_count': 1,
                'candidate_bytes': 3, 'candidates': [self.entry]}
        raw = a.m.canonical(plan)
        drive = MagicMock()
        drive.cmd.return_value = raw
        with patch.object(a, 'COUNT', 1), patch.object(a, 'PLAN_SHA', a.m.sha_bytes(raw)):
            self.assertEqual(a.load_plan(drive), plan)
            drive.cmd.return_value = raw + b' '
            with self.assertRaises(RuntimeError):
                a.load_plan(drive)

    def test_plan_diagnostics_do_not_expose_artifact_identity(self):
        entry = {**self.entry, 'artifact': {**self.i, 'sha256': 'invalid'}}
        plan = {'schema': a.c.SCHEMA, 'state': 'review_only', 'deletion_authorized': False,
                'inventory_complete': True, 'repo': a.r.REPO, 'candidate_count': 1,
                'candidate_bytes': 3, 'candidates': [entry]}
        raw = a.m.canonical(plan)
        with self.assertRaises(a.preflight.PlanError) as caught:
            a.preflight.validate_plan(raw, a.m.sha_bytes(raw), 1, a.r.REPO, a.c.SCHEMA)
        self.assertEqual(caught.exception.code, 'candidate_digest')
        self.assertNotIn(self.i['id'], str(caught.exception))

    def test_drive_discovery_classifies_without_leaking(self):
        self.assertEqual(a.drive_check.classify(b'invalid_grant secret'), ('drive_auth', False))
        self.assertEqual(a.drive_check.classify(b'rateLimitExceeded secret'), ('drive_rate', True))
        self.assertEqual(a.drive_check.classify(b'403 Forbidden secret'), ('drive_permission_or_quota', False))
        with tempfile.TemporaryDirectory() as t:
            config = pathlib.Path(t) / 'config'
            config.write_text('[m2d-evidence]\ntype=drive\n', encoding='utf-8')
            failed = subprocess.CompletedProcess([], 1, b'', b'error 503 secret')
            ok = subprocess.CompletedProcess([], 0,
                    json.dumps([{'Name': a.r.FOLDER_NAME, 'ID': 'folder-id', 'IsDir': True}]).encode(), b'')
            with patch.object(a.drive_check.subprocess, 'run', side_effect=[failed, ok]), \
                 patch.object(a.drive_check.time, 'sleep') as sleep:
                self.assertEqual(a.drive_check.discover(config), 'folder-id')
                sleep.assert_called_once()

    def test_api_rejects_other_endpoints(self):
        api = a.ApplyAPI('test', 9999999999)
        for method, suffix in [('DELETE', '/actions/runs/123'),
                               ('DELETE', '/actions/artifacts/1/../2'),
                               ('POST', '/actions/artifacts/1'),
                               ('GET', '/git/ref/heads/other')]:
            with self.assertRaises(RuntimeError):
                api.request_scoped(method, suffix)

    def test_bulk_requires_confirmed_pilot(self):
        result = {'status': 'deleted_confirmed', 'plan_sha256': a.PLAN_SHA,
                  'artifact_id': self.i['id'], 'original_sha256': self.i['sha256']}
        raw = a.m.canonical(result)
        pilot = {'schema': 'm2d-cleanup-pilot/1', 'plan_sha256': a.PLAN_SHA,
                 'artifact_id': self.i['id'], 'result_sha256': a.m.sha_bytes(raw)}
        drive = MagicMock()
        drive.cmd.side_effect = [a.m.canonical(pilot), raw]
        a.confirm_pilot(drive, {'candidates': [self.entry]})
        drive.cmd.side_effect = [a.m.canonical(pilot), raw + b' ']
        with self.assertRaises(RuntimeError):
            a.confirm_pilot(drive, {'candidates': [self.entry]})

    def test_binary_reference_is_held(self):
        with tempfile.TemporaryDirectory() as t:
            root = pathlib.Path(t)
            work = root / a.r.REPO.split('/')[1]
            work.mkdir()
            def git(*args):
                return subprocess.check_output(['git', '-C', str(work), *args],
                                               stderr=subprocess.DEVNULL).decode().strip()
            git('init', '-q')
            (work / 'asset.bin').write_bytes(b'\0' + self.i['id'].encode() + b'\0')
            git('add', 'asset.bin')
            git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'test')
            sha = git('rev-parse', 'HEAD')
            index = a.c.References([self.i])
            a.scan_binary(root, {a.r.REPO: {'branches': {'main': sha}}}, index)
            self.assertEqual(index.classify(self.i), 'operational_or_unclear_reference')

    def test_no_delete_if_backup_or_guard_fails(self):
        api, drive = MagicMock(), MagicMock()
        api.run_info.return_value = self.run
        cutoff = dt.datetime.now(dt.timezone.utc)
        for fail in ('backup', 'guard'):
            with self.subTest(fail=fail), patch.object(a.c, 'hold_reason', return_value=None), \
                 patch.object(a, 'current_identity', return_value=True), \
                 patch.object(a.r, 'private_call', side_effect=lambda f, *x: f(*x)), \
                 patch.object(a, 'publish_record'), \
                 patch.object(a, 'backup_original', side_effect=RuntimeError() if fail == 'backup' else None,
                              return_value='original.zip'):
                def guard():
                    if fail == 'guard':
                        raise RuntimeError('changed')
                with self.assertRaises(RuntimeError):
                    a.apply_one(api, drive, self.entry, {}, {}, None, cutoff, guard)
                api.delete_artifact.assert_not_called()

    def test_fresh_run_change_blocks_delete(self):
        api, drive = MagicMock(), MagicMock()
        api.run_info.side_effect = [self.run, {**self.run, 'run_attempt': 2}]
        with patch.dict('os.environ', {'GITHUB_SHA': 'd' * 40}), \
             patch.object(a.c, 'hold_reason', return_value=None), \
             patch.object(a, 'current_identity', return_value=True), \
             patch.object(a.r, 'private_call', side_effect=lambda f, *x: f(*x)), \
             patch.object(a, 'backup_original', return_value='original.zip'), \
             patch.object(a, 'publish_record'):
            api.main_sha.return_value = 'd' * 40
            result = a.apply_one(api, drive, self.entry, {}, {}, None,
                                 dt.datetime.now(dt.timezone.utc), lambda: None)
            self.assertEqual(result, 'held_run_state')
            api.delete_artifact.assert_not_called()

    def test_intent_and_backup_precede_delete_and_result(self):
        events = []
        api, drive = MagicMock(), MagicMock()
        api.run_info.return_value = self.run
        api.main_sha.return_value = 'd' * 40
        api.delete_artifact.side_effect = lambda _: events.append('delete')
        def backup(*_):
            events.append('backup')
            return 'original.zip'
        def publish(_drive, path, _data, _folder):
            events.append('intent' if path.endswith('intent.json') else 'result')
        with patch.dict('os.environ', {'GITHUB_SHA': 'd' * 40, 'GITHUB_RUN_ID': '123'}), \
             patch.object(a.c, 'hold_reason', return_value=None), \
             patch.object(a, 'current_identity', return_value=True), \
             patch.object(a.r, 'private_call', side_effect=lambda f, *x: f(*x)), \
             patch.object(a, 'backup_original', side_effect=backup), \
             patch.object(a, 'publish_record', side_effect=publish):
            result = a.apply_one(api, drive, self.entry, {}, {}, None,
                                 dt.datetime.now(dt.timezone.utc), lambda: events.append('guard'))
        self.assertEqual(result, 'deleted_confirmed')
        self.assertEqual(events, ['backup', 'intent', 'guard', 'delete', 'result'])

    def test_backup_requires_exact_readback(self):
        class Drive:
            def __init__(self):
                self.data = b''
            def used(self):
                return 0
            def cmd(self, op, *args, output=None):
                if op == 'copyto':
                    self.data = pathlib.Path(args[0]).read_bytes()
                elif op == 'cat':
                    output.write_bytes(b'bad')
        api = MagicMock()
        def download(_url, _i, path):
            path.write_bytes(b'zip')
        with tempfile.TemporaryDirectory() as t, patch.object(a.r, 'download', side_effect=download):
            with self.assertRaises(RuntimeError):
                a.backup_original(api, Drive(), self.i, pathlib.Path(t))


if __name__ == '__main__':
    unittest.main()
