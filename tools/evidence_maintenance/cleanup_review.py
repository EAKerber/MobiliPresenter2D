#!/usr/bin/env python3
"""Read-only GitHub cleanup diff, immutable private review plan. No DELETE."""
import argparse
import collections
import datetime as dt
import json
import os
import pathlib
import re
import stat
import subprocess
import sys
import tempfile
import time
import zipfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'evidence_audit'))
from git_metadata_policy import metadata_index, classify as classify_commit_metadata

import github_readonly as github_http
import runner as r
import m2d_evidence_migrate as m

P = pathlib.Path
REPOS = (r.REPO, m.DESIGN)
SCHEMA = 'm2d-cleanup-review/1'
HISTORY_DAYS = 0  # No age-based hold; identity, references and recovery still required.
RESTORE_SCOPE = 'Exact member names and bytes; not original ZIP envelope, order of directories, timestamps or metadata.'
# Minimum historical baseline; newer immutable receipts are discovered and validated.
RECEIPTS = {49452103597:1,49456874303:4,49525731156:4,49541524816:4,49566462048:2}
STALLED = {47899716814,47899717081,47899703635}
TOKEN = re.compile(r'(?<![A-Za-z0-9_])(?:[a-fA-F0-9]{40}|[0-9]{8,})(?![A-Za-z0-9_])')
LEGACY = re.compile(r'[0-9]{8,}|[a-fA-F0-9]{40}')
NAME = re.compile(r'(?<![\w-])[A-Za-z][A-Za-z0-9_-]*-[0-9]+(?![\w-])')
OP = re.compile(r'\b(download-artifact|gh\s+run\s+download|gh\s+api|curl|wget|rclone|fetch|hydrate|required|requires|must|obrigat[o�]ri[oa]|depend[e�]ncia|consumer|consumidor|workflow_dispatch|restore|recover|recuperar|baixar|reutilizar|pendente|pending|todo|fixme)\b',re.I)
CUE = re.compile(r'artifact|artefato|\.zip\b|screenshot|captura|visual|diagn[o�]stic|download|image|imagem|proof|evid[e�]ncia|evidence|receipt|recibo',re.I)
PAST = re.compile(r'\b(merged|validated|passed|completed|closed|historical|archived|retired|superseded|observed|conclu[i�]d[oa]|validado|aprovado|integrado|hist[o�]ric[oa]|encerrado)\b',re.I)
CONSUMER = re.compile(r'download-artifact|gh\s+run\s+download|gh\s+api[^\n]*(?:actions/artifacts|actions/runs)|actions/(?:artifacts|runs)/[^\s]+/(?:zip|artifacts)|artifact[^\n]{0,40}(?:download|restore|hydrate)', re.I)
# A non-executable discussion can still explicitly require a historical artifact.
# Keep those links protected even when they mention only its run or commit.
DEPENDENCY_CUE = re.compile(r'\b(?:use|reuse|retain|keep|consume|retrieve|require[sd]?|download|restore|recover|hydrate|fetch|usar|reutilizar|reaproveitar|preservar|manter|consumir|baixar|recuperar|exige|necessita)\b[^\n]{0,65}\b(?:artifact|artefato|screenshot|captura|evidence|evid[eê]ncia|proof|prova|run|workflow)\b|\b(?:artifact|artefato|screenshot|captura|evidence|evid[eê]ncia|proof|prova)\b[^\n]{0,65}\b(?:required|must|keep|retain|download|restore|consumer|consumidor|necess[áa]ri[oa]|obrigat[oó]ri[oa]|pendente)\b', re.I)
ARCHIVAL = re.compile(r'(^|/)(archive|archives|historical|history|handover|handovers|receipts)(/|$)|(^|/)HANDOVER[_-]',re.I)
DOC = {'.md','.mdx','.rst','.txt'}

def need(ok,msg):
    r.require(ok,msg)

def date(s):
    x = dt.datetime.fromisoformat(s.replace('Z','+00:00'))
    need(x.tzinfo is not None,'timestamp lacks timezone')
    return x

def call(*args, ok=(0,)):
    p = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                       text=True, encoding='utf-8', errors='strict', timeout=300)
    if p.returncode not in ok:
        # Only publish known operation names. Arguments and stderr may contain private data.
        operation = args[3] if len(args) > 3 and args[:2] == ('git', '-C') else 'unknown'
        if operation not in ('init', 'remote', 'fetch', 'cat-file', 'grep', 'show'):
            operation = 'unknown'
        raise RuntimeError('read-only git ' + operation + ' failed')
    return p.stdout

def gh(repo,path,paginated=False):
    need(repo in REPOS,'unexpected repository')
    # Explicit allowlist: all endpoints are GET; no user-supplied arguments.
    need(re.fullmatch(r'(?:branches|pulls|issues|issues/comments|pulls/comments)\?(?:state=all&|state=open&)?per_page=100|actions/runs\?status=(?:queued|in_progress|requested|waiting|pending)&per_page=100|actions/runs/[1-9][0-9]*(?:/(?:jobs\?filter=all&per_page=1|artifacts\?per_page=1))?',path),'unexpected API endpoint')
    return github_http.get(repo, path, os.environ.get('GH_TOKEN'), paginated=paginated)

def refs():
    result={}
    for repo in REPOS:
        branches=gh(repo,'branches?per_page=100',True)
        prs=gh(repo,'pulls?state=open&per_page=100',True)
        result[repo]={'branches':{b['name']:b['commit']['sha'] for b in branches},
                      'open_prs':sorted([p['number'],p['head']['ref'],p['head']['sha'],p['updated_at']] for p in prs)}
        need(len(result[repo]['branches'])==len(branches) and 'main' in result[repo]['branches'],'incomplete refs')
        need(all(re.fullmatch(r'[0-9a-f]{40}',s) for s in result[repo]['branches'].values()),'bad ref SHA')
    return result

