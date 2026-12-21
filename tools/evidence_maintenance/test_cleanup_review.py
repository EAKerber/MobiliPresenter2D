import datetime as dt
import json
import pathlib
import tempfile
import unittest
import zipfile
from unittest.mock import Mock, patch
import cleanup_review as c
import m2d_evidence_migrate as m

class CleanupReviewTests(unittest.TestCase):
    def setUp(self):
        self.i={'repo':c.r.REPO,'id':'12345678901','name':'keyboard-browser-98765432101',
                'run_id':'98765432101','head_sha':'a'*40,'head_branch':'old',
                'created_at':'2026-01-01T00:00:00Z','bytes':1,'sha256':'b'*64}
        self.index=c.References([self.i])
        self.state={c.r.REPO:{'branches':{'main':'c'*40},'open_prs':[]}}
        self.cutoff=dt.datetime(2026,12,8,tzinfo=dt.timezone.utc)
    def test_family_summary_uses_fixed_labels_and_conserves_totals(self):
        entries = [
            {'artifact': {**self.i, 'bytes': 100}},
            {'artifact': {**self.i, 'name': 'unknown-private-label', 'bytes': 12}},
        ]
        held = [{'artifact': {**self.i, 'name': 'current-asset-review-receipt-123', 'bytes': 2},
                 'reason': 'recent'}]
        out = c.family_summary({'candidates': entries, 'held': held})
        self.assertEqual(out, {
            'keyboard-browser': {'candidate': {'count': 1, 'bytes': 100}},
            'other': {'candidate': {'count': 1, 'bytes': 12}},
            'explicit-receipt': {'recent': {'count': 1, 'bytes': 2}},
        })
        self.assertEqual(sum(row['bytes'] for group in out.values() for row in group.values()), 114)

    def test_explicit_receipts_are_held(self):
        for label in ('receipt', 'receipts', 'recibo', 'RECIBOS'):
            name = f'visual-{label}-{self.i["run_id"]}'
            self.assertEqual(c.hold_reason({**self.i, 'name': name}, {}, self.state, {}, self.index, self.cutoff),
                             'explicit_receipt')
        self.assertFalse(c.is_explicit_receipt('visual-receipted-123'))

    def test_visual_scope_and_mixed_members(self):
        self.assertTrue(c.is_visual_name('keyboard-browser-chromium-123', '123'))
        for name in ('site-assets-123', 'branch-hygiene-123', 'keyboard-browser-1234'):
            self.assertFalse(c.is_visual_name(name, '123'))
        def manifest(*paths):
            return {'members': [{'path': p} for p in paths]}
        self.assertTrue(c.visual_members(manifest('screenshots/test.png', 'test-2.webp')))
        for path in ('public/logo.png', 'assets/photo.jpg', 'src/test.png', '../test.png',
                     'screenshots/report.json', 'receipt.png', 'favicon.png', 'a\\\\b.png'):
            self.assertFalse(c.visual_members(manifest('screenshots/test.png', path)), path)
        self.assertFalse(c.visual_members(manifest()))

    def test_site_directories_are_never_visual_evidence(self):
        for folder in ('app', 'app/assets', 'review-assets/approved', 'design-system/pins',
                       'netlify/functions', 'reference', '.github/workflows', 'ops',
                       'tools', 'scripts', 'architecture', 'public', 'src', 'static',
                       'dist', 'build', 'branding', 'config', 'data', 'ASSETS'):
            self.assertFalse(c.visual_members({'members': [{'path': 'screenshots/ok.png'},
                                {'path': folder + '/capture.png'}]}), folder)

    def test_focus_members_require_generated_paths(self):
        variant = {**self.i, 'name': 'variant-fidelity-' + self.i['run_id']}
        flow = {**self.i, 'name': 'flow-layout-browser-' + self.i['run_id']}
        def manifest(*paths):
            return {'members': [{'path': p} for p in paths]}
        self.assertTrue(c.focus_members(variant, manifest('manifest.json', 'rendered/case.png', 'rendered/summary.json')))
        self.assertTrue(c.focus_members(flow, manifest('flow-layout-review/modules.png', 'buyer-v5-review/result.json')))
        for path in ('public/site.png', 'reference/base.png', 'receipt.json', '../escape.png', 'unknown.json'):
            self.assertFalse(c.focus_members(flow, manifest(path)), path)
        self.assertFalse(c.is_focus_name('variant-fidelity-receipt-' + self.i['run_id'], self.i['run_id']))

    def test_flow_fixture_proof_is_exact_and_family_scoped(self):
        flow = {**self.i, 'name': 'flow-layout-browser-' + self.i['run_id']}
        variant = {**self.i, 'name': 'variant-fidelity-' + self.i['run_id']}
        fixtures = [{'path': path, 'sha256': proof[0], 'size': proof[1]}
                    for path, proof in c.FLOW_FIXTURE_PROOF.items()]
        def manifest(entries):
            return {'members': entries}
        visual = {'path': 'flow-layout-review/modules.png'}
        self.assertTrue(c.focus_members(flow, manifest([visual, *fixtures])))
        self.assertTrue(c.eligible_members(flow, manifest([visual, *fixtures])))
        self.assertFalse(c.focus_members(variant, manifest(fixtures)))
        self.assertFalse(c.focus_members(flow, manifest([visual, *fixtures[:-1]])))
        self.assertFalse(c.focus_members(flow, manifest([visual, *fixtures, fixtures[0]])))
        for field, value in [('sha256', '0' * 64), ('size', 0), ('path', 'data/admin-authored-v5.json')]:
            changed = [{**fixtures[0], field: value}, *fixtures[1:]]
            self.assertFalse(c.focus_members(flow, manifest([visual, *changed])))
        for protected in ('receipt.json', 'public/site.png', 'admin-authored-v5-commercial-defaults.json'):
            self.assertFalse(c.focus_members(flow, manifest([visual, *fixtures, {'path': protected}])))

    def test_browser_scope_exact_output_paths(self):
        for family, paths in c.BROWSER_OUTPUT_PATHS.items():
            artifact = {**self.i, 'name': family + '-' + self.i['run_id']}
            members = [{'path': path} for path in paths]
            self.assertTrue(c.is_visual_name(artifact['name'], artifact['run_id']))
            self.assertTrue(c.browser_members(artifact, {'members': members}))
            self.assertTrue(c.eligible_members(artifact, {'members': members}))
            for path in ('receipt.json', 'reference/one.png', 'public/site.png', 'unknown.json', '../escape.png'):
                self.assertFalse(c.browser_members(artifact, {'members': members + [{'path': path}]}))
            self.assertFalse(c.browser_members(artifact, {'members': members + members[:1]}))
        self.assertFalse(c.browser_family('summary-pricing-1234', '123'))
        self.assertFalse(c.browser_family('summary-pricing-receipt-123', '123'))

    def test_browser_inventory_does_not_expand_earlier_scopes(self):
        names = ('current-asset-review-123', 'variant-fidelity-123', 'flow-layout-browser-123',
                 'mobile-browser-123', 'summary-pricing-123', 'stone-browser-123',
                 'summary-pricing-receipt-123', 'stone-browser-1234')
        rows = [{'id': str(i), 'name': name, 'run_id': '123'} for i, name in enumerate(names, 1)]
        api = Mock()
        api.page.return_value = {'artifacts': rows}
        with patch.object(c.r, 'identity', side_effect=lambda row: row):
            self.assertEqual([x['name'] for x in c.scoped_inventory(api)], list(names[:1]))
            self.assertEqual([x['name'] for x in c.scoped_inventory(api, focus=True)], list(names[1:3]))
            self.assertEqual([x['name'] for x in c.scoped_inventory(api, browser_scope=True)], list(names[3:6]))

    def test_consolidated_inventory_and_exact_additional_members(self):
        families = list(c.ADDITIONAL_OUTPUT_PATHS)
        names = ['current-asset-review-123', 'variant-fidelity-123', 'flow-layout-browser-123',
                 'mobile-browser-123', *[f + '-123' for f in families],
                 'keyboard-browser-receipt-123', 'main-app-snapshot-123', 'viewer-base-price-browser']
        api = Mock()
        api.page.return_value = {'artifacts': [{'id': str(i), 'name': n, 'run_id': '123'} for i, n in enumerate(names, 1)]}
        with patch.object(c.r, 'identity', side_effect=lambda row: row):
            self.assertEqual([x['name'] for x in c.scoped_inventory(api, consolidated=True)], names[:-3])
        for f, paths in c.ADDITIONAL_OUTPUT_PATHS.items():
            i = {**self.i, 'name': f + '-' + self.i['run_id']}
            members = [{'path': p} for p in paths]
            self.assertTrue(c.eligible_members(i, {'members': members}))
            for bad in ('receipt.json', 'assets/site.png', 'unknown.png', 'src/index.js', '../escape.png'):
                self.assertFalse(c.eligible_members(i, {'members': members + [{'path': bad}]}))
            self.assertFalse(c.eligible_members(i, {'members': members + members[:1]}))

    def test_partition_three_is_deterministic_disjoint_and_bounded(self):
        items = [{'artifact': {**self.i, 'id': str(n), 'bytes': b}} for n, b in enumerate([6, 6, 6, 4, 4, 4, 2, 1], 1)]
        with patch.object(c, 'PART_BYTES', 10), patch.object(c, 'PART_ITEMS', 2):
            chosen, overflow, parts = c.partition_three(items)
            self.assertEqual(len(chosen), 6)
            self.assertEqual(len(overflow), 2)
            self.assertEqual([p['bytes'] for p in parts], [10, 10, 10])
            self.assertEqual(len(set(a for p in parts for a in p['ids'])), 6)
            self.assertEqual(c.partition_three(list(reversed(items)))[2], parts)

    def test_no_age_hold_with_current_policy(self):
        now = dt.datetime.now(dt.timezone.utc)
        cutoff = now - dt.timedelta(days=c.HISTORY_DAYS)
        recent = {**self.i, 'created_at': (now - dt.timedelta(minutes=1)).isoformat()}
        self.assertEqual(c.HISTORY_DAYS, 0)
        self.assertIsNone(c.hold_reason(recent, {}, self.state, {}, self.index, cutoff))
        self.state[c.r.REPO]['branches']['main'] = recent['head_sha']
        self.assertEqual(c.hold_reason(recent, {}, self.state, {}, self.index, cutoff),
                         'current_head_or_open_pr')

    def test_unreferenced_review_candidate(self):
        self.assertIsNone(c.hold_reason(self.i,{},self.state,{},self.index,self.cutoff))
    def test_recent_current_open_stalled_held(self):
        for changed,reason in [
            ({'created_at':'2026-12-14T00:00:00Z'},'recent'),
            ({'head_sha':'c'*40},'current_head_or_open_pr'),
            ({'name':'unexpected'},'nonconventional_name')]:
            self.assertEqual(c.hold_reason({**self.i,**changed},{},self.state,{},self.index,self.cutoff),reason)
        self.assertEqual(c.hold_reason(self.i,{},self.state,{'98765432101':{'head_sha':'d'*40}},self.index,self.cutoff),'stalled_incident_overlap')
        self.state[c.r.REPO]['open_prs']=[[1,'old','d'*40,'date']]
        self.assertEqual(c.hold_reason(self.i,{},self.state,{},self.index,self.cutoff),'current_head_or_open_pr')
    def test_direct_operational_reference(self):
        self.index.add('x','download-artifact '+self.i['id'],file='workflow.yml')
        self.assertEqual(self.index.classify(self.i),'operational_or_unclear_reference')
    def test_historical_reference_and_neutral_commit(self):
        self.index.add('x','validated '+self.i['id'],file='history/report.md')
        self.index.add('y','commit '+self.i['head_sha'],file='report.md')
        self.assertIsNone(self.index.classify(self.i))
        self.index.add('z','proof '+self.i['head_sha'],file='code.py')
        self.assertEqual(self.index.classify(self.i),'operational_or_unclear_reference')
    def test_closed_operational_still_held(self):
        self.index.add('closed','requires '+self.i['name'],closed=True)
        self.assertEqual(self.index.classify(self.i),'operational_or_unclear_reference')
    def test_scoped_visual_narrative_references_are_not_consumers(self):
        for family in ('variant-fidelity', 'flow-layout-browser', 'mobile-browser', 'summary-pricing', 'stone-browser'):
            i = {**self.i, 'name': family + '-' + self.i['run_id']}
            index = c.References([i])
            index.add('pr', 'Head ' + i['head_sha'] + ' and run ' + i['run_id'] + ' passed.')
            self.assertEqual(index.classify(i), 'operational_or_unclear_reference')
            self.assertEqual(index.scoped_visual_blockers(i), set())
            self.assertIsNone(c.hold_reason(i, {}, self.state, {}, index, self.cutoff))
            # The active-head guard must continue to run before the reference rule.
            self.state[c.r.REPO]['branches']['main'] = i['head_sha']
            self.assertEqual(c.hold_reason(i, {}, self.state, {}, index, self.cutoff), 'current_head_or_open_pr')
            self.state[c.r.REPO]['branches']['main'] = 'c' * 40

    def test_scoped_visual_keeps_direct_code_and_dependency_references(self):
        i = {**self.i, 'name': 'flow-layout-browser-' + self.i['run_id']}
        cases = [
            ('direct', 'artifact ' + i['id'], None, None),
            ('name', i['name'], None, None),
            ('code', 'HEAD = ' + i['head_sha'], 'script.py', None),
            ('command', 'Run ' + i['run_id'], 'notes.md', 'gh run download ' + i['run_id']),
            ('dependency', 'Run ' + i['run_id'], None, 'must retain evidence from run ' + i['run_id']),
            ('legacy', 'x' + i['run_id'] + 'x', None, None),
        ]
        for source, line, file, context in cases:
            with self.subTest(source=source):
                index = c.References([i])
                index.add(source, line, file=file, context=context)
                self.assertTrue(index.scoped_visual_blockers(i))
                self.assertEqual(c.hold_reason(i, {}, self.state, {}, index, self.cutoff), 'operational_or_unclear_reference')

    def test_other_visual_families_keep_original_classifier(self):
        i = {**self.i, 'name': 'keyboard-browser-chromium-' + self.i['run_id']}
        index = c.References([i])
        index.add('pr', 'Head ' + i['head_sha'] + ' and run ' + i['run_id'] + ' passed.')
        self.assertEqual(c.hold_reason(i, {}, self.state, {}, index, self.cutoff), 'operational_or_unclear_reference')
    def test_original_members_and_mismatch(self):
        with tempfile.TemporaryDirectory() as t:
            p=pathlib.Path(t)/'original.zip'
            with zipfile.ZipFile(p,'w') as z:z.writestr('file.txt',b'hello')
            i={**self.i,'bytes':p.stat().st_size,'sha256':m.sha(p)}
            manifest={'members':[{'path':'file.txt','sha256':m.sha_bytes(b'hello'),'size':5}]}
            c.check_original(p,i,manifest)
            with self.assertRaises(Exception):c.check_original(p,i,{'members':[{'path':'other.txt','sha256':m.sha_bytes(b'hello'),'size':5}]})
    def test_api_refuses_unknown_scope(self):
        for repo,path in [('other/repo','branches?per_page=100'),(c.r.REPO,'actions/artifacts/1'),(c.r.REPO,'../branches?per_page=100')]:
            with self.assertRaises(RuntimeError):c.gh(repo,path)
    def test_workflow_no_mutations(self):
        p=pathlib.Path(__file__).resolve().parents[2]/'.github/workflows/evidence-cleanup-review.yml'
        s=p.read_text()
        self.assertNotIn('actions: write',s)
        self.assertNotIn('pull_request_target',s)
        self.assertIn('environment: evidence-migration',s)
        self.assertIn('evidence-maintenance-single-writer',s)

    def test_receipt_discovery_includes_new_attempts(self):
        rows=[{'Path':f'{rid}-1/batch-{b}.json','Size':10} for rid,count in c.RECEIPTS.items() for b in range(1,count+1)]
        rows.append({'Path':'99999999999-2/batch-3.json','Size':20})
        drive=Mock()
        drive.cmd.return_value=json.dumps(rows)
        paths=c.receipt_paths(drive)
        self.assertIn(('maintenance-v1/runs/99999999999-2/batch-3.json',99999999999,2,3),paths)
        self.assertEqual(len(paths),len(rows))
        for bad in (rows[:-2],rows+[rows[-1]],rows+[{'Path':'../other.json','Size':1}]):
            drive.cmd.return_value=json.dumps(bad)
            with self.assertRaises(RuntimeError):
                c.receipt_paths(drive)

    def test_incomplete_preflight_never_reads_drive(self):
        env={'GITHUB_REPOSITORY':c.r.REPO,'GITHUB_REF':'refs/heads/main',
             'GITHUB_RUN_ID':'123','GITHUB_RUN_ATTEMPT':'1','GH_TOKEN':'test'}
        with tempfile.TemporaryDirectory() as t, patch.dict('os.environ',env,clear=True), \
             patch('sys.argv',['cleanup_review.py','--store',t]), \
             patch.object(c.r,'ReadOnlyAPI') as api, \
             patch.object(c.r,'audit_inventory',return_value=(2,[{'id':1}],False,
                          {'status':'inventory_discrepancy'})), \
             patch.object(c.r,'discover_folder') as folder, \
             patch.object(c.r,'hydrate') as hydrate, patch.object(c.r,'emit'):
            self.assertEqual(c.main(),1)
            folder.assert_not_called()
            hydrate.assert_not_called()
            api.return_value.close.assert_called_once()

