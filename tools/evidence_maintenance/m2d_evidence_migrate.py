#!/usr/bin/env python3
"""Read-only GitHub Actions source; immutable deduplicated evidence archive.
No GitHub deletion, no remote deletion, no automatic retention or CI changes.
Python 3.9+; gh for fetching, rclone for publishing/reading Drive.
"""
import argparse, csv, datetime as dt, hashlib, json, os, pathlib, re, shutil
import stat, subprocess, sys, tempfile, time, zipfile
from collections import defaultdict
from contextlib import contextmanager
from concurrent.futures import ThreadPoolExecutor
P=pathlib.Path
PRODUCT="EAKerber/MobiliPresenter2D"
DESIGN="EAKerber/MobiliPresenter2D_DesignSystem"
REPOS={PRODUCT,DESIGN}
FOLDER=os.environ.get("M2D_EVIDENCE_FOLDER_ID", "")  # Resolved at runtime by the hosted runner.
PILOT="tst018-historical-replay-47761433273.zip"
PILOT_SHA="62bd2f69377dea56bb31664a6808d3eb2bc5cc65a7ed0a7c39a16cd9ce79cba5"
SCHEMA="m2d-evidence-manifest/1"
CAP=10_000_000_000
MAX_ZIP=500_000_000
MAX_EXPANDED=1_000_000_000
MAX_ENTRIES=10000
MAX_MEMBER=128_000_000
PUBLISH_BATCH_FILES=512
PUBLISH_BATCH_BYTES=128_000_000
VERSION="0.3"
HEX=re.compile(r"[0-9a-f]{64}")
ID=re.compile(r"[1-9][0-9]{0,19}")

def require(cond,msg):
    if not cond: raise ValueError(msg)

def sha(p):
    h=hashlib.sha256()
    with P(p).open("rb") as f:
        for b in iter(lambda:f.read(1024*1024),b""):h.update(b)
    return h.hexdigest()

def sha_bytes(b):return hashlib.sha256(b).hexdigest()
def canonical(x):return (json.dumps(x,sort_keys=True,ensure_ascii=False,indent=2)+"\n").encode()
def digest(s):
    d=str(s).lower().removeprefix("sha256:")
    require(HEX.fullmatch(d),"Missing or invalid SHA-256")
    return d

def now():return dt.datetime.now(dt.timezone.utc).isoformat()
def atomic(p,data):
    p=P(p);p.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=p.parent,delete=False) as f:
        t=P(f.name);f.write(data);f.flush();os.fsync(f.fileno())
    try:os.replace(t,p)
    finally:
        if t.exists():t.unlink()

def immutable(p,data):
    p=P(p)
    if p.exists():
        require(p.read_bytes()==data,f"Immutable collision: {p}")
    else:atomic(p,data)

@contextmanager
def lock(root):
    root=P(root);root.mkdir(parents=True,exist_ok=True)
    p=root/"writer.lock"
    try:fd=os.open(p,os.O_CREAT|os.O_EXCL|os.O_WRONLY)
    except FileExistsError:raise ValueError(f"Writer lock exists: {p}; do not remove until no writer is active")
    with os.fdopen(fd,"w") as f:f.write(str(os.getpid())+"\n")
    try:yield
    finally:p.unlink()

def row_identity(row):
    repo=row["repo"];aid=str(row.get("artifact_id",row.get("id","")))
    require(repo in REPOS and ID.fullmatch(aid),"Unapproved repo or artifact ID")
    n=int(row["bytes"]);require(0<n<=MAX_ZIP,f"Invalid/oversize artifact: {aid}")
    return {"repo":repo,"id":aid,"name":row["name"],"family":row.get("family",""),
            "bytes":n,"sha256":digest(row["digest"]),"created_at":row["created_at"],
            "run_id":str(row["run_id"]),"head_sha":row["head_sha"],"head_branch":row["head_branch"]}

def inv(path):
    with P(path).open(encoding="utf-8-sig",newline="") as f:
        rows=list(csv.DictReader(f))
    result={};bad=[]
    for r in rows:
        try:
            i=row_identity(r);k=(i["repo"],i["id"])
            require(k not in result,"Duplicate inventory identity")
            result[k]=i
        except (ValueError,KeyError,TypeError) as e:bad.append({"id":r.get("artifact_id"),"reason":str(e)})
    # Ambiguous input must fail closed, not silently choose a duplicate.
    require(not any("Duplicate" in x["reason"] for x in bad),"Duplicate inventory identity")
    return list(result.values()),bad