def quiet():
    result={}
    own=int(os.environ['GITHUB_RUN_ID'])
    for repo in REPOS:
        for status in ('queued','in_progress','requested','waiting','pending'):
            data=gh(repo,'actions/runs?status='+status+'&per_page=100')
            rows=data['workflow_runs']
            need(data['total_count']==len(rows),'incomplete run listing')
            for run in rows:
                rid=run['id']
                if repo==r.REPO and rid==own:
                    continue
                need(repo==r.REPO and status=='queued' and rid in STALLED,'other active workflow')
                detail=gh(repo,'actions/runs/'+str(rid))
                need(detail['status']=='queued' and detail['conclusion'] is None and detail['run_attempt']==1 and detail['event'] in ('push','pull_request','pull_request_target') and date(detail['updated_at']) < dt.datetime.now(dt.timezone.utc)-dt.timedelta(days=3),'stale incident changed')
                for endpoint,key in [('jobs?filter=all&per_page=1','jobs'),('artifacts?per_page=1','artifacts')]:
                    d=gh(repo,'actions/runs/'+str(rid)+'/'+endpoint)
                    need(d['total_count']==0 and d[key]==[],'stalled run now has output')
                result[str(rid)]={k:detail[k] for k in ('id','status','head_sha','head_branch','updated_at','run_attempt')}
    return result

def artifact_tokens(i):
    return (i['id'],i['name'].lower(),i['run_id'],i['head_sha'])

class References:
    def __init__(self, identities):
        self.keys={k for i in identities for k in artifact_tokens(i)}
        self.hits=collections.defaultdict(list)
        self.legacy=set()
    def add(self,source,txt,file=None,closed=False,context=None):
        doc=file is not None and P(file).suffix.lower() in DOC
        lines = (txt or '').splitlines()
        for n,line in enumerate(lines,1):
            self.legacy.update(x.lower() for x in LEGACY.findall(line) if x.lower() in self.keys)
            keys={x.group().lower() for pattern in (TOKEN,NAME) for x in pattern.finditer(line)} & self.keys
            historical=not OP.search(line) and (closed or (doc and (ARCHIVAL.search(file) or PAST.search(line))))
            neutral=not OP.search(line) and not CUE.search(line) and (doc or (file=='ops/branch-dispositions.json' and re.match(r'\s*"(?:mergedMainSha|mergedDevelopmentSha)"\s*:',line)))
            for k in keys:
                surrounding = context if context is not None else '\n'.join(lines[max(0,n-4):n+3])
                self.hits[k].append({'source':source,'line':n,'historical':bool(historical),'neutral_sha':bool(neutral),'consumer':bool(CONSUMER.search(surrounding)),
                                     'narrative':bool(file is None or doc),
                                     'dependency_cue':bool(DEPENDENCY_CUE.search(surrounding)),
                                     'sha256':m.sha_bytes(line.encode())})
    def classify(self,i):
        tokens=artifact_tokens(i)
        if any(k in self.legacy and k not in self.hits for k in tokens):
            return 'legacy_token_mismatch'
        hits=[(k,h) for k in tokens for h in self.hits.get(k,[])]
        if any(not (h['historical'] or (k==tokens[-1] and h['neutral_sha'])) for k,h in hits):
            return 'operational_or_unclear_reference'
        return None
    def generated_blockers(self, i):
        keys = artifact_tokens(i)
        blocked = set()
        for kind, key in zip(('artifact_id', 'artifact_name', 'run_id', 'head_sha'), keys):
            if key in self.legacy and key not in self.hits and kind == 'artifact_id':
                blocked.add('legacy_id')
            for hit in self.hits.get(key, []):
                if hit['historical']:
                    continue
                if kind in ('artifact_id', 'artifact_name') or hit.get('consumer', False):
                    blocked.add(kind)
        return blocked

    def scoped_visual_blockers(self, i):
        # Exact generated-output families only: a run/SHA in a narrative is
        # not itself a consumer. Direct identifiers, code, ambiguous legacy
        # tokens, executable consumers and evidence dependencies remain held.
        blocked = set()
        for kind, key in zip(('artifact_id', 'artifact_name', 'run_id', 'head_sha'), artifact_tokens(i)):
            if key in self.legacy and key not in self.hits:
                blocked.add('legacy_' + kind)
            for hit in self.hits.get(key, []):
                if hit.get('consumer') or hit.get('dependency_cue'):
                    blocked.add(kind)
                    continue
                if hit['historical']:
                    continue
                if kind in ('artifact_id', 'artifact_name'):
                    blocked.add(kind)
                elif not (hit.get('narrative') or (kind == 'head_sha' and hit.get('neutral_sha'))):
                    blocked.add(kind)
        return blocked

    def proof(self,i):
        return {k:sorted(self.hits.get(k,[]),key=lambda h:(h['source'],h['line'],h['sha256'])) for k in artifact_tokens(i)}

def scan(root,state,identities):
    index=metadata_index(References)(identities)
    for repo,snap in state.items():
        work=root/repo.split('/')[1]
        work.mkdir()
        call('git','-C',str(work),'init','-q')
        call('git','-C',str(work),'remote','add','origin','https://github.com/'+repo+'.git')
        # No checkout/execution of the other branch contents.
        call('git','-C',str(work),'fetch','--depth=1','--no-tags','origin',*['refs/heads/'+b for b in snap['branches']])
        for sha in sorted(set(snap['branches'].values())):
            call('git','-C',str(work),'cat-file','-e',sha+'^{commit}')
            lines=call('git','-C',str(work),'grep','-I','-n','-E','[0-9]{8,}|[a-fA-F0-9]{40}|[A-Za-z][A-Za-z0-9_-]*-[0-9]+',sha,ok=(0,1))
            contexts = {}
            for line in lines.splitlines():
                hit=re.match(r'^[^:]+:(.*?):([0-9]+):(.*)$',line)
                need(hit,'unexpected git grep output')
                file,num,txt=hit.groups()
                index.legacy.update(x.lower() for x in LEGACY.findall(txt) if x.lower() in index.keys)
                if not ({x.group().lower() for pattern in (TOKEN,NAME) for x in pattern.finditer(txt)} & index.keys):
                    continue
                if file not in contexts:
                    contexts[file] = call('git','-C',str(work),'show',sha+':'+file).splitlines()
                n = int(num)
                context = '\n'.join(contexts[file][max(0,n-4):n+3])
                index.add(repo+'@'+sha+':'+file+':'+num,txt,file=file,context=context)
        closed=set()
        for endpoint in ('pulls','issues'):
            for obj in gh(repo,endpoint+'?state=all&per_page=100',True):
                if endpoint=='issues' and 'pull_request' in obj:continue
                isclosed=obj['state']=='closed'
                if isclosed:closed.add(obj['number'])
                txt=(obj.get('title') or '')+'\n'+(obj.get('body') or '')
                index.add(repo+'/'+endpoint+'/'+str(obj['number']),txt,closed=isclosed and not OP.search(txt))
        for endpoint in ('issues/comments','pulls/comments'):
            for obj in gh(repo,endpoint+'?per_page=100',True):
                source=obj['html_url'];txt=obj.get('body') or ''
                match=re.search(r'/(?:pull|issues)/(\d+)(?:[/#]|$)',source)
                index.add(source,txt,closed=bool(match and int(match[1]) in closed and not OP.search(txt)))
    need(refs()==state,'refs changed during scan')
    return index

