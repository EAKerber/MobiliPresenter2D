import unittest, tempfile, pathlib, zipfile, hashlib, json, shutil
import m2d_evidence_migrate as m
P=pathlib.Path
class FakeDrive:
    def __init__(self,root):self.root=P(root);self.root.mkdir();self.calls=[];self.bad=False;self.usage=0;self.fail=None
    def identity(self):
        if self.bad:raise ValueError("wrong drive")
    def inventory(self):return {p.relative_to(self.root).as_posix():p.stat().st_size for p in self.root.rglob("*") if p.is_file()}
    def used(self):return self.usage+sum(self.inventory().values())
    def copy(self,local,rel):
        self.calls.append(("copy",rel))
        if self.fail==rel:raise RuntimeError("network")
        p=self.root/rel;p.parent.mkdir(parents=True,exist_ok=True)
        if p.exists():raise ValueError("overwrite")
        shutil.copyfile(local,p)
    def verify(self,rel,h):
        self.calls.append(("verify",rel));m.require(m.sha(self.root/rel)==h,"remote corrupt")
    def upload_batch(self,base,rels):
        for rel in rels:self.copy(base/rel,rel)
    def readback_batch(self,dest,rels):
        for rel in rels:
            self.calls.append(("verify",rel))
            p=dest/rel;p.parent.mkdir(parents=True,exist_ok=True);self.fetch(rel,p)
    def fetch(self,rel,dest):shutil.copyfile(self.root/rel,dest)

