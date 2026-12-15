import contextlib, io, json, pathlib, shutil, subprocess, tempfile, unittest, zipfile
from unittest.mock import patch
import m2d_evidence_migrate as m
from test_m2d_evidence_migrate import FakeDrive
P=pathlib.Path

class BatchDrive(FakeDrive):
    def __init__(self,root):
        super().__init__(root);self.batches=[];self.tamper=None
    def upload_batch(self,base,rels):
        self.batches.append(('upload',tuple(rels)))
        super().upload_batch(base,rels)
    def readback_batch(self,dest,rels):
        assert not list(dest.iterdir()), 'readback must start empty'
        self.batches.append(('readback',tuple(rels)))
        super().readback_batch(dest,rels)
        if self.tamper:self.tamper(dest,rels)

class V03(unittest.TestCase):
    def setUp(self):
        self.folder=patch.object(m,"FOLDER","test-folder-id");self.folder.start();self.addCleanup(self.folder.stop)
        self.tmp=tempfile.TemporaryDirectory();self.p=P(self.tmp.name)
        self.root=self.p/'store';self.root.mkdir();self.drive=BatchDrive(self.p/'remote');self.cat={}
        self.log=io.StringIO();self.redirect=contextlib.redirect_stderr(self.log);self.redirect.__enter__()
    def tearDown(self):
        self.redirect.__exit__(None,None,None);self.tmp.cleanup()
    def add(self,id,data=b'content'):
        p=self.p/'source.zip'
        with zipfile.ZipFile(p,'w') as z:z.writestr('member',data)
        i={'repo':m.PRODUCT,'id':str(id),'name':f'test-{id}','family':'test','bytes':p.stat().st_size,'sha256':m.sha(p),'created_at':'2026-12-01T00:00:00Z','run_id':str(id),'head_sha':'1'*40,'head_branch':'development'}
        m.ingest(self.root,i,p,self.cat);return i
    def pub(self):return m.publish(self.root,self.drive,True)
    def receipt(self):return self.root/'last-publish-receipt.json'
    def test_pack_first_and_batch_resume(self):
        for i in range(1,7):self.add(i,str(i%2).encode())
        result=self.pub();self.assertEqual(result['files'],8)
        self.assertEqual([(a,len(b)) for a,b in self.drive.batches],[('upload',2),('readback',2),('upload',6),('readback',6)])
        self.drive.batches.clear();result=self.pub();self.assertEqual(result['new_files'],0)
        self.assertEqual([(a,len(b)) for a,b in self.drive.batches],[('readback',2),('readback',6)])
        r=json.loads(self.receipt().read_text());self.assertEqual(len(r['artifacts']),6);self.assertEqual(len(r['files_sha256']),8)
        for rel,h in r['files_sha256'].items():self.assertEqual(m.sha(self.drive.root/rel),h)
    def test_large_file_batches(self):
        x=[(None,str(i),'',n) for i,n in enumerate([70_000_000,70_000_000,200_000_000,1])]
        self.assertEqual([len(b) for b in m.publish_batches(x)],[1,1,1,1])
        self.assertEqual([len(b) for b in m.publish_batches([(None,str(i),'',1) for i in range(1943)])],[512,512,512,407])
    def test_existing_same_size_corruption(self):
        self.add(1);self.pub();old=self.receipt().read_bytes()
        p=next((self.drive.root/'packs').glob('*.zip'));p.write_bytes(b'x'*p.stat().st_size)
        with self.assertRaisesRegex(ValueError,'SHA-256 mismatch'):self.pub()
        self.assertEqual(self.receipt().read_bytes(),old)
    def test_missing_readback(self):
        self.add(1);self.drive.tamper=lambda dest,rels:(dest/rels[0]).unlink()
        with self.assertRaisesRegex(ValueError,'file set differs'):self.pub()
        self.assertFalse(self.receipt().exists());self.assertFalse((self.drive.root/'manifests').exists())
    def test_unexpected_readback(self):
        self.add(1);self.drive.tamper=lambda dest,rels:(dest/'extra').write_bytes(b'x')
        with self.assertRaisesRegex(ValueError,'file set differs'):self.pub()
        self.assertFalse(self.receipt().exists())
    def test_cancel_preserves_previous_receipt(self):
        self.add(1);self.pub();old=self.receipt().read_bytes();self.add(2,b'new')
        def stop(*a):raise KeyboardInterrupt()
        self.drive.tamper=stop
        with self.assertRaises(KeyboardInterrupt):self.pub()
        self.assertEqual(self.receipt().read_bytes(),old);self.assertFalse(list(self.root.glob('readback-*')))
        self.drive.tamper=None;self.pub();self.assertEqual(len(json.loads(self.receipt().read_text())['artifacts']),2)
    def test_orphan_not_uploaded(self):
        self.add(1);p=m.packfile(self.root,'0'*64);p.write_bytes(b'orphan');self.pub()
        self.assertNotIn('packs/'+p.name,self.drive.inventory())
    def test_local_manifest_path_mismatch(self):
        i=self.add(1);p=m.manifestfile(self.root,i);p.rename(p.with_name('2.json'))
        with self.assertRaisesRegex(ValueError,'path mismatch'):self.pub()
        self.assertFalse(self.drive.batches)
    def test_quota_rechecked(self):
        self.add(1)
        with patch.object(self.drive,'used',side_effect=[0,m.CAP]):
            with self.assertRaisesRegex(ValueError,'budget changed'):self.pub()
        self.assertFalse(self.drive.batches)
    def test_final_inventory_drift(self):
        self.add(1);original=self.drive.inventory
        def drop():return {}
        with patch.object(self.drive,'inventory',side_effect=lambda:original()):
            def tamper(dest,rels):
                if rels[0].endswith('.json'):(self.drive.root/rels[0]).unlink()
            self.drive.tamper=tamper
            with self.assertRaisesRegex(ValueError,'Remote path missing'):self.pub()
        self.assertFalse(self.receipt().exists())
    def test_local_change_after_readback(self):
        self.add(1)
        def tamper(dest,rels):
            if rels[0].endswith('.json'):
                p=self.root/'archive'/rels[0];p.write_bytes(b'x'*p.stat().st_size)
        self.drive.tamper=tamper
        with self.assertRaisesRegex(ValueError,'Local archive changed'):self.pub()
        self.assertFalse(self.receipt().exists())
    def test_dry_run_no_batch_calls(self):
        self.add(1);r=m.publish(self.root,self.drive);self.assertEqual(r['status'],'plan');self.assertFalse(self.drive.batches)
    def test_progress(self):
        self.add(1);self.pub();self.assertIn('"verified": 2, "total": 2',self.log.getvalue())
    def test_pinned_cli_and_raw_allowlist(self):
        d=m.Drive('m2d-evidence:');rel='packs/'+'a'*64+'.zip'
        def call(args):
            self.assertEqual(args[:4],['rclone','copy','m2d-evidence:archive-v1',str(self.root)])
            self.assertEqual(P(args[args.index('--files-from-raw')+1]).read_bytes(),(rel+'\n').encode())
            self.assertIn('--immutable',args);self.assertIn('--checksum',args);self.assertIn(m.FOLDER,args)
            self.assertEqual(args[args.index('--transfers')+1],'8');self.assertNotIn('sync',args)
            return subprocess.CompletedProcess(args,0)
        with patch.object(m.subprocess,'run',side_effect=call):d.readback_batch(self.root,[rel])
    def test_invalid_transfer_paths_rejected(self):
        d=m.Drive('m2d-evidence:')
        with patch.object(m.subprocess,'run') as proc:
            for bad in ['../x','packs/a.zip','manifests/MobiliPresenter2D/1.json\nextra','/absolute']:
                with self.assertRaises(ValueError):d.readback_batch(self.root,[bad])
            proc.assert_not_called()
    def test_cli_failure(self):
        d=m.Drive('m2d-evidence:')
        with patch.object(m.subprocess,'run',return_value=subprocess.CompletedProcess([],1)):
            with self.assertRaisesRegex(ValueError,'batch copy failed'):d.readback_batch(self.root,['packs/'+'a'*64+'.zip'])
    def test_no_space(self):
        self.add(1)
        with patch.object(m.shutil,'disk_usage',return_value=shutil._ntuple_diskusage(1,1,0)):
            with self.assertRaisesRegex(ValueError,'Insufficient space'):self.pub()
        self.assertFalse(self.receipt().exists())

if __name__=='__main__':unittest.main()