def member_map(manifest):
    return {e['path']:(e['sha256'],e['size']) for e in manifest['members']}

def check_original(path,i,manifest):
    need(path.stat().st_size==i['bytes'] and m.sha(path)==i['sha256'],'original digest mismatch')
    seen={}
    with zipfile.ZipFile(path) as z:
        infos=z.infolist()
        need(len(infos)<=m.MAX_ENTRIES and sum(x.file_size for x in infos)<=m.MAX_EXPANDED,'ZIP exceeds limits')
        for x in infos:
            if x.is_dir():continue
            m.safe_name(x.filename)
            need(x.filename not in seen and not stat.S_ISLNK(x.external_attr>>16) and not x.flag_bits&1 and x.file_size<=m.MAX_MEMBER,'unsafe ZIP member')
            data=m.get_member(z,x)
            seen[x.filename]=(m.sha_bytes(data),len(data))
    need(seen and seen==member_map(manifest),'original/manifest members differ')

def receipt_paths(drive):
    # Discover immutable batch receipts, not GitHub workflow run history.
    rows=json.loads(drive.cmd('lsjson',r.REMOTE+'maintenance-v1/runs','--recursive','--files-only'))
    need(isinstance(rows,list) and 0<len(rows)<=5000,'invalid receipt inventory')
    found={}
    for row in rows:
        path=row['Path']
        match=re.fullmatch(r'([1-9][0-9]*)-([1-9][0-9]*)/batch-([1-9][0-9]*)\.json',path)
        need(match is not None and path not in found and type(row['Size']) is int and 0<row['Size']<=100_000_000,'invalid or duplicate receipt path')
        rid,attempt,batch=map(int,match.groups())
        need(batch<=4,'unsupported batch number')
        found[path]=(rid,attempt,batch)
    required={f'{rid}-1/batch-{batch}.json' for rid,count in RECEIPTS.items() for batch in range(1,count+1)}
    need(required<=found.keys(),'historical receipt missing')
    return [(f'maintenance-v1/runs/{path}',*found[path]) for path in sorted(found)]


def receipt_proofs(root,drive):
    proofs={}
    for rel,rid,attempt,batch in receipt_paths(drive):
        raw=drive.cmd('cat',r.REMOTE+rel);receipt=json.loads(raw)
        need(receipt['schema']=='m2d-hosted-migration-receipt/1' and receipt['run_id']==str(rid) and receipt['attempt']==str(attempt) and receipt['batch']==batch and receipt['deletion_authorized'] is False,'invalid receipt identity')
        pub=receipt['publication'];need(pub['status']=='published_verified','publication not verified')
        for item in receipt['newly_verified_originals']:
            i=item['artifact'];need(i['repo']==r.REPO,'receipt outside product')
            p=m.manifestfile(root,i);manifest=m.read_manifest(p)
            name=p.relative_to(root/'archive').as_posix()
            need(r.same_source(i,manifest['artifact']) and m.sha(p)==item['manifest_sha256']==pub['files_sha256'][name],'receipt manifest mismatch')
            proof={'kind':'hosted_receipt','receipt':rel,'receipt_sha256':m.sha_bytes(raw),'manifest_sha256':m.sha(p)}
            need(i['id'] not in proofs or proofs[i['id']]['manifest_sha256']==proof['manifest_sha256'],'conflicting receipt proof')
            proofs[i['id']]=proof
    return proofs

def is_explicit_receipt(name):
    return bool(re.search(r'(?:^|[-_.])(?:receipt|receipts|recibo|recibos)(?:[-_.]|$)', name, re.IGNORECASE))


VISUAL_FAMILIES = ('admin-hierarchy-browser', 'flow-layout-browser', 'keyboard-browser',
                   'mobile-browser', 'stone-browser', 'variant-fidelity')
# Site source, runtime resources and reviewed assets are never disposable evidence.
PROTECTED_PATH_PARTS = {
    'assets', 'review-assets', 'public', 'src', 'static', 'dist', 'build', 'fonts',
    'icons', 'images', 'branding', 'app', 'design-system', 'netlify', 'reference',
    '.github', 'scripts', 'tools', 'ops', 'architecture', 'config', 'data',
}


BROWSER_SCOPE = 'generated_browser_families_v1'
CONSOLIDATED_SCOPE = 'generated_consolidated_three_part_v1'
PART_COUNT = 3
PART_BYTES = 2_000_000_000
PART_ITEMS = 650
# Exact member paths observed in archived outputs of named historical test workflows.
BROWSER_OUTPUT_PATHS = {
    'stone-browser': {
        '01-skirting-off-mdf.png',
        '02-skirting-on-stone.png',
        '03-viewer-shared-scene.png',
        'result.json',
    },
    'mobile-browser': {
        'glass-occlusion-review/glass-all.png',
        'glass-occlusion-review/glass-module-02-off.png',
        'glass-occlusion-review/glass-module-05-off.png',
        'glass-occlusion-review/glass-modules-02-05-on.png',
        'glass-occlusion-review/test.json',
        'mobile-browser-review/home-hero-phone-1024.png',
        'mobile-browser-review/home-hero-phone-1366.png',
        'mobile-browser-review/home-hero-phone-390.png',
        'mobile-browser-review/home-hero-phone-516.png',
        'mobile-browser-review/home-hero-phone-geometry.json',
        'mobile-browser-review/mobile-interactions.png',
        'mobile-browser-review/result.json',
        'mobile-browser-review/stacked-pip.png',
        'mobile-browser-review/ui-theme-browser-review.json',
    },
    'summary-pricing': {
        'result.json',
        'summary-pricing.png',
    },
}