def safe_name(n):
    require(n and "\x00" not in n and "\\" not in n and not n.startswith("/") and
            not re.match(r"^[A-Za-z]:",n) and all(s not in ("",".","..") for s in n.split("/")),
            f"Unsafe ZIP member: {n!r}")
    return n

def packfile(root,h):
    require(HEX.fullmatch(h),"Invalid pack hash")
    return P(root)/"archive"/"packs"/(h+".zip")
def manifestfile(root,i):
    require(i["repo"] in REPOS and ID.fullmatch(i["id"]),"Invalid artifact identity")
    return P(root)/"archive"/"manifests"/i["repo"].split("/")[1]/(i["id"]+".json")

def manifests(root):
    return sorted((P(root)/"archive"/"manifests").glob("*/*.json"))

def read_manifest(p):
    m=json.loads(P(p).read_text(encoding="utf-8"))
    require(m["schema"]==SCHEMA,"Invalid manifest schema")
    i=m["artifact"];require(i["repo"] in REPOS and ID.fullmatch(i["id"]),"Invalid source identity")
    require(HEX.fullmatch(i["sha256"]),"Invalid original SHA")
    seen=set()
    for e in m["members"]:
        safe_name(e["path"]);require(e["path"] not in seen,"Duplicate member")
        seen.add(e["path"]);require(HEX.fullmatch(e["sha256"]) and HEX.fullmatch(e["pack"]),"Invalid member digest")
        require(0<=e["size"]<=MAX_MEMBER,"Invalid member size")
    return m

def catalog(root):
    c={}
    for p in manifests(root):
        for e in read_manifest(p)["members"]:
            h=e["sha256"]
            if h in c:require(c[h]["size"]==e["size"],"Inconsistent catalog")
            else:c[h]={"pack":e["pack"],"size":e["size"]}
    return c

def archive_files(root):
    base=P(root)/"archive"
    return sorted([*base.glob("packs/*.zip"),*base.glob("manifests/*/*.json")])
def usage(root):return sum(p.stat().st_size for p in archive_files(root))

def get_member(z,e):
    with z.open(e) as f:
        b=f.read(MAX_MEMBER+1)
    require(len(b)==e.file_size and len(b)<=MAX_MEMBER,"Expanded member length mismatch")
    return b

def check_pack(root,h,cache=None):
    p=packfile(root,h)
    if cache is None or h not in cache:
        require(p.exists() and sha(p)==h,f"Missing/corrupt pack: {h}")
        if cache is not None:cache.add(h)
    return p

def validate_manifest(root,m,cache=None):
    if cache is None:cache=set()
    grouped=defaultdict(list)
    for e in m["members"]:grouped[e["pack"]].append(e)
    for h,entries in grouped.items():
        with zipfile.ZipFile(check_pack(root,h,cache)) as z:
            for e in entries:
                key=(h,e["sha256"],e["size"])
                if key in cache:continue
                require(z.getinfo(e["sha256"]).file_size==e["size"],"Pack member length mismatch")
                b=z.read(e["sha256"])
                require(len(b)==e["size"] and sha_bytes(b)==e["sha256"],f"Corrupt member: {e['path']}")
                cache.add(key)
    return len(m["members"])

