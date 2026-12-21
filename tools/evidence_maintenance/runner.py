#!/usr/bin/env python3
"""Hosted read-only migration. Existing V0.3 archive format; no GitHub DELETE.
Only aggregate progress is emitted to public logs. Source evidence and receipts
remain private. An existing hydrated manifest is not new source verification.
"""
import argparse
import collections
import configparser
import http.client
import json
import os
import pathlib
import re
import sys
import tempfile
import time
import urllib.parse
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
import m2d_evidence_migrate as m

P = pathlib.Path
REPO = m.PRODUCT
REMOTE = 'm2d-evidence:'
FOLDER_NAME = 'MobiliPresenter2D-Evidence-Pilot'
# Standard hosted GITHUB_TOKEN: 1000 requests/hour, reserve 20% of actual header.
MAX_BATCH = 450
SOURCE_CAP = 1_500_000_000
PILOT_COUNT = 5
PILOT_CAP = 100_000_000
WORK_SECONDS = 4 * 3600 + 15 * 60  # reserve 33 minutes for final publication
MAX_RETRIES = 3


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def emit(stage, **fields):
    print(json.dumps(dict(stage=stage, **fields), sort_keys=True), flush=True)


class QuotaStop(RuntimeError):
    pass


class Gone(RuntimeError):
    pass


class ReadOnlyAPI:
    """Only GET on exact product artifact paths; no arbitrary endpoints or writes."""
    def __init__(self, token, deadline, clock=time.time, sleep=time.sleep):
        require(bool(token), 'missing token')
        self.token, self.deadline, self.clock, self.sleep = token, deadline, clock, sleep
        self.conn = None
        self.last = 0.0
        self.limit = self.remaining = self.reset = None
        self.starts = collections.deque()

    def close(self):
        if self.conn:
            self.conn.close()
        self.conn = None

    def budget(self):
        while True:
            t = self.clock()
            if t >= self.deadline:
                raise QuotaStop('work deadline')
            if self.remaining is not None and t < self.reset and self.remaining <= max(1, int(self.limit * .20)):
                raise QuotaStop('primary reserve')
            while self.starts and self.starts[0] <= t-60:
                self.starts.popleft()
            delay = max(0., self.last + .10 - t)
            if len(self.starts) >= 720:
                delay = max(delay, self.starts[0]+60-t+.01)
            if t + delay >= self.deadline:
                raise QuotaStop('work deadline')
            if delay:
                self.sleep(delay)
                continue
            return

    def get(self, suffix):
        require(re.fullmatch(r'\?per_page=(?:100|99)&page=[1-9][0-9]*|/[1-9][0-9]*(?:/zip)?', suffix), 'forbidden API path')
        path = '/repos/' + REPO + '/actions/artifacts' + suffix
        for attempt in range(2):
            self.budget()
            if self.clock()-self.last >= 15:
                self.close()
            self.last = self.clock(); self.starts.append(self.last)
            if self.conn is None:
                self.conn = http.client.HTTPSConnection('api.github.com', timeout=45)
            try:
                self.conn.request('GET', path, headers={'Authorization':'Bearer '+self.token, 'Accept':'application/vnd.github+json', 'X-GitHub-Api-Version':'2022-11-28','User-Agent':'M2D-evidence-maintenance'})
                resp = self.conn.getresponse()
                headers = {k.lower():v for k,v in resp.getheaders()}
                data = resp.read()
                code = resp.status
                if resp.will_close:
                    self.close()
                if code in (403,429):
                    raise QuotaStop('GitHub rate or permission stop; no retry in this job')
                # A transient upstream response may omit rate metadata entirely.
                # Retry only the idempotent GET, never a mutation, and fail closed
                # if the second response still lacks authoritative rate metadata.
                missing = not {'x-ratelimit-limit','x-ratelimit-remaining','x-ratelimit-reset'} <= headers.keys()
                if code in (502,503,504) or missing:
                    self.close()
                    if self.remaining is not None:
                        self.remaining = max(0,self.remaining-1)
                    if attempt:
                        raise RuntimeError('GitHub transient read failed' if code in (502,503,504) else 'missing rate headers')
                    self.sleep(2)
                    continue
                break
            except (OSError, http.client.HTTPException):
                self.close()
                if self.remaining is not None:
                    self.remaining = max(0,self.remaining-1)
                if attempt:
                    raise RuntimeError('GitHub read transport failed') from None
                self.sleep(2)
        self.limit = int(headers['x-ratelimit-limit']); self.remaining = int(headers['x-ratelimit-remaining']); self.reset = int(headers['x-ratelimit-reset'])
        require(self.limit > 0 and 0 <= self.remaining <= self.limit and self.reset > 0, 'invalid rate headers')
        if code == 404:
            raise Gone('artifact unavailable')
        return code, headers, data

    def page(self, n, per_page=100):
        require(per_page in (100, 99) and type(n) is int and n > 0, 'invalid inventory page')
        code, _, data = self.get(f'?per_page={per_page}&page={n}')
        require(code == 200, 'inventory HTTP error')
        return json.loads(data)

    def download_url(self, aid):
        code, headers, _ = self.get('/'+str(aid)+'/zip')
        require(code in (302,307), 'unexpected ZIP HTTP status')
        require('location' in headers, 'missing signed URL')
        url = headers['location']; u = urllib.parse.urlsplit(url)
        require(u.scheme == 'https' and u.hostname and not u.username and not u.password, 'invalid signed URL')
        return url