# Additional historical test output paths identified in archived manifests.
# Do not infer eligibility from an artifact family name alone.
ADDITIONAL_OUTPUT_PATHS = {
    'public-cutover': {'landing-mobile.png', 'viewer-desktop.png', 'viewer-mobile.png', 'landing-desktop.png'},
    'public-pages': {'landing-mobile.png', 'viewer-desktop.png', 'viewer-mobile.png', 'landing-desktop.png'},
    'admin-hierarchy-browser': {'admin-hierarchy.png', 'result.json'},
    'keyboard-browser': {
        'keyboard-browser-review/admin-password-reveal.png', 'keyboard-browser-review/result.json',
        'keyboard-browser-review/keyboard-stage-navigation.png', 'ux04-geometry-focus/result.json',
        'admin-password-reveal.png', 'keyboard-stage-navigation.png', 'result.json', 'keyboard-shortcuts.png',
        'keyboard-browser-review/failure-diagnostics.json', 'keyboard-browser-review/failure-local-fixture.png',
    },
    'exposed-sides': {
        'complete.png', 'full-side-forced.png', 'full-side-base.png', 'glassComplete.png', 'glassModule02off.png',
        'm02-side-base.png', 'left.png', 'm02-side-enabled.png', 'm07-side-base.png', 'm07-side-enabled.png',
        'mobile.png', 'module02off.png', 'module04off.png', 'module06off.png', 'range-side-base.png',
        'range-side-enabled.png', 'right.png', 'test.json', 'upper05.png', 'upper06.png', 'upper07.png',
    },
    'authorized-bootstrap': {
        'http-401.png', 'http-403.png', 'http-404.png', 'http-422.png', 'http-429.png', 'http-503.png',
        'invalid-v5.png', 'network-error.png', 'valid-v3.png', 'valid-v5.png',
    },
}

def additional_family(name, run_id):
    if not isinstance(name, str) or not isinstance(run_id, str) or not re.fullmatch(r'[1-9][0-9]*', run_id):
        return None
    return next((f for f in ADDITIONAL_OUTPUT_PATHS if name == f + '-' + run_id), None)

def additional_members(i, manifest):
    family = additional_family(i.get('name'), i.get('run_id'))
    members = manifest.get('members')
    if not family or not isinstance(members, list) or not members:
        return False
    paths = [member.get('path') if isinstance(member, dict) else None for member in members]
    return (all(isinstance(path, str) and path in ADDITIONAL_OUTPUT_PATHS[family] for path in paths)
            and len(set(paths)) == len(paths))

def consolidated_name(name, run_id):
    return bool(is_generated_review_name(name, run_id) or is_focus_name(name, run_id)
                or browser_family(name, run_id) or additional_family(name, run_id))


def browser_family(name, run_id):
    if not isinstance(name, str) or not isinstance(run_id, str) or not re.fullmatch(r'[1-9][0-9]*', run_id):
        return None
    return next((f for f in BROWSER_OUTPUT_PATHS if name == f + '-' + run_id), None)


def browser_members(i, manifest):
    family = browser_family(i.get('name'), i.get('run_id'))
    members = manifest.get('members')
    if not family or not isinstance(members, list) or not members:
        return False
    paths = [member.get('path') if isinstance(member, dict) else None for member in members]
    return (all(isinstance(path, str) and path in BROWSER_OUTPUT_PATHS[family] for path in paths)
            and len(set(paths)) == len(paths))


def is_generated_review_name(name, run_id):
    return (isinstance(name, str) and isinstance(run_id, str) and
            bool(re.fullmatch(r'current-asset-review-' + re.escape(run_id) + r'(?:-[1-9][0-9]*)?', name, re.I)))


def is_visual_name(name, run_id):
    if not isinstance(name, str) or not isinstance(run_id, str) or not re.fullmatch(r'[1-9][0-9]*', run_id):
        return False
    if consolidated_name(name, run_id):
        return True
    return any(re.fullmatch(re.escape(f) + r'(?:-[a-z0-9_]+)*-' + re.escape(run_id), name, re.I)
               for f in VISUAL_FAMILIES)


def visual_members(manifest):
    members = manifest.get('members')
    if not isinstance(members, list) or not members:
        return False
    for member in members:
        path = member.get('path') if isinstance(member, dict) else None
        if not isinstance(path, str) or not path or '\\' in path:
            return False
        p = pathlib.PurePosixPath(path)
        parts = {part.lower() for part in p.parts}
        if p.is_absolute() or '..' in p.parts or parts & PROTECTED_PATH_PARTS:
            return False
        if p.suffix.lower() not in {'.png', '.jpg', '.jpeg', '.webp'}:
            return False
        if any(is_explicit_receipt(part) for part in p.parts) or re.search(r'(?:^|[-_.])(logo|favicon|sprite|brand|icon)(?:[-_.]|$)', p.name, re.I):
            return False
    return True


def generated_review_members(manifest):
    # Restrict current-asset-review to the generated candidate-review tree.
    members = manifest.get('members')
    if not isinstance(members, list) or not members:
        return False
    roots = {'variants', 'approved-stone', 'approved-faucet', 'approved-range'}
    files = {'variant-manifest.json', 'intake.json', 'authoring-provenance.json'}
    for member in members:
        path = member.get('path') if isinstance(member, dict) else None
        if not isinstance(path, str) or not path or '\\' in path:
            return False
        p = pathlib.PurePosixPath(path)
        parts = {part.lower() for part in p.parts}
        if p.is_absolute() or '..' in p.parts or parts & PROTECTED_PATH_PARTS:
            return False
        if any(is_explicit_receipt(part) for part in p.parts) or re.search(r'(?:^|[-_.])(logo|favicon|sprite|brand|icon)(?:[-_.]|$)', p.name, re.I):
            return False
        if len(p.parts) == 1:
            if p.name not in files:
                return False
        elif p.parts[0] not in roots or p.suffix.lower() not in {'.png', '.jpg', '.jpeg', '.webp', '.json'}:
            return False
    return True


FOCUS_SCOPE = 'generated_visual_families_v1'


def is_focus_name(name, run_id):
    if not isinstance(name, str) or not isinstance(run_id, str) or not re.fullmatch(r'[1-9][0-9]*', run_id):
        return False
    return bool(re.fullmatch(r'variant-fidelity-' + re.escape(run_id) + r'(?:-[1-9][0-9]*)?', name)
                or re.fullmatch(r'flow-layout-browser-' + re.escape(run_id), name))