def ingest(root,i,source,cat,cap=CAP,cache=None):
    root=P(root); source=P(source); mp=manifestfile(root,i)
    if mp.exists():
        m=read_manifest(mp);require(m["artifact"]==i,"Existing manifest source identity changed")
        validate_manifest(root,m,cache);return {"status":"already_archived","id":i["id"],"new_bytes":0}
    require(source.stat().st_size==i["bytes"] and sha(source)==i["sha256"],"Original ZIP size/SHA mismatch")
    root.mkdir(parents=True,exist_ok=True)
    entries=[];new={};seen=set()
    with tempfile.TemporaryDirectory(dir=root) as t:
        pp=P(t)/"pack.zip"
        with zipfile.ZipFile(source) as zin,zipfile.ZipFile(pp,"w",zipfile.ZIP_DEFLATED,compresslevel=6) as zout:
            infos=zin.infolist()
            require(len(infos)<=MAX_ENTRIES and sum(x.file_size for x in infos)<=MAX_EXPANDED,"ZIP expansion budget exceeded")
            for x in infos:
                if x.is_dir():continue
                safe_name(x.filename);require(x.filename not in seen,"Duplicate ZIP path")
                seen.add(x.filename)
                mode=(x.external_attr>>16)&0xffff
                require(not stat.S_ISLNK(mode) and not x.flag_bits&1,"Symlink/encrypted member rejected")
                require(x.file_size<=MAX_MEMBER,"Member exceeds safety limit")
                b=get_member(zin,x);h=sha_bytes(b)
                e={"path":x.filename,"sha256":h,"size":len(b)}
                if h in cat:
                    require(cat[h]["size"]==len(b),"Hash collision")
                    e["pack"]=cat[h]["pack"]
                elif h not in new:
                    zi=zipfile.ZipInfo(h,(1980,1,1,0,0,0));zi.compress_type=zipfile.ZIP_DEFLATED
                    zout.writestr(zi,b);new[h]=len(b)
                entries.append(e)
        require(entries,"Empty ZIP")
        pack_hash=sha(pp) if new else None
        for e in entries:
            if "pack" not in e:e["pack"]=pack_hash
        m={"schema":SCHEMA,"artifact":i,"members":entries,
           "restore_scope":"Exact member names and bytes; not original ZIP envelope, order of directories, timestamps or metadata."}
        data=canonical(m); extra=len(data)
        if new:
            dest=packfile(root,pack_hash)
            if dest.exists():require(sha(dest)==pack_hash,"Corrupt existing pack")
            else:extra+=pp.stat().st_size
        require(usage(root)+extra<=cap,"Local archive budget would be exceeded")
        if new and not dest.exists():
            dest.parent.mkdir(parents=True,exist_ok=True);os.replace(pp,dest)
        validate_manifest(root,m,cache)
        immutable(mp,data)
        for h,n in new.items():cat[h]={"pack":pack_hash,"size":n}
        return {"status":"archived","id":i["id"],"source_bytes":i["bytes"],"new_bytes":extra,"members":len(entries),"new_objects":len(new)}

def restore(root,mp,dst):
    m=read_manifest(mp);dst=P(dst)
    require(not dst.exists(),"Destination exists")
    validate_manifest(root,m)
    dst.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dst.parent) as t:
        tmp=P(t)/"restore.zip"
        with zipfile.ZipFile(tmp,"w",zipfile.ZIP_DEFLATED) as out:
            for e in m["members"]:
                with zipfile.ZipFile(packfile(root,e["pack"])) as z:
                    b=z.read(e["sha256"])
                    require(sha_bytes(b)==e["sha256"] and len(b)==e["size"],"Restore hash mismatch")
                    out.writestr(e["path"],b)
        with zipfile.ZipFile(tmp) as z:
            require(z.namelist()==[e["path"] for e in m["members"]],"Restore names mismatch")
            for e in m["members"]:require(sha_bytes(z.read(e["path"]))==e["sha256"],"Restore verification failed")
        os.replace(tmp,dst)
    return {"status":"restored","members":len(m["members"]),"zip_sha256":sha(dst),"original_zip_sha256":m["artifact"]["sha256"]}

class ArtifactUnavailable(RuntimeError):pass

def run(args,output=None,retries=3):
    for n in range(retries):
        if output:
            with P(output).open("wb") as f:p=subprocess.run(args,stdout=f,stderr=subprocess.PIPE)
        else:p=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        if p.returncode==0:return p.stdout
        if args[0:2]==["gh","api"] and "HTTP 404" in p.stderr.decode(errors="replace"):
            raise ArtifactUnavailable("GitHub returned HTTP 404")
        if n<retries-1:time.sleep(2**n)
    # Do not log tokens or remote configuration.
    raise RuntimeError(f"{args[0]} {args[1]} failed ({p.returncode}): {p.stderr.decode(errors='replace')[-800:]}")

def live_identity(i):
    # Fetch live identity before downloading. No mutations to GitHub.
    r=json.loads(run(["gh","api",f"repos/{i['repo']}/actions/artifacts/{i['id']}"]))
    w=r.get("workflow_run") or {}
    require(not r.get("expired") and str(r["id"])==i["id"] and r["name"]==i["name"] and
            r["size_in_bytes"]==i["bytes"] and digest(r["digest"])==i["sha256"] and
            str(w.get("id"))==i["run_id"] and w.get("head_sha")==i["head_sha"] and
            w.get("head_branch")==i["head_branch"] and r["created_at"]==i["created_at"],
            "Live GitHub identity changed")
    return r