class T(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.p=P(self.tmp.name)
        self.store=self.p/"store";self.store.mkdir();self.remote=FakeDrive(self.p/"remote")
        self.cat={}
    def tearDown(self):self.tmp.cleanup()
    def z(self,aid,entries):
        p=self.p/(str(aid)+".zip")
        with zipfile.ZipFile(p,"w") as z:
            for k,v in entries:z.writestr(k,v)
        i={"repo":m.PRODUCT,"id":str(aid),"name":"test-"+str(aid),"family":"test","bytes":p.stat().st_size,
           "sha256":m.sha(p),"created_at":"2026-12-01T00:00:00Z","run_id":str(aid),"head_sha":"1"*40,"head_branch":"development"}
        return i,p
    def add(self,aid,entries):
        i,p=self.z(aid,entries);r=m.ingest(self.store,i,p,self.cat);return i,p,r
    def test_cross_archive_dedup(self):
        a,_,r=self.add(1,[("a",b"same"),("b",b"same")])
        b,_,s=self.add(2,[("c",b"same")])
        self.assertEqual((r["new_objects"],s["new_objects"]),(1,0))
        self.assertEqual(len(list((self.store/"archive"/"packs").glob("*"))),1)
        self.assertEqual(len(m.catalog(self.store)),1)
    def test_exact_restore(self):
        a,_,_=self.add(1,[("dir/a",b"a"),("x",b"x")])
        p=self.p/"restore.zip";m.restore(self.store,m.manifestfile(self.store,a),p)
        with zipfile.ZipFile(p) as z:self.assertEqual({x:z.read(x) for x in z.namelist()},{"dir/a":b"a","x":b"x"})
    def test_wrong_source_hash(self):
        a,p=self.z(1,[("a",b"a")]);a["sha256"]="0"*64
        with self.assertRaises(ValueError):m.ingest(self.store,a,p,self.cat)
        self.assertEqual(len(m.manifests(self.store)),0)
    def test_path_traversal(self):
        for i,name in enumerate(["../a","/a","C:/a","a\\b","a/../b"],1):
            a,p=self.z(i,[(name,b"x")])
            with self.assertRaises(ValueError):m.ingest(self.store,a,p,self.cat)
    def test_duplicate_name(self):
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            a,p=self.z(1,[("a",b"x"),("a",b"y")])
        with self.assertRaises(ValueError):m.ingest(self.store,a,p,self.cat)
    def test_cap(self):
        a,p=self.z(1,[("a",b"a")])
        with self.assertRaises(ValueError):m.ingest(self.store,a,p,self.cat,cap=1)
        self.assertEqual(m.usage(self.store),0)
    def test_resume_local(self):
        a,p,_=self.add(1,[("a",b"a")])
        self.assertEqual(m.ingest(self.store,a,p,self.cat)["status"],"already_archived")
    def test_local_corruption(self):
        a,p,_=self.add(1,[("a",b"a")]);pack=next((self.store/"archive"/"packs").glob("*"));pack.write_bytes(b"corrupt")
        with self.assertRaises(ValueError):m.validate_manifest(self.store,m.read_manifest(m.manifestfile(self.store,a)))
    def test_dryrun_no_writes(self):
        self.add(1,[("a",b"a")]);r=m.publish(self.store,self.remote)
        self.assertGreater(r["new_bytes"],0);self.assertEqual(self.remote.calls,[])
    def test_remote_wrong_identity(self):
        self.add(1,[("a",b"a")]);self.remote.bad=True
        with self.assertRaises(ValueError):m.publish(self.store,self.remote,True)
        self.assertEqual(self.remote.calls,[])
    def test_remote_quota(self):
        self.add(1,[("a",b"a")]);self.remote.usage=m.CAP
        with self.assertRaises(ValueError):m.publish(self.store,self.remote,True)
        self.assertEqual(self.remote.calls,[])
    def test_publish_and_resume(self):
        self.add(1,[("a",b"a")]);r=m.publish(self.store,self.remote,True)
        self.assertEqual(r["status"],"published_verified");self.assertTrue((self.store/"last-publish-receipt.json").exists())
        self.assertEqual([x[0] for x in self.remote.calls],["copy","verify","copy","verify"])
        self.remote.calls.clear();m.publish(self.store,self.remote,True)
        self.assertTrue(all(x[0]=="verify" for x in self.remote.calls))
    def test_publish_interruption(self):
        a,_,_=self.add(1,[("a",b"a")]);rel=m.manifestfile(self.store,a).relative_to(self.store/"archive").as_posix()
        self.remote.fail=rel
        with self.assertRaises(RuntimeError):m.publish(self.store,self.remote,True)
        self.assertFalse((self.store/"last-publish-receipt.json").exists())
        self.assertEqual(len(self.remote.inventory()),1)
        self.remote.fail=None;m.publish(self.store,self.remote,True)
        self.assertEqual(len(self.remote.inventory()),2)
    def test_remote_corruption_stops_manifest(self):
        a,_,_=self.add(1,[("a",b"a")]);p=next((self.store/"archive"/"packs").glob("*"));rel=p.relative_to(self.store/"archive").as_posix()
        self.remote.copy(p,rel);r=self.remote.root/rel;r.write_bytes(b"x"*r.stat().st_size)
        with self.assertRaises(ValueError):m.publish(self.store,self.remote,True)
        self.assertFalse((self.remote.root/m.manifestfile(self.store,a).relative_to(self.store/"archive")).exists())
    def test_remote_recovery(self):
        a,_,_=self.add(1,[("a",b"a")]);m.publish(self.store,self.remote,True)
        fresh=self.p/"fresh";fresh.mkdir()
        p=m.pull_artifact(fresh,self.remote,m.PRODUCT,a["id"])
        self.assertEqual(m.validate_manifest(fresh,m.read_manifest(p)),1)
        fresh2=self.p/"fresh2";fresh2.mkdir();m.hydrate(fresh2,self.remote)
        self.assertEqual(m.catalog(fresh),m.catalog(fresh2))
    def test_identity_drift(self):
        a,_,_=self.add(1,[("a",b"a")]);b={**a,"sha256":"a"*64}
        with self.assertRaises(ValueError):m.select([b],self.store,[],[],10,100000)
    def test_lock(self):
        with m.lock(self.store):
            with self.assertRaises(ValueError):
                with m.lock(self.store):pass
        self.assertFalse((self.store/"writer.lock").exists())
if __name__=="__main__":unittest.main()