# Exact generated Admin V5 fixtures audited across five historical Flow Layout runs.
# Path alone is insufficient: changed bytes and partial fixture sets remain held.
FLOW_FIXTURE_PROOF = {
    'admin-authored-v5.json': ('72a6cfaa0f4fd07c14b070afd307ce54fcae69c0c51f24094973f519de506d51', 27076),
    'admin-authored-v5-rules.json': ('c37a724fe923531529a2747e9eada679c042ecc737ea523f4c0f985ef6d5105b', 27585),
    'admin-authored-v5-hierarchy.json': ('c490170b715c0b3568c4ab9831082e23849ba3fd949373b7506167b453724c9f', 27140),
}


def focus_members(i, manifest):
    # Only generated outputs with known layouts. Unknown or mixed members stay held.
    members = manifest.get('members')
    if not is_focus_name(i.get('name'), i.get('run_id')) or not isinstance(members, list) or not members:
        return False
    variant = i['name'].startswith('variant-fidelity-')
    fixtures = {}
    for member in members:
        if not isinstance(member, dict):
            return False
        path = member.get('path')
        if isinstance(path, str) and path in FLOW_FIXTURE_PROOF:
            if variant or path in fixtures:
                return False
            fixtures[path] = (member.get('sha256'), member.get('size'))
    if fixtures and fixtures != FLOW_FIXTURE_PROOF:
        return False
    for member in members:
        path = member.get('path') if isinstance(member, dict) else None
        if not isinstance(path, str) or not path or '\\' in path:
            return False
        p = pathlib.PurePosixPath(path)
        if p.is_absolute() or '..' in p.parts or {s.lower() for s in p.parts} & PROTECTED_PATH_PARTS:
            return False
        if any(is_explicit_receipt(s) for s in p.parts) or re.search(r'(?:^|[-_.])(logo|favicon|sprite|brand|icon)(?:[-_.]|$)', p.name, re.I):
            return False
        parts = p.parts
        if variant:
            valid = (path == 'manifest.json' or
                     (len(parts) == 2 and parts[0] == 'rendered' and
                      (p.suffix.lower() == '.png' or parts[1] == 'summary.json')))
        else:
            valid = (path in fixtures or
                     path in ('config-painted-backdrop.json.gz', 'result.json', 'visual-captures.json') or
                     (len(parts) == 1 and p.suffix.lower() == '.png') or
                     (len(parts) == 2 and parts[0] in ('flow-layout-review', 'buyer-v5-review') and
                      (p.suffix.lower() == '.png' or parts[1] in ('result.json', 'visual-captures.json'))))
        if not valid:
            return False
    return True


def eligible_members(i, manifest):
    if additional_family(i.get('name'), i.get('run_id')):
        return additional_members(i, manifest)
    if browser_family(i.get('name'), i.get('run_id')):
        return browser_members(i, manifest)
    if is_focus_name(i.get('name'), i.get('run_id')):
        return focus_members(i, manifest)
    if is_generated_review_name(i['name'], i['run_id']):
        return generated_review_members(manifest)
    return visual_members(manifest)


def hold_reason(i,row,state,stalled,index,cutoff):
    if is_explicit_receipt(i['name']):return 'explicit_receipt'
    if date(i['created_at'])>=cutoff:return 'recent'
    if not is_generated_review_name(i['name'], i['run_id']) and not is_focus_name(i['name'], i['run_id']) and not re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]*-'+re.escape(i['run_id']),i['name']):return 'nonconventional_name'
    if not is_visual_name(i['name'], i['run_id']):return 'outside_visual_scope'
    for snap in state.values():
        if i['head_sha'] in snap['branches'].values() or any(i['head_branch']==p[1] or i['head_sha']==p[2] for p in snap['open_prs']):return 'current_head_or_open_pr'
    if i['run_id'] in stalled or any(i['head_sha']==x['head_sha'] for x in stalled.values()):return 'stalled_incident_overlap'
    if getattr(index, 'allow_commit_metadata', False) and classify_commit_metadata(i, index) == 'commit_metadata_only':
        return None
    if is_generated_review_name(i['name'], i['run_id']):
        return 'operational_or_unclear_reference' if index.generated_blockers(i) else None
    if is_focus_name(i['name'], i['run_id']) or browser_family(i['name'], i['run_id']) or additional_family(i['name'], i['run_id']):
        return 'operational_or_unclear_reference' if index.scoped_visual_blockers(i) else None
    return index.classify(i)