def download(i,path):
    live_identity(i)
    run(["gh","api",f"repos/{i['repo']}/actions/artifacts/{i['id']}/zip"],output=path)
    require(P(path).stat().st_size==i["bytes"] and sha(path)==i["sha256"],"Downloaded original hash mismatch")


def confirmed_missing(i):
    try:live_identity(i)
    except ArtifactUnavailable:
        run(["gh","api",f"repos/{i['repo']}/actions/artifacts?per_page=1"])
        return True
    return False

def aliases(root):
    result={}
    for p in manifests(root):
        m=read_manifest(p);i=m["artifact"]
        result.setdefault((i["sha256"],i["bytes"]),m)
    return result

def alias_ingest(root,i,m,cache,cap=CAP):
    a=m["artifact"]
    require((a["sha256"],a["bytes"])==(i["sha256"],i["bytes"]),"Alias digest/size mismatch")
    validate_manifest(root,m,cache)
    out={**m,"artifact":i};data=canonical(out)
    require(usage(root)+len(data)<=cap,"Local archive budget would be exceeded")
    immutable(manifestfile(root,i),data)
    return {"status":"archived","id":i["id"],"source_bytes":i["bytes"],"download_bytes":0,
            "new_bytes":len(data),"members":len(m["members"]),"new_objects":0,"method":"live_digest_alias"}

def ingest_batch(root,chosen,workers=4,zip_dir=None):
    cat=catalog(root);cache=set();known=aliases(root);missing=[];downloaded=0;count=0
    # Bounded batches: at most workers ZIPs on disk, one serial archive writer.
    for start in range(0,len(chosen),workers):
        batch=chosen[start:start+workers]
        with tempfile.TemporaryDirectory(dir=root) as t, ThreadPoolExecutor(max_workers=workers) as ex:
            def fetch(i):
                key=(i["sha256"],i["bytes"])
                try:
                    if zip_dir:
                        names=[zip_dir/("evidence-"+i["id"]+".zip"),zip_dir/(i["name"]+".zip")]
                        path=next((x for x in names if x.is_file()),None)
                        require(path is not None,f"Local source missing: {i['id']}")
                        return i,path,None
                    if key in known:
                        live_identity(i)
                        return i,None,known[key]
                    path=P(t)/(i["id"]+"-"+i["repo"].split("/")[1]+".zip")
                    download(i,path);return i,path,None
                except ArtifactUnavailable:
                    if not confirmed_missing(i):raise RuntimeError(f"ZIP unavailable but metadata exists: {i['id']}")
                    return i,None,None
            # No shared-state mutation until all concurrent fetches finish.
            results=list(ex.map(fetch,batch))
            for i,path,alias in results:
                if alias is not None:r=alias_ingest(root,i,alias,cache)
                elif path is not None:
                    r=ingest(root,i,path,cat,cache=cache);r["download_bytes"]=i["bytes"] if not zip_dir else 0
                else:
                    missing.append({"repo":i["repo"],"id":i["id"],"status":"unavailable_404"})
                    print(json.dumps(missing[-1]),flush=True);continue
                downloaded+=r["download_bytes"];count+=1
                known[(i["sha256"],i["bytes"])]=read_manifest(manifestfile(root,i))
                print(json.dumps(r),flush=True)
    result={"status":"completed_with_unavailable" if missing else "completed","archived":count,
            "download_bytes":downloaded,"unavailable":missing,"archive_bytes":usage(root),
            "manifests":len(manifests(root)),"unique_objects":len(cat)}
    atomic(root/"last-ingest-receipt.json",canonical(result));return result