def snapshot(api, per_page=100):
    require(per_page in (100, 99), 'invalid inventory page size')
    rows = {}; total = None; n = 1
    while True:
        page = api.page(n, per_page)
        require(type(page['total_count']) is int and page['total_count'] >= 0 and
                isinstance(page['artifacts'], list) and len(page['artifacts']) <= per_page,
                'invalid inventory schema')
        if total is None:
            total = page['total_count']
        if total != page['total_count']:
            raise ValueError('inventory count changed')
        for row in page['artifacts']:
            aid = row['id']
            if aid in rows:
                raise ValueError('duplicate inventory ID')
            rows[aid] = row
        if len(page['artifacts']) < per_page:
            if page['artifacts']:
                tail = api.page(n + 1, per_page)
                if tail['artifacts'] or tail['total_count'] != total:
                    raise ValueError('unstable inventory tail')
            break
        n += 1
        if n > (total // per_page) + 2:
            raise ValueError('inventory exceeds declared bound')
    if len(rows) > total:
        raise ValueError('inventory exceeds declared count')
    return total, rows


def inventory(api):
    previous = None
    for attempt in range(MAX_RETRIES):
        try:
            total, rows = snapshot(api)
        except ValueError:
            previous = None
            if attempt == MAX_RETRIES-1:
                raise RuntimeError('unstable artifact inventory') from None
            continue
        if len(rows) == total:
            return total, list(rows.values()), True
        # A repeated identical shortfall is a subset, not complete coverage.
        fingerprint = m.sha_bytes(m.canonical([rows[k] for k in sorted(rows)]))
        if previous == (total, len(rows), fingerprint):
            return total, list(rows.values()), False
        previous = (total, len(rows), fingerprint)
    raise RuntimeError('stable inventory subset not established')


def audit_inventory(api):
    """Cross-check a shortfall without treating a union of partial lists as complete."""
    total, primary, complete = inventory(api)
    diagnostic = dict(declared=total, enumerated=len(primary), complete=complete,
                      status='complete' if complete else 'primary_shortfall')
    if complete:
        return total, primary, True, diagnostic
    try:
        alt_total, alternate = snapshot(api, 99)
        repeat_total, repeat = snapshot(api, 99)
    except ValueError:
        diagnostic['status'] = 'alternate_unstable'
        return total, primary, False, diagnostic
    primary_map = {row['id']: row for row in primary}
    shared = primary_map.keys() & alternate.keys()
    conflicts = sum(primary_map[k] != alternate[k] for k in shared)
    stable = alt_total == repeat_total and alternate == repeat
    diagnostic.update(alternate_declared=alt_total, alternate_enumerated=len(alternate),
                      alternate_stable=stable, primary_only=len(primary_map.keys()-alternate.keys()),
                      alternate_only=len(alternate.keys()-primary_map.keys()), conflicting=conflicts)
    if (stable and total == alt_total and len(alternate) == total and
            primary_map.keys() <= alternate.keys() and conflicts == 0):
        diagnostic.update(enumerated=len(alternate), complete=True, status='alternate_complete')
        return total, list(alternate.values()), True, diagnostic
    diagnostic['status'] = 'inventory_discrepancy' if stable else 'alternate_unstable'
    return total, primary, False, diagnostic


def identity(row):
    w = row['workflow_run']
    require(not row.get('expired') and isinstance(w['head_branch'], str) and w['head_branch'] and re.fullmatch(r'[0-9a-f]{40}',w['head_sha']), 'unsupported identity')
    return m.row_identity(dict(repo=REPO, artifact_id=row['id'], name=row['name'], family=re.sub(r'-[0-9]+$','',row['name']), bytes=row['size_in_bytes'], digest=row['digest'], created_at=row['created_at'], run_id=w['id'], head_sha=w['head_sha'], head_branch=w['head_branch']))


def same_source(a,b):
    return {k:v for k,v in a.items() if k!='family'} == {k:v for k,v in b.items() if k!='family'}


def candidates(root, rows):
    existing = {}
    for p in m.manifests(root):
        a = m.read_manifest(p)['artifact']; key=(a['repo'],a['id'])
        require(key not in existing and m.manifestfile(root,a)==p, 'invalid archive manifest path')
        existing[key]=a
    todo=[]; unsupported=0; archived=0
    for row in rows:
        if row.get('expired'):
            continue
        try:
            i=identity(row)
        except (RuntimeError,ValueError,KeyError,TypeError):
            unsupported+=1; continue
        key=(REPO,i['id'])
        if key in existing:
            require(same_source(existing[key],i),'live source conflicts with existing archive')
            archived+=1
        else:
            todo.append(i)
    todo.sort(key=lambda a:(-a['bytes'],int(a['id'])))
    return todo,archived,unsupported


def select_batch(todo, count, cap):
    picked=[]; size=0
    for i in todo:
        if len(picked)>=count:
            break
        if size+i['bytes']<=cap:
            picked.append(i);size+=i['bytes']
    return picked


class HTTPSOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        u=urllib.parse.urlsplit(newurl)
        require(u.scheme=='https' and u.hostname and not u.username and not u.password,'invalid signed URL redirect')
        return super().redirect_request(req,fp,code,msg,headers,newurl)


def download(url,i,dest):
    # No GitHub or Drive credential is sent to the signed object-storage URL.
    try:
        with urllib.request.build_opener(HTTPSOnly()).open(url,timeout=60) as src,dest.open('wb') as out:
            n=0
            while True:
                data=src.read(1024*1024)
                if not data: break
                n+=len(data); require(n<=i['bytes'],'ZIP exceeds source size');out.write(data)
        require(n==i['bytes'] and m.sha(dest)==i['sha256'],'original ZIP identity mismatch')
    except (OSError,urllib.error.URLError):
        raise RuntimeError('signed ZIP read failed') from None


def discover_folder(config_path):
    cfg=configparser.ConfigParser(interpolation=None);cfg.read(config_path,encoding='utf-8')
    require(cfg.has_section('m2d-evidence') and cfg.get('m2d-evidence','type',fallback='')=='drive','dedicated Drive remote missing')
    configured=cfg.get('m2d-evidence','root_folder_id',fallback='').strip()
    if configured:
        require(re.fullmatch(r'[A-Za-z0-9_-]+',configured),'invalid root folder ID')
        return configured
    raw=m.run(['rclone','lsjson',REMOTE,'--dirs-only','--max-depth','1','--retries','2'],retries=1)
    found=[x['ID'] for x in json.loads(raw) if x.get('Name')==FOLDER_NAME and x.get('IsDir') and x.get('ID')]
    require(len(found)==1 and re.fullmatch(r'[A-Za-z0-9_-]+',found[0]),'dedicated pilot folder not uniquely resolved')
    return found[0]


def hydrate(root,drive):
    """Batch readback into an empty runner; validate every pack and manifest."""
    drive.identity(); remote=drive.inventory()
    require(remote and all(m.valid_archive_rel(rel) and type(n) is int and n>0 for rel,n in remote.items()),'unsupported remote archive inventory')
    require(sum(remote.values())<=m.CAP,'archive exceeds cap')
    base=root/'archive';base.mkdir(parents=True,exist_ok=True)
    require(not any(base.iterdir()),'hydrate requires empty archive')
    entries=[(base/rel,rel,'',n) for rel,n in sorted(remote.items(),key=lambda x:(not x[0].startswith('packs/'),x[0]))]
    for batch in m.publish_batches(entries):
        drive.readback_batch(base,[e[1] for e in batch])
        for p,rel,_,n in batch:
            require(p.is_file() and not p.is_symlink() and p.stat().st_size==n,'hydrated file size mismatch')
            if rel.startswith('packs/'):
                require(m.sha(p)==p.stem,'hydrated pack hash mismatch')
    require({p.relative_to(base).as_posix() for p in base.rglob('*') if p.is_file()}==set(remote),'hydrated file set mismatch')
    cache=set()
    for p in m.manifests(root):
        manifest=m.read_manifest(p)
        require(m.manifestfile(root,manifest['artifact'])==p,'hydrated manifest path mismatch')
        m.validate_manifest(root,manifest,cache)
    require(drive.inventory()==remote,'remote archive changed during hydration')
    return len(m.manifests(root)),sum(remote.values())


def private_call(fn,*args,**kwargs):
    # Avoid publishing filenames, signed URLs, or transformed secret values in a public run.
    # File descriptor redirection also catches subprocesses (not just Python print()).
    with tempfile.TemporaryFile() as sink:
        sys.stdout.flush();sys.stderr.flush()
        stdout=os.dup(1);stderr=os.dup(2)
        try:
            os.dup2(sink.fileno(),1);os.dup2(sink.fileno(),2)
            return fn(*args,**kwargs)
        finally:
            sys.stdout.flush();sys.stderr.flush();os.dup2(stdout,1);os.dup2(stderr,2);os.close(stdout);os.close(stderr)


def ingest_batch(root,api,batch,deadline):
    cat=m.catalog(root);cache=set();done=[];held=[];stopped=False
    # Alias only artifacts whose original ZIP we independently verified in this batch.
    known={}
    for start in range(0,len(batch),4):
        if time.time()>=deadline:
            stopped=True;break
        group=batch[start:start+4]
        with tempfile.TemporaryDirectory(dir=root,prefix='zip-') as tmp,ThreadPoolExecutor(max_workers=4) as pool:
            pending={};chosen=[]
            for i in group:
                key=(i['sha256'],i['bytes'])
                if key not in known and key not in pending:
                    try:
                        url=api.download_url(i['id'])
                    except Gone:
                        held.append(i['id']);continue
                    except QuotaStop:
                        stopped=True;break
                    path=P(tmp)/(i['id']+'.zip');pending[key]=(path,pool.submit(download,url,i,path))
                chosen.append(i)
            for i in chosen:
                key=(i['sha256'],i['bytes'])
                if key in known:
                    m.alias_ingest(root,i,known[key],cache)
                else:
                    path,future=pending[key];future.result()
                    try:
                        m.ingest(root,i,path,cat,cache=cache)
                    except (zipfile.BadZipFile,ValueError) as e:
                        # Unsupported ZIPs remain unarchived; corruption/cap errors stop.
                        if not (isinstance(e,zipfile.BadZipFile) or any(x in str(e) for x in ('ZIP expansion budget','Unsafe ZIP member','Duplicate ZIP path','Symlink/encrypted member','Member exceeds safety limit','Empty ZIP'))):
                            raise
                        held.append(i['id']);continue
                    known[key]=m.read_manifest(m.manifestfile(root,i))
                done.append(i)
        if stopped:break
        if len(done) and (start%100==0 or start+4>=len(batch)):
            emit('ingest_progress',verified=len(done),selected=len(batch),source_bytes=sum(i['bytes'] for i in done))
    return done,held,stopped


def persist_receipt(root,drive,done,held,run_id,attempt,batch_number):
    receipt=root/'last-publish-receipt.json'
    require(receipt.exists(),'missing publication receipt')
    r=json.loads(receipt.read_text(encoding='utf-8'))
    require(r['status']=='published_verified','publication incomplete')
    # The hydrated historical manifest set is not independent proof of original ZIP bytes.
    new=[dict(artifact=i,manifest_sha256=m.sha(m.manifestfile(root,i))) for i in done]
    result={'schema':'m2d-hosted-migration-receipt/1','run_id':run_id,'attempt':attempt,'batch':batch_number,'newly_verified_originals':new,'held_ids':held,'publication':r,'deletion_authorized':False}
    data=m.canonical(result); name=f'maintenance-v1/runs/{run_id}-{attempt}/batch-{batch_number}.json'
    p=root/'batch-receipt.json';m.atomic(p,data)
    require(drive.used()+len(data)+1_000_000<=m.CAP,'receipt would exceed quota')
    drive.cmd('copyto',str(p),REMOTE+name,'--immutable','--checksum')
    require(m.sha_bytes(drive.cmd('cat',REMOTE+name))==m.sha_bytes(data),'receipt remote readback mismatch')
    return len(new)


def continuation_allowed(mode, verified_count, todo):
    """Continue only when a durable publication advanced this run and more fit."""
    return mode == 'migrate' and verified_count > 0 and bool(select_batch(todo, MAX_BATCH, SOURCE_CAP))


def write_continuation(value):
    output = os.environ.get('GITHUB_OUTPUT')
    if output:
        with open(output, 'a', encoding='utf-8') as stream:
            stream.write('continue_campaign=' + ('true' if value else 'false') + '\n')


def run(args):
    root=P(args.store);root.mkdir(parents=True,exist_ok=True)
    config=P(os.environ['RCLONE_CONFIG']);token=os.environ.get('GH_TOKEN','')
    require(os.environ.get('GITHUB_REPOSITORY')==REPO and os.environ.get('GITHUB_REF')=='refs/heads/main','wrong execution ref')
    rid=os.environ['GITHUB_RUN_ID'];attempt=os.environ['GITHUB_RUN_ATTEMPT']
    require(re.fullmatch(r'[1-9][0-9]*',rid) and re.fullmatch(r'[1-9][0-9]*',attempt),'invalid run identity')
    deadline=time.time()+WORK_SECONDS
    api=ReadOnlyAPI(token,deadline)
    try:
        m.FOLDER=private_call(discover_folder,config)
        drive=m.Drive(REMOTE)
        emit('hydrate_start')
        n,size=private_call(hydrate,root,drive)
        emit('hydrate_verified',manifests=n,archive_bytes=size)
        emit('inventory_start')
        declared,rows,complete=inventory(api)
        todo,existing,unsupported=candidates(root,rows)
        emit('survey',declared=declared,enumerated=len(rows),complete=complete,live_bytes=sum(a['size_in_bytes'] for a in rows if not a.get('expired')),unarchived=len(todo),unarchived_bytes=sum(i['bytes'] for i in todo),already_archived=existing,unsupported=unsupported)
        if args.mode=='survey':return
        max_batches=1 if args.mode=='pilot' else args.max_batches
        total_held=0; total_verified=0
        for b in range(1,max_batches+1):
            if time.time()>=deadline or not todo:break
            chosen=select_batch(todo,PILOT_COUNT if args.mode=='pilot' else MAX_BATCH,PILOT_CAP if args.mode=='pilot' else SOURCE_CAP)
            if not chosen:break
            emit('batch_start',batch=b,selected=len(chosen),source_bytes=sum(i['bytes'] for i in chosen))
            done,held,stopped=ingest_batch(root,api,chosen,deadline)
            api.close()
            if done:
                emit('publish_start',batch=b,verified_originals=len(done))
                publication=private_call(m.publish,root,drive,True)
                n=private_call(persist_receipt,root,drive,done,held,rid,attempt,b)
                total_verified+=n
                emit('published_verified',batch=b,newly_verified=n,archive_bytes=m.usage(root),publication_files=publication['files'])
            excluded={i['id'] for i in done}|set(held)
            todo=[i for i in todo if i['id'] not in excluded]
            total_held+=len(held)
            if held:emit('held',count=len(held),batch=b)
            if stopped or not done or not todo:break
            # Do not begin a new batch until enough of the real primary quota remains.
            if api.remaining is not None and api.remaining<=int(api.limit*.20)+MAX_BATCH+5:
                wait=max(0,api.reset-time.time()+1)
                if time.time()+wait+900>=deadline:break
                emit('primary_window_wait',seconds=round(wait))
                time.sleep(wait)
        continue_campaign=continuation_allowed(args.mode,total_verified,todo)
        emit('complete',remaining_in_enumerated_subset=len(todo)+total_held,held=total_held,unsupported=unsupported,inventory_complete=complete,migration_complete=complete and not todo and not total_held and not unsupported,deletion_authorized=False,verified_this_run=total_verified,continue_campaign=continue_campaign)
        write_continuation(continue_campaign)
    finally:
        api.close()


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--mode',choices=('survey','pilot','migrate'),required=True);parser.add_argument('--store',required=True);parser.add_argument('--max-batches',type=int,default=4)
    args=parser.parse_args();require(1<=args.max_batches<=4,'invalid max batches')
    try:
        run(args)
    except Exception as e:
        # Never emit the exception text, which can contain private paths or signed URLs.
        emit('stopped',error_type=type(e).__name__)
        return 1
    return 0

if __name__=='__main__':sys.exit(main())