def prepare(root,drive,api):
    start=dt.datetime.now(dt.timezone.utc);cutoff=start-dt.timedelta(days=HISTORY_DAYS)
    r.emit('review_refs_start')
    state=refs();r.emit('review_quiet_start');stalled=quiet()
    r.emit('review_inventory_start')
    declared,rows,complete,diagnostic=r.audit_inventory(api)
    r.emit('review_inventory_result',**diagnostic)
    need(complete,'incomplete inventory')
    todo,archived,unsupported=r.candidates(root,rows)
    r.emit('review_archive_coverage',unarchived=len(todo),unsupported=unsupported)
    need(not unsupported,'unsupported live identity')
    unarchived={i['id'] for i in todo}
    live=[(r.identity(a),a) for a in rows if not a.get('expired')]
    r.emit('inventory',count=len(live),bytes=sum(i['bytes'] for i,_ in live))
    index=r.private_call(scan,root,state,[i for i,_ in live])
    r.emit('references_scanned',branches=sum(len(x['branches']) for x in state.values()))
    proofs=r.private_call(receipt_proofs,root,drive)
    r.emit('hosted_proofs',count=len(proofs))
    aliases={}
    # Receipt-backed source equivalence is valid only with identical digest, size
    # and exact member map; never use a bare historical manifest as proof.
    for aid in proofs:
        p=m.manifestfile(root,{'repo':r.REPO,'id':aid})
        manifest=m.read_manifest(p);i=manifest['artifact']
        aliases.setdefault((i['sha256'],i['bytes']),[]).append((manifest,aid))
    candidates=[];held=[];held_totals=collections.Counter();held_bytes=collections.Counter()
    for i,a in sorted(live,key=lambda x:(-x[0]['bytes'],int(x[0]['id']))):
        reason=hold_reason(i,a,state,stalled,index,cutoff)
        if i['id'] in unarchived:
            reason='not_archived'
            held.append({'artifact':i,'reason':reason,'references':index.proof(i)})
            held_totals[reason]+=1;held_bytes[reason]+=i['bytes'];continue
        p=m.manifestfile(root,i);manifest=m.read_manifest(p)
        need(manifest['restore_scope']==RESTORE_SCOPE and r.same_source(i,manifest['artifact']),'unexpected restore contract')
        if not reason and not eligible_members(i, manifest):reason='protected_or_mixed_members'
        proof=proofs.get(i['id'])
        if not reason and not proof:
            for other,aid in aliases.get((i['sha256'],i['bytes']),[]):
                if member_map(other)==member_map(manifest):
                    proof={'kind':'receipt_digest_alias','receipt_artifact_id':aid,'source':proofs[aid]}
                    break
        # Do not claim a historical manifest is original-byte proof. Report the
        # exact still-unproven set; a separate read-only verification pass can
        # download only these distinct originals before a deletion plan.
        if not reason and not proof:
            proof={'kind':'source_zip_recheck'}
        if reason:
            held.append({'artifact':i,'reason':reason,'references':index.proof(i)})
            held_totals[reason]+=1;held_bytes[reason]+=i['bytes'];continue
        candidates.append({'artifact':i,'manifest_sha256':m.sha(p),'source_proof':proof,'references':index.proof(i),'run_state':'requires_fresh_completed_automatic_run_check'})
    r.emit('review_final_guard_start')
    final_total,final_rows,final_complete,diagnostic=r.audit_inventory(api)
    r.emit('review_final_inventory',**diagnostic)
    need(final_complete and final_total==declared and
         {a['id']:a for a in final_rows}=={a['id']:a for a in rows},
         'inventory changed while preparing plan')
    need(refs()==state and quiet()==stalled,'state changed while preparing plan')
    total=sum(i['bytes'] for i,_ in live);size=sum(x['artifact']['bytes'] for x in candidates)
    plan={'schema':SCHEMA,'state':'review_only','deletion_authorized':False,'repo':r.REPO,
          'main_sha':os.environ['GITHUB_SHA'],'created_at':start.isoformat(),'refs':state,'stalled_incidents':stalled,
          'inventory_complete':True,'live_count':len(live),'live_bytes':total,
          'inventory_sha256':m.sha_bytes(m.canonical([i for i,_ in sorted(live,key=lambda x:int(x[0]['id']))])),
          'candidate_count':len(candidates),'candidate_bytes':size,'held_count':len(held),'held_bytes':dict(held_bytes),
          'held_reasons':dict(held_totals),'candidates':candidates,'held':held,
          'limitations':['Review candidates only; completed automatic run, current source identity and fresh remote proof must be checked before DELETE.',
                         'External, implicit and binary consumers and original ZIP envelope requirements need owner review.',
                         'Sources without a hosted receipt require original ZIP verification before deletion.']}
    return plan

def active_heads():
    own = str(os.environ['GITHUB_RUN_ID'])
    active = {}
    for repo in REPOS:
        for status in ('queued', 'in_progress', 'requested', 'waiting', 'pending'):
            data = gh(repo, 'actions/runs?status=' + status + '&per_page=100')
            need(data['total_count'] == len(data['workflow_runs']), 'incomplete run listing')
            for run in data['workflow_runs']:
                if repo == r.REPO and str(run['id']) == own:
                    continue
                need(re.fullmatch(r'[0-9a-f]{40}', run['head_sha']), 'invalid active head')
                active[repo + ':' + str(run['id'])] = {'head_sha': run['head_sha']}
    return active


def scoped_inventory(api, focus=False, browser_scope=False, consolidated=False):
    # Artifact pagination can change while unrelated CI runs publish outputs.
    # A partial listing is safe for discovery only. Every selected ID is
    # independently fetched and pinned before publication and before DELETE.
    found = {}
    for page in range(1, 501):
        data = api.page(page, 100)
        rows = data['artifacts']
        need(isinstance(rows, list) and len(rows) <= 100, 'invalid inventory page')
        for row in rows:
            if row.get('expired'):
                continue
            name = row.get('name', '')
            prefixes = (tuple(f + '-' for f in (*BROWSER_OUTPUT_PATHS, *ADDITIONAL_OUTPUT_PATHS, 'variant-fidelity', 'flow-layout-browser', 'current-asset-review')) if consolidated else
                        tuple(f + '-' for f in BROWSER_OUTPUT_PATHS) if browser_scope else
                        ('variant-fidelity-', 'flow-layout-browser-') if focus else ('current-asset-review-',))
            if not name.startswith(prefixes):
                continue
            i = r.identity(row)
            matches = (consolidated_name(i['name'], i['run_id']) if consolidated else
                       browser_family(i['name'], i['run_id']) if browser_scope else
                       is_focus_name(i['name'], i['run_id']) if focus else is_generated_review_name(i['name'], i['run_id']))
            if not matches:
                continue
            if i['id'] in found:
                need(r.same_source(found[i['id']], i), 'conflicting source identity')
            found[i['id']] = i
        if len(rows) < 100:
            return list(found.values())
    raise RuntimeError('inventory page limit')


def hydrate_generated(root, drive, selected):
    drive.identity()
    remote = drive.inventory()
    base = root / 'archive'
    base.mkdir(parents=True, exist_ok=True)
    paths = sorted({m.manifestfile(root, i).relative_to(base).as_posix() for i in selected})
    paths = [p for p in paths if p in remote]
    need(paths and all(m.valid_archive_rel(p) and remote[p] > 0 for p in paths), 'invalid manifest inventory')
    for batch in m.publish_batches([(base / p, p, '', remote[p]) for p in paths]):
        drive.readback_batch(base, [x[1] for x in batch])
        for path, rel, _, size in batch:
            need(path.is_file() and not path.is_symlink() and path.stat().st_size == size,
                 'manifest size mismatch')
            manifest = m.read_manifest(path)
            need(m.manifestfile(root, manifest['artifact']) == path, 'manifest path mismatch')
            need(all('packs/' + x['pack'] + '.zip' in remote for x in manifest['members']),
                 'archive pack missing')
    return len(paths), sum(remote[p] for p in paths)