def independent_audit(root,drive,repo,ids):
    results=[]
    for aid in ids:
        local=read_manifest(manifestfile(root,{"repo":repo,"id":aid}));i=local["artifact"]
        with tempfile.TemporaryDirectory() as t:
            base=P(t);source=base/"github.zip";restored=base/"drive.zip";fresh=base/"fresh";fresh.mkdir()
            # Independently fetch original by exact ID, never use archive catalog as source.
            live_identity(i)
            run(["gh","api",f"repos/{repo}/actions/artifacts/{aid}/zip"],output=source)
            require(source.stat().st_size==i["bytes"] and sha(source)==i["sha256"],"Independent source hash mismatch")
            remote_mp=pull_artifact(fresh,drive,repo,aid)
            require(read_manifest(remote_mp)["artifact"]==i,"Remote provenance mismatch")
            restore(fresh,remote_mp,restored)
            def fingerprints(path):
                with zipfile.ZipFile(path) as z:
                    entries=[x for x in z.infolist() if not x.is_dir()]
                    require(len(entries)<=MAX_ENTRIES and sum(x.file_size for x in entries)<=MAX_EXPANDED,"Audit expansion budget")
                    result={}
                    for e in entries:
                        require(e.filename not in result and e.file_size<=MAX_MEMBER,"Audit member invalid")
                        h=hashlib.sha256();n=0
                        with z.open(e) as f:
                            for b in iter(lambda:f.read(1024*1024),b""):h.update(b);n+=len(b)
                        result[e.filename]=(n,h.hexdigest())
                    return result
            a,b=fingerprints(source),fingerprints(restored)
            require(a==b,"Independent GitHub/Drive member mismatch")
            r={"id":aid,"members":len(a),"source_sha256":sha(source),"restored_sha256":sha(restored),"status":"exact_members_verified"}
            results.append(r);print(json.dumps(r),flush=True)
    result={"status":"independent_audit_verified","verified_at":now(),"artifacts":results,"scope":"member names and bytes, not original ZIP envelope"}
    atomic(root/"last-independent-audit.json",canonical(result));return result

def progress(stage,**fields):
    print(json.dumps({"stage":stage,**fields}),file=sys.stderr,flush=True)

def publish_batches(files):
    batch=[];size=0
    for x in files:
        if batch and (len(batch)>=PUBLISH_BATCH_FILES or size+x[3]>PUBLISH_BATCH_BYTES):
            yield batch;batch=[];size=0
        batch.append(x);size+=x[3]
    if batch:yield batch

def valid_archive_rel(rel):
    return bool(re.fullmatch(r"packs/[0-9a-f]{64}\.zip|manifests/(MobiliPresenter2D|MobiliPresenter2D_DesignSystem)/[1-9][0-9]{0,19}\.json",rel))

class Drive:
    """Remote is explicitly pinned to verified pilot folder; no delete/move/sync."""
    def __init__(self,remote):
        require(re.fullmatch(r"[A-Za-z0-9_-]+:",remote),"Specify rclone remote name only, e.g. m2d-evidence:")
        require(re.fullmatch(r"[A-Za-z0-9_-]+",FOLDER),"Dedicated Drive folder ID not configured")
        self.remote=remote
        self.base=remote+"archive-v1"
    def cmd(self,*args,output=None):
        return run(["rclone",*args,"--drive-root-folder-id",FOLDER,"--retries","3","--low-level-retries","5"],output=output,retries=1)
    def identity(self):
        require(sha_bytes(self.cmd("cat",self.remote+PILOT))==PILOT_SHA,
                "Drive identity sentinel mismatch; authenticate dedicated account")
    def used(self):
        q=json.loads(self.cmd("about",self.remote,"--json"))
        # Account-wide usage, including trash and other Google services where returned.
        require(isinstance(q.get("total"),int) and isinstance(q.get("used"),int)
                and q["total"]>=CAP and q["used"]>=0,"Drive quota unavailable/invalid")
        return max(q["used"],q["total"]-q["free"]) if isinstance(q.get("free"),int) else q["used"]
    def inventory(self):
        # List from existing pilot folder, so the archive-v1 directory need not exist yet.
        rows=json.loads(self.cmd("lsjson",self.remote,"--recursive","--files-only"))
        prefix="archive-v1/";res={}
        for r in rows:
            s=r["Path"]
            if not s.startswith(prefix):continue
            rel=s[len(prefix):];require(rel not in res,"Duplicate Drive file path")
            res[rel]=int(r["Size"])
        return res
    def copy(self,local,rel):
        self.cmd("copyto",str(local),self.base+"/"+rel,"--immutable","--checksum")
    def batch_copy(self,source,dest,rels):
        # Raw allowlist avoids filter metacharacters, shell expansion and accidental extra uploads.
        require(rels and len(set(rels))==len(rels) and all(valid_archive_rel(r) for r in rels),"Invalid transfer allowlist")
        with tempfile.TemporaryDirectory() as t:
            allow=P(t)/"files.txt";allow.write_bytes(("\n".join(rels)+"\n").encode("ascii"))
            args=["rclone","copy",str(source),str(dest),"--files-from-raw",str(allow),
                  "--immutable","--checksum","--transfers","8","--checkers","8",
                  "--drive-root-folder-id",FOLDER,"--retries","3","--low-level-retries","5",
                  "--contimeout","30s","--timeout","2m","--stats","5s","--stats-one-line","--log-level","NOTICE"]
            # Inherit stdout/stderr for live progress. No shell, sync, move, delete or overwrite.
            result=subprocess.run(args)
            require(result.returncode==0,f"rclone batch copy failed ({result.returncode}); retry after checking the error")
    def upload_batch(self,base,rels):
        self.batch_copy(base,self.base,rels)
    def readback_batch(self,dest,rels):
        self.batch_copy(self.base,dest,rels)
    def verify(self,rel,wanted):
        with tempfile.TemporaryDirectory() as t:
            p=P(t)/"readback"
            self.cmd("cat",self.base+"/"+rel,output=p)
            require(sha(p)==wanted,f"Remote SHA-256 mismatch: {rel}")
    def fetch(self,rel,dest):
        self.cmd("cat",self.base+"/"+rel,output=dest)

