import unittest, tempfile, pathlib, shutil, json, zipfile
from unittest.mock import patch
import m2d_evidence_migrate as m
from test_m2d_evidence_migrate import FakeDrive
P=pathlib.Path
class V02(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.p=P(self.tmp.name);self.root=self.p/'store';self.root.mkdir();self.remote=FakeDrive(self.p/'remote')
    def tearDown(self):self.tmp.cleanup()
    def source(self,aid,data=b'a',comment=b''):
        p=self.p/(str(aid)+'.zip')
        with zipfile.ZipFile(p,'w') as z:z.writestr('x',data);z.comment=comment
        i={'repo':m.PRODUCT,'id':str(aid),'name':'test','family':'test','bytes':p.stat().st_size,'sha256':m.sha(p),'created_at':'2026-12-01T00:00:00Z','run_id':str(aid),'head_sha':'1'*40,'head_branch':'development'}
        return i,p
    def test_parallel_distinct_envelopes(self):
        a,p=self.source(1,comment=b'1');b,q=self.source(2,comment=b'2');c,r=self.source(3,b'b')
        self.assertNotEqual(a['sha256'],b['sha256'])
        paths={'1':p,'2':q,'3':r}
        with patch.object(m,'download',side_effect=lambda i,d:shutil.copyfile(paths[i['id']],d)):
            out=m.ingest_batch(self.root,[a,b,c],workers=3)
        self.assertEqual((out['manifests'],out['unique_objects']), (3,2))
        self.assertEqual(out['download_bytes'],sum(i['bytes'] for i in (a,b,c)))
    def test_alias_live_identity(self):
        a,p=self.source(1);b={**a,'id':'2','run_id':'2'};m.ingest(self.root,a,p,{})
        with patch.object(m,'live_identity') as live,patch.object(m,'download') as dl:
            out=m.ingest_batch(self.root,[b]);live.assert_called_once_with(b);dl.assert_not_called()
        self.assertEqual(out['download_bytes'],0);self.assertEqual(m.read_manifest(m.manifestfile(self.root,b))['artifact'],b)
    def test_alias_mismatch(self):
        a,p=self.source(1);m.ingest(self.root,a,p,{})
        with self.assertRaises(ValueError):m.alias_ingest(self.root,{**a,'id':'2','sha256':'0'*64},m.read_manifest(m.manifestfile(self.root,a)),set())
    def test_unavailable_continues(self):
        a,p=self.source(1);b,q=self.source(2,b'b')
        def dl(i,d):
            if i['id']=='1':raise m.ArtifactUnavailable('404')
            shutil.copyfile(q,d)
        with patch.object(m,'download',side_effect=dl),patch.object(m,'confirmed_missing',return_value=True):
            out=m.ingest_batch(self.root,[a,b],2)
        self.assertEqual(out['status'],'completed_with_unavailable');self.assertEqual(out['archived'],1);self.assertEqual(out['unavailable'][0]['id'],'1')
    def test_unconfirmed_404_stops(self):
        a,p=self.source(1)
        with patch.object(m,'download',side_effect=m.ArtifactUnavailable('404')),patch.object(m,'confirmed_missing',return_value=False):
            with self.assertRaises(RuntimeError):m.ingest_batch(self.root,[a])
        self.assertFalse(m.manifests(self.root))
    def test_confirm_missing_requires_listing(self):
        a,p=self.source(1)
        with patch.object(m,'live_identity',side_effect=m.ArtifactUnavailable('404')),patch.object(m,'run',side_effect=RuntimeError('auth')):
            with self.assertRaises(RuntimeError):m.confirmed_missing(a)
    def test_integrity_error_stops(self):
        a,p=self.source(1)
        with patch.object(m,'download',side_effect=ValueError('hash mismatch')):
            with self.assertRaises(ValueError):m.ingest_batch(self.root,[a])
    def test_cache_does_not_skip_different_size(self):
        a,p=self.source(1);m.ingest(self.root,a,p,{});manifest=m.read_manifest(m.manifestfile(self.root,a));cache=set();m.validate_manifest(self.root,manifest,cache)
        manifest['members'][0]['size']+=1
        with self.assertRaises(ValueError):m.validate_manifest(self.root,manifest,cache)
    def test_audit_real_zip_comparison(self):
        a,p=self.source(1);m.ingest(self.root,a,p,{});m.publish(self.root,self.remote,True)
        with patch.object(m,'live_identity'),patch.object(m,'run',side_effect=lambda args,output:shutil.copyfile(p,output)):
            out=m.independent_audit(self.root,self.remote,m.PRODUCT,['1'])
        self.assertEqual(out['status'],'independent_audit_verified')
    def test_audit_wrong_restored_bytes(self):
        a,p=self.source(1);m.ingest(self.root,a,p,{});m.publish(self.root,self.remote,True)
        def bad_restore(root,mp,dst):
            with zipfile.ZipFile(dst,'w') as z:z.writestr('x',b'wrong')
        with patch.object(m,'live_identity'),patch.object(m,'run',side_effect=lambda args,output:shutil.copyfile(p,output)),patch.object(m,'restore',side_effect=bad_restore):
            with self.assertRaises(ValueError):m.independent_audit(self.root,self.remote,m.PRODUCT,['1'])
        self.assertFalse((self.root/'last-independent-audit.json').exists())
if __name__=='__main__':unittest.main()