def partition_three(candidates):
    """Select largest safe candidates first; balance count while respecting byte caps."""
    parts = [{'part': n, 'ids': [], 'bytes': 0} for n in range(1, PART_COUNT + 1)]
    selected, overflow = [], []
    for item in sorted(candidates, key=lambda x: (-x['artifact']['bytes'], int(x['artifact']['id']))):
        i = item['artifact']
        need(type(i['bytes']) is int and i['bytes'] > 0, 'invalid candidate size')
        choices = [p for p in parts if len(p['ids']) < PART_ITEMS and p['bytes'] + i['bytes'] <= PART_BYTES]
        if not choices:
            overflow.append(item)
            continue
        part = min(choices, key=lambda p: (len(p['ids']), p['bytes'], p['part']))
        part['ids'].append(i['id'])
        part['bytes'] += i['bytes']
        selected.append(item)
    return selected, overflow, parts

DUPLICATE_POLICY = 'exact-members-retained-v1'


def select_duplicate_candidates(root, selected, candidates):
    """Keep at least one live original per exact member map."""
    groups = collections.defaultdict(list)
    for artifact in selected:
        path = m.manifestfile(root, artifact)
        if not path.exists():
            continue
        manifest = m.read_manifest(path)
        need(r.same_source(artifact, manifest['artifact']) and manifest['restore_scope'] == RESTORE_SCOPE,
             'unexpected retained manifest')
        if eligible_members(artifact, manifest):
            key = tuple(sorted(member_map(manifest).items()))
            groups[key].append((artifact, m.sha(path)))
    by_id = {item['artifact']['id']: item for item in candidates}
    chosen, rejected = [], []
    for group in groups.values():
        survivor = min(group, key=lambda pair: (pair[0]['id'] in by_id, int(pair[0]['id'])))
        for artifact, _ in group:
            item = by_id.pop(artifact['id'], None)
            if item is None:
                continue
            if artifact['id'] == survivor[0]['id']:
                rejected.append(item)
            else:
                chosen.append({**item, 'retained_artifact': survivor[0], 'retained_manifest_sha256': survivor[1]})
    rejected.extend(by_id.values())
    return chosen, rejected


def prepare_generated(root, drive, api, selected, focus=False, browser_scope=False, consolidated=False, duplicate=False):
    start = dt.datetime.now(dt.timezone.utc)
    cutoff = start - dt.timedelta(days=HISTORY_DAYS)
    state = refs()
    active = active_heads()
    r.emit('scoped_inventory', count=len(selected), bytes=sum(i['bytes'] for i in selected),
           global_inventory_complete=False)
    index = r.private_call(scan, root, state, selected)
    index.allow_commit_metadata = duplicate
    candidates, held = [], []
    reasons, held_bytes = collections.Counter(), collections.Counter()
    blockers = collections.Counter()
    for i in sorted(selected, key=lambda x: (-x['bytes'], int(x['id']))):
        reason = hold_reason(i, None, state, active, index, cutoff)
        p = m.manifestfile(root, i)
        if not p.exists():
            reason = 'not_archived'
        else:
            manifest = m.read_manifest(p)
            need(r.same_source(i, manifest['artifact']) and manifest['restore_scope'] == RESTORE_SCOPE,
                 'unexpected restore contract')
            members_ok = (eligible_members(i, manifest) if consolidated else
                          browser_members(i, manifest) if browser_scope else
                          focus_members(i, manifest) if focus else generated_review_members(manifest))
            if not reason and not members_ok:
                reason = 'protected_or_mixed_members'
        if reason:
            if reason == 'operational_or_unclear_reference':
                blockers.update(index.generated_blockers(i) if is_generated_review_name(i['name'], i['run_id']) else index.scoped_visual_blockers(i))
            held.append({'artifact': i, 'reason': reason, 'references': index.proof(i)})
            reasons[reason] += 1
            held_bytes[reason] += i['bytes']
        else:
            candidates.append({'artifact': i, 'manifest_sha256': m.sha(p),
                               'source_proof': {'kind': 'source_zip_recheck'},
                               'references': index.proof(i),
                               'run_state': 'requires_fresh_completed_automatic_run_check'})
    if duplicate:
        need(consolidated, 'duplicate scope requires consolidated inventory')
        candidates, rejected = select_duplicate_candidates(root, selected, candidates)
        for item in rejected:
            i = item['artifact']
            held.append({'artifact': i, 'reason': 'no_retained_duplicate', 'references': item['references']})
            reasons['no_retained_duplicate'] += 1
            held_bytes['no_retained_duplicate'] += i['bytes']
    parts = None
    if consolidated:
        candidates, overflow, parts = partition_three(candidates)
        for item in overflow:
            i = item['artifact']
            held.append({'artifact': i, 'reason': 'three_part_capacity', 'references': item['references']})
            reasons['three_part_capacity'] += 1
            held_bytes['three_part_capacity'] += i['bytes']
    # Verify only the exact candidate IDs, independent of unrelated new uploads.
    for item in candidates:
        i = item['artifact']
        status, _, raw = api.get('/' + i['id'])
        need(status == 200 and r.same_source(i, r.identity(json.loads(raw))), 'artifact identity changed')
    need(refs() == state, 'references changed before execution')
    return {'schema': SCHEMA, 'scope': CONSOLIDATED_SCOPE if consolidated else BROWSER_SCOPE if browser_scope else FOCUS_SCOPE if focus else 'generated_current_asset_review_v1',
            'state': 'review_only', 'deletion_authorized': False, 'repo': r.REPO,
            'main_sha': os.environ['GITHUB_SHA'], 'created_at': start.isoformat(),
            'refs': state, 'stalled_incidents': active, 'inventory_complete': False,
            'scope_verified': True, 'live_count': len(selected),
            'live_bytes': sum(i['bytes'] for i in selected),
            'candidate_count': len(candidates),
            'candidate_bytes': sum(x['artifact']['bytes'] for x in candidates),
            'held_count': len(held), 'held_bytes': dict(held_bytes), 'held_reasons': dict(reasons),
            'reference_blockers': dict(blockers), 'candidates': candidates, 'held': held,
            **({'parts': parts} if consolidated else {}),
            **({'duplicate_policy': DUPLICATE_POLICY} if duplicate else {}),
            'limitations': ['Discovery may omit concurrently published artifacts. Each candidate is independently checked.',
                            'Original ZIP and all member bytes must be verified against Drive before DELETE.',
                            'Site files and receipts remain protected.']}