def publish(root,drive,apply=False,cap=CAP):
    root=P(root);base=root/"archive";mps=manifests(root)
    require(mps,"No archive to publish")
    cache=set();artifacts=[];referenced=set()
    progress("local_validation",manifests=len(mps))
    for p in mps:
        m=read_manifest(p);i=m["artifact"]
        require(manifestfile(root,i)==p,"Local manifest path mismatch")
        validate_manifest(root,m,cache);artifacts.append(i)
        referenced.update(e["pack"] for e in m["members"])
    ps=[*[packfile(root,h) for h in sorted(referenced)],*mps]
    drive.identity();remote=drive.inventory();used=drive.used();files=[]
    for p in ps:
        rel=p.relative_to(base).as_posix();n=p.stat().st_size
        require(valid_archive_rel(rel) and n>0,"Invalid archive path or size")
        if rel in remote:require(remote[rel]==n,f"Remote immutable size collision: {rel}")
        files.append((p,rel,sha(p),n))
    require(len({x[1] for x in files})==len(files),"Duplicate archive path")
    add=sum(n for p,rel,h,n in files if rel not in remote)
    require(used+add+1_000_000<=cap,f"Drive budget would be exceeded: {used+add:,} bytes")
    plan={"status":"plan","files":len(files),"new_files":sum(rel not in remote for p,rel,h,n in files),
          "new_bytes":add,"account_used":used,"projected_used":used+add}
    if not apply:return plan
    progress("publication_plan",**plan)
    verified=0;total=len(files)
    # Keep dependency ordering: all referenced packs read back before any new manifest.
    for suffix in (".zip",".json"):
        subset=[x for x in files if x[0].suffix==suffix]
        missing=[x for x in subset if x[1] not in remote]
        progress("upload_start",kind=suffix,missing=len(missing),already_present=len(subset)-len(missing))
        for batch in publish_batches(missing):
            n=sum(x[3] for x in batch)
            require(drive.used()+n+1_000_000<=cap,"Drive budget changed")
            progress("upload_batch",kind=suffix,files=len(batch),bytes=n)
            drive.upload_batch(base,[x[1] for x in batch])
        # Re-read every expected file into an independent empty directory. Never trust
        # same-size metadata, old receipts, server MD5, or partial local downloads.
        for batch in publish_batches(subset):
            n=sum(x[3] for x in batch)
            require(shutil.disk_usage(root).free>=n+1_000_000,"Insufficient space for remote readback")
            progress("readback_batch",kind=suffix,files=len(batch),bytes=n,verified=verified,total=total)
            with tempfile.TemporaryDirectory(dir=root,prefix="readback-") as t:
                dest=P(t);rels=[x[1] for x in batch]
                drive.readback_batch(dest,rels)
                got={p.relative_to(dest).as_posix() for p in dest.rglob("*") if p.is_file()}
                require(got==set(rels),"Remote readback file set differs (missing or unexpected files)")
                def check(x):
                    p,rel,h,n=x;q=dest/rel
                    require(q.is_file() and not q.is_symlink() and q.stat().st_size==n and sha(q)==h,
                            f"Remote SHA-256 mismatch: {rel}")
                with ThreadPoolExecutor(max_workers=4) as ex:list(ex.map(check,batch))
            verified+=len(batch);progress("readback_verified",verified=verified,total=total)
    # Catch missing/duplicate or changed-size paths before committing a receipt.
    final=drive.inventory();require(verified==total,"Incomplete readback")
    for p,rel,h,n in files:
        require(final.get(rel)==n,f"Remote path missing or size changed: {rel}")
        require(p.stat().st_size==n and sha(p)==h,f"Local archive changed: {rel}")
    require(manifests(root)==mps,"Local manifest set changed")
    require(drive.used()+1_000_000<=cap,"Drive budget changed before receipt")
    result={**plan,"status":"published_verified","verified_at":now(),"files_sha256":{rel:h for p,rel,h,n in files},
            "artifacts":artifacts,"scope":"SHA256 remote pack and manifest readback; no deletion authorization"}
    atomic(root/"last-publish-receipt.json",canonical(result))
    return {k:v for k,v in result.items() if k not in ("files_sha256","artifacts")}

