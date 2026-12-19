import datetime as dt
import pathlib
import tempfile
import unittest
import zipfile
from unittest.mock import patch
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