READ_FAILURE_CODES = {
    **{'read-only git ' + op + ' failed': 'git_' + op.replace('-', '_')
       for op in ('init', 'remote', 'fetch', 'cat-file', 'grep', 'show', 'unknown')},
    **{'github read http ' + str(code): 'github_http_' + str(code)
       for code in (301, 302, 307, 308, 401, 403, 404, 429, 500, 502, 503, 504)},
    'github read transport failure': 'github_transport',
}


def public_failure_code(exc):
    """Return only fixed codes; never expose exception text or configuration."""
    message = str(exc).lower()
    if message in READ_FAILURE_CODES:
        return READ_FAILURE_CODES[message]
    if 'invalid_grant' in message or 'token expired' in message or 'unauthenticated' in message:
        return 'drive_auth'
    if 'quota' in message or 'rate limit' in message or 'ratelimit' in message:
        return 'quota_or_rate'
    if 'sentinel mismatch' in message:
        return 'drive_identity'
    if 'dedicated drive' in message or 'pilot folder' in message or 'root folder id' in message:
        return 'drive_configuration'
    if 'timeout' in message or 'connection' in message or '503' in message:
        return 'transport'
    if 'sha mismatch' in message or 'hash mismatch' in message:
        return 'archive_integrity'
    return 'unclassified'



# Public summaries use a fixed list of established workflow families. Unknown
# names remain aggregated; individual artifact identities stay in the private plan.
SUMMARY_FAMILIES = (
    'current-asset-review', 'variant-fidelity', 'mobile-browser',
    'flow-layout-browser', 'summary-pricing', 'stone-browser',
    'public-cutover', 'keyboard-browser', 'admin-hierarchy-browser',
    'public-pages', 'exposed-sides', 'authorized-bootstrap', 'tst-001-workflow-inventory', 'branch-hygiene',
)
def family_summary(plan):
    result = {}
    for status, entries in (('candidate', plan['candidates']), ('held', plan['held'])):
        for entry in entries:
            i = entry['artifact']
            name = i['name'].lower()
            if re.search(r'(?:^|[-_.])(?:receipt|receipts|recibo|recibos)(?:[-_.]|$)', name):
                family = 'explicit-receipt'
            else:
                family = next((f for f in SUMMARY_FAMILIES
                               if name == f or name.startswith(f + '-')), 'other')
            reason = 'candidate' if status == 'candidate' else entry['reason']
            rows = result.setdefault(family, {})
            row = rows.setdefault(reason, {'count': 0, 'bytes': 0})
            row['count'] += 1
            row['bytes'] += i['bytes']
    return result


def main():
    p=argparse.ArgumentParser();p.add_argument('--store',required=True,type=P);args=p.parse_args()
    root=args.store;root.mkdir(parents=True,exist_ok=True)
    need(os.environ.get('GITHUB_REPOSITORY')==r.REPO and os.environ.get('GITHUB_REF')=='refs/heads/main','wrong ref')
    rid=os.environ['GITHUB_RUN_ID'];attempt=os.environ['GITHUB_RUN_ATTEMPT']
    need(re.fullmatch(r'[1-9][0-9]*',rid) and re.fullmatch(r'[1-9][0-9]*',attempt),'invalid run identity')
    api=r.ReadOnlyAPI(os.environ['GH_TOKEN'],time.time()+r.WORK_SECONDS)
    stage='preflight_inventory'
    try:
        scope = os.environ.get('REVIEW_SCOPE', 'current')
        need(scope in ('current', 'variant-flow', 'browser-large', 'consolidated-three', 'duplicates-three'), 'invalid review scope')
        focus = scope == 'variant-flow'
        browser_scope = scope == 'browser-large'
        duplicate = scope == 'duplicates-three'
        consolidated = scope in ('consolidated-three', 'duplicates-three')
        selected = scoped_inventory(api, focus, browser_scope, consolidated)
        need(selected, 'no generated review artifacts found')
        r.emit('scoped_preflight', count=len(selected))
        stage='discover_folder'
        r.emit('drive_discovery_start')
        m.FOLDER=r.private_call(r.discover_folder,P(os.environ['RCLONE_CONFIG']))
        stage='drive_initialization'
        drive=m.Drive(r.REMOTE)
        stage='archive_hydration'
        r.emit('manifest_readback_start')
        n,size=r.private_call(hydrate_generated,root,drive,selected)
        r.emit('manifests_read',manifests=n,manifest_bytes=size)
        stage='review_preparation'
        plan=prepare_generated(root,drive,api,selected,focus,browser_scope,consolidated,duplicate)
        raw=m.canonical(plan);digest=m.sha_bytes(raw)
        dest=f'maintenance-v1/cleanup-plans/{rid}-{attempt}-{digest}.json'
        def publish():
            path=root/'cleanup-review.json';m.atomic(path,raw)
            need(drive.used()+len(raw)+1000000<=m.CAP,'plan quota')
            drive.cmd('copyto',str(path),r.REMOTE+dest,'--immutable','--checksum')
            need(m.sha_bytes(drive.cmd('cat',r.REMOTE+dest))==digest,'plan readback mismatch')
        stage='plan_publication'
        r.private_call(publish)
        r.emit('prepared_review',plan_sha256=digest,live_count=plan['live_count'],live_bytes=plan['live_bytes'],
               candidate_count=plan['candidate_count'],candidate_bytes=plan['candidate_bytes'],held_count=plan['held_count'],
               held_bytes=plan['held_bytes'],held_reasons=plan['held_reasons'],
               reference_blockers=plan.get('reference_blockers',{}),deletion_authorized=False)
        r.emit('review_family_summary',families=family_summary(plan))
        if consolidated:
            r.emit('review_three_parts', parts=[{'part': p['part'], 'count': len(p['ids']), 'bytes': p['bytes']} for p in plan['parts']])
    except Exception as e:
        r.emit('stopped',stage_failed=stage,code=public_failure_code(e),error_type=type(e).__name__)
        return 1
    finally:api.close()
    return 0

if __name__=='__main__':sys.exit(main())