def pull_artifact(root,drive,repo,aid):
    i={"repo":repo,"id":aid};mp=manifestfile(root,i)
    drive.identity()
    with tempfile.TemporaryDirectory(dir=root) as t:
        p=P(t)/"manifest.json"
        rel=mp.relative_to(P(root)/"archive").as_posix();drive.fetch(rel,p)
        m=read_manifest(p)
        require(m["artifact"]["repo"]==repo and m["artifact"]["id"]==aid,"Remote manifest identity mismatch")
        for h in sorted({e["pack"] for e in m["members"]}):
            dest=packfile(root,h)
            if not dest.exists():
                temp=P(t)/"pack.zip";drive.fetch("packs/"+h+".zip",temp)
                require(sha(temp)==h,"Remote pack hash mismatch");dest.parent.mkdir(parents=True,exist_ok=True);os.replace(temp,dest)
        validate_manifest(root,m)
        immutable(mp,p.read_bytes())
    return mp


def hydrate(root,drive,cap=CAP):
    root=P(root);drive.identity();remote=drive.inventory()
    accepted={}
    for rel,n in remote.items():
        if re.fullmatch(r"packs/[0-9a-f]{64}\.zip",rel) or re.fullmatch(r"manifests/(MobiliPresenter2D|MobiliPresenter2D_DesignSystem)/[1-9][0-9]{0,19}\.json",rel):
            require(n>0,"Invalid remote size");accepted[rel]=n
        else:raise ValueError("Unexpected archive path: "+rel)
    require(accepted,"Remote archive is empty")
    extra=sum(n for rel,n in accepted.items() if not (root/"archive"/rel).exists())
    require(usage(root)+extra<=cap,"Hydration exceeds local budget")
    # Fetch packs before manifests; existing files must match remote byte-for-byte.
    with tempfile.TemporaryDirectory(dir=root) as t:
        cache=set()
        for rel in sorted(accepted,key=lambda s:(not s.startswith("packs/"),s)):
            dest=root/"archive"/rel;tmp=P(t)/"download"
            drive.fetch(rel,tmp);require(tmp.stat().st_size==accepted[rel],"Remote size changed")
            if rel.startswith("packs/"):
                require(sha(tmp)==P(rel).stem,"Remote pack SHA mismatch")
            else:
                m=read_manifest(tmp)
                require(manifestfile(root,m["artifact"])==dest,"Remote manifest path mismatch")
                validate_manifest(root,m,cache)
            if dest.exists():require(sha(tmp)==sha(dest),"Local/remote immutable collision")
            else:
                dest.parent.mkdir(parents=True,exist_ok=True);os.replace(tmp,dest)
    return {"status":"hydrated","files":len(accepted),"manifests":len(manifests(root)),"bytes":usage(root)}

def select(rows,root,families,ids,limit,source_cap):
    existing={}
    for p in manifests(root):
        a=read_manifest(p)["artifact"];existing[(a["repo"],a["id"])]=a
    for i in rows:
        k=(i["repo"],i["id"])
        if k in existing:require(existing[k]==i,"Inventory identity differs from archived manifest: "+i["id"])
    rows=[i for i in rows if (not families or i["family"] in families) and
          (not ids or i["id"] in ids) and (i["repo"],i["id"]) not in existing]
    # Select largest first to maximize useful measurement. Exact IDs override family filtering when no family specified.
    rows.sort(key=lambda i:(-i["bytes"],i["id"]))
    chosen=[];n=0
    for i in rows:
        if len(chosen)>=limit:break
        if n+i["bytes"]<=source_cap:chosen.append(i);n+=i["bytes"]
    return chosen

def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("--version",action="version",version="M2D Evidence Migrator "+VERSION);ap.add_argument("--store",required=True,type=P)
    sub=ap.add_subparsers(dest="action",required=True)
    ing=sub.add_parser("ingest");ing.add_argument("--inventory",required=True,type=P);ing.add_argument("--family",action="append",default=[])
    ing.add_argument("--id",action="append",default=[]);ing.add_argument("--limit",type=int,default=20)
    ing.add_argument("--workers",type=int,default=4);ing.add_argument("--source-cap-gb",type=float,default=1);ing.add_argument("--zip-dir",type=P);ing.add_argument("--apply",action="store_true")
    pub=sub.add_parser("publish");pub.add_argument("--remote",default="m2d-evidence:");pub.add_argument("--apply",action="store_true")
    res=sub.add_parser("restore");res.add_argument("--repo",default=PRODUCT);res.add_argument("--id",required=True);res.add_argument("--output",required=True,type=P);res.add_argument("--remote")
    hyd=sub.add_parser("hydrate");hyd.add_argument("--remote",default="m2d-evidence:")
    sub.add_parser("verify")
    audit=sub.add_parser("audit");audit.add_argument("--repo",default=PRODUCT);audit.add_argument("--id",required=True,action="append");audit.add_argument("--remote",default="m2d-evidence:")
    a=ap.parse_args();root=a.store.resolve()
    if a.action=="ingest":
        require(1<=a.limit<=1000 and 0<a.source_cap_gb<=10 and 1<=a.workers<=8,"Invalid ingest limits")
        require(a.family or a.id,"Specify explicit --family or --id")
        rows,bad=inv(a.inventory)
        require(set(a.id).issubset({i["id"] for i in rows}),"Requested ID absent or invalid in inventory")
        chosen=select(rows,root,a.family,a.id,a.limit,int(a.source_cap_gb*1e9))
        print(json.dumps({"status":"plan","candidates":len(chosen),"source_bytes":sum(x["bytes"] for x in chosen),
                          "invalid_inventory_rows":len(bad),"ids":[x["id"] for x in chosen]},indent=2),flush=True)
        if not a.apply:return
        with lock(root):
            print(json.dumps(ingest_batch(root,chosen,a.workers,a.zip_dir),indent=2))
    elif a.action=="audit":
        require(a.repo in REPOS and all(ID.fullmatch(x) for x in a.id),"Invalid audit identity")
        with lock(root):print(json.dumps(independent_audit(root,Drive(a.remote),a.repo,a.id),indent=2))
    elif a.action=="verify":
        cache=set();n=sum(validate_manifest(root,read_manifest(p),cache) for p in manifests(root))
        print(json.dumps({"manifests":len(manifests(root)),"members":n,"verified_packs":sum(isinstance(x,str) for x in cache),"archive_bytes":usage(root)}))
    elif a.action=="publish":
        if a.apply:
            with lock(root):print(json.dumps(publish(root,Drive(a.remote),True),indent=2))
        else:print(json.dumps(publish(root,Drive(a.remote)),indent=2))
    elif a.action=="hydrate":
        with lock(root):print(json.dumps(hydrate(root,Drive(a.remote)),indent=2))
    elif a.action=="restore":
        with lock(root):
            mp=pull_artifact(root,Drive(a.remote),a.repo,a.id) if a.remote else manifestfile(root,{"repo":a.repo,"id":a.id})
            print(json.dumps(restore(root,mp,a.output),indent=2))
if __name__=="__main__":
    try:main()
    except (ValueError,RuntimeError,OSError,KeyError,zipfile.BadZipFile) as e:print("STOP:",e,file=sys.stderr);sys.exit(1)
