"""Advisory execution view over normalized objectives; no state or gate writes.

Source adapters preserve source authority. Grouping is affinity, not readiness,
proof applicability or a command to integrate. No fixed backlog denominator.
"""
from collections import defaultdict
import hashlib
import json
import re

AXES = ('reconciliation','development','main','technicalValidation','approvalPublication')
SETTLED = {'done','not_applicable'}
TOKEN = re.compile(r'\b[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\d+[A-Z]?\b')

def _tokens(values):
    return {t for v in values if isinstance(v,str) for t in TOKEN.findall(v)}

def _identity(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False,
                                     separators=(',',':')).encode('utf-8')).hexdigest()

def register_items(observation, edges):
    """Adapter for v0.9; retain status claims and exact source references."""
    result = []
    refs = observation['sourceBlobs']
    for entry in observation['entries']:
        ident = entry['id']
        bundles = [b for b in observation.get('bundles',[])
                   if ident in _tokens(b.get('contract',[]))]
        links = [e for e in edges if ident in (e['from'],e['to'])]
        result.append({
            'id':ident, 'source':{'adapter':'plan-v0.9','registerBlob':refs.get('register'),
                                  'planBlob':refs.get('plan'),'ref':observation['refs']['development']},
            'intent':entry.get('title'),
            'acceptance':[c for s in observation.get('plan_sections',{}).get(ident,[])
                          for c in s.get('criteria',[])],
            'claims':{a:entry.get(a,'unknown') for a in AXES},'axes':AXES,
            'nextAction':entry.get('nextAction'),
            'priority':entry.get('priority'),
            'evidence':entry.get('evidence',[]),
            'dependencies':[e['to'] for e in links if e['from']==ident and e['type']=='requires'],
            'dependencyHints':observation.get('plan_hints',{}).get(ident,[]),
            'relations':links,
            'contracts':sorted({c for b in bundles for c in b.get('contract',[])}),
            'consumers':sorted({c for b in bundles for c in b.get('consumer',[])}),
            'gates':sorted({b['id'] for b in bundles}),
        })
    return result

def issue_items(issues):
    """Adapter for a supplied GitHub issue-list export, not a live query.

    Closed issue is not DoD. Body is verbatim intent/acceptance source, not
    parsed assertions; PRs are excluded. No secondary canonical backlog.
    """
    if not isinstance(issues,list):
        raise ValueError('issue export must be a JSON array')
    result = []
    for issue in issues:
        if not isinstance(issue,dict):
            raise ValueError('invalid issue row')
        if 'pull_request' in issue:
            continue
        url=issue.get('html_url')
        number=issue.get('number')
        if (not isinstance(url,str) or not isinstance(number,int) or isinstance(number,bool)
                or number<1 or not re.fullmatch(r'https://github\.com/[^/]+/[^/]+/issues/'+str(number),url)
                or not isinstance(issue.get('title'),str) or not issue['title'].strip()):
            raise ValueError('issue export lacks unambiguous source identity')
        result.append({'id':url,'source':{'adapter':'github-issue-export','url':url,
                                           'exportRowSha256':_identity(issue),'state':issue.get('state')},
                       'intent':issue['title'],'acceptance':[],
                       'sourceText':issue.get('body'),'claims':{'reconciliation':'unknown'},'axes':('reconciliation',),
                       'nextAction':'Review source intent, acceptance and affected contracts; issue state alone is not proof.',
                       'evidence':[],'dependencies':[],'dependencyHints':[],'relations':[],
                       'contracts':[],'consumers':[],'gates':[]})
    return result

def _evidence_key(row):
    if not isinstance(row,dict) or not row.get('source') or not row.get('sha'):
        return None
    # Same cited source and identity may be relevant across IDs; different
    # assertions remain separate and must be reviewed by the agent.
    return _identity([row['source'],row['sha']])

def execution_view(items, receipts=()):
    """Generic aggregation; unknown is never inferred to be not applicable."""
    by_id={}
    refs=defaultdict(list)
    affinities=defaultdict(set)
    for item in items:
        ident=item['id']
        if not isinstance(ident,str) or not ident or ident in by_id:
            raise ValueError('invalid or duplicate objective identity')
        by_id[ident]=item
        for ev in item.get('evidence',[]):
            key=_evidence_key(ev)
            if key: refs[key].append((ident,ev))
        for field in ('contracts','consumers','gates'):
            for value in item.get(field,[]):
                affinities[(field,value)].add(ident)
    for key, rows in refs.items():
        for ident,_ in rows:
            affinities[('evidence_reference',key)].add(ident)
    for receipt in receipts:
        if receipt.get('status') in ('declared_scope_unchanged','exact_ref_matches'):
            for ident in receipt.get('objectives',[]):
                if ident in by_id:
                    affinities[('declared_receipt',str(receipt.get('id')))].add(ident)
    rows=[]
    for ident,item in by_id.items():
        claims=item.get('claims',{})
        unsettled={k:claims.get(k,'unknown') for k in item.get('axes',claims.keys())
                   if claims.get(k,'unknown') not in SETTLED}
        pending=[d for d in item.get('dependencies',[]) if d not in by_id
                 or any(by_id[d].get('claims',{}).get(a,'unknown') not in SETTLED
                        for a in by_id[d].get('axes',by_id[d].get('claims',{}).keys()))]
        # Order is not a recommendation; remaining axis count is not work size.
        profile=('no_open_registered_axes' if not unsettled else
                 'reconcile_first' if claims.get('reconciliation') in ('unknown','unreviewed',None) else
                 'review_remaining_obligations')
        item_refs=sorted({_evidence_key(e) for e in item.get('evidence',[]) if _evidence_key(e)})
        rows.append({'id':ident,'intent':item.get('intent'),'source':item.get('source'),
                     'registeredAxes':claims,'unsettledAxes':unsettled,
                     'closureProfile':profile,'nextAction':item.get('nextAction'),
                     'acceptanceExcerpts':item.get('acceptance',[]),
                     'assertedDependenciesPending':sorted(set(pending)),
                     'dependencyHints':item.get('dependencyHints',[]),
                     'sourceText':item.get('sourceText'),
                     'gates':item.get('gates',[]),'consumers':item.get('consumers',[]),
                     'contracts':item.get('contracts',[]),'evidenceReferences':item_refs,
                     'receipts':[r for r in receipts if ident in r.get('objectives',[])],
                     'relatedAssertions':item.get('relations',[]),
                     'effort':'unknown; agent estimates implementation and validation, not axis count'})
    active={r['id'] for r in rows if r['unsettledAxes']}
    relations={}
    for item in items:
        for link in item.get('relations',[]):
            a,b=link.get('from'),link.get('to')
            if a in by_id and b in by_id and a!=b:
                pair=tuple(sorted((a,b)))
                relations.setdefault(pair,[]).append(link)
    groups=[]
    for (kind,value),members in sorted(affinities.items()):
        targets=sorted(members & active)
        if len(members)>1 and targets:
            groups.append({'basis':kind,'reference':value,'members':sorted(members),
                           'openMembers':targets,'agentReview':
                           'Check shared intent, missing acceptance, risk, rollback, dependencies and authority before grouping.'})
    for pair,links in sorted(relations.items()):
        if not active.intersection(pair):
            continue
        kinds=sorted({link['type'] for link in links})
        groups.append({'basis':'asserted_relation','reference':','.join(kinds),'members':list(pair),
                       'openMembers':sorted(active.intersection(pair)),
                       'agentReview':'Explicit agent assertion, not an inferred hard dependency. Check conflicts, ordering and authority; do not group incompatible work.'})
    return {'total':len(rows),'objectives':rows,'affinityGroups':groups,
            'evidenceIndex':{key:{'source':pairs[0][1]['source'],'sha':pairs[0][1]['sha'],
                                   'assertions':[{'id':ident,'record':ev} for ident,ev in pairs],
                                   'applicability':'unknown unless independently scoped'}
                             for key,pairs in sorted(refs.items())},
            'authority':'advisory; no semantic closure, gate waiver or execution approval'}

def arc_view(matrix, tree):
    """Existing ARC source pins, not a second register or proof of execution."""
    if not matrix:
        return []
    if matrix.get('schema')!='PlanV09ArcObligationMatrix/1':
        raise ValueError('unsupported ARC matrix schema')
    rows=[]
    for item in matrix.get('entries',[]):
        # Follow declared path/blob pairs throughout the existing row, including
        # consumer obligations; a scope-only description is not a broken pin.
        def collect(value):
            if isinstance(value,dict):
                if isinstance(value.get('path'),str) and isinstance(value.get('blobSha'),str):
                    yield value
                for nested in value.values(): yield from collect(nested)
            elif isinstance(value,list):
                for nested in value: yield from collect(nested)
        pins=list(collect(item))
        mismatches=sorted({p['path'] for p in pins
                           if (tree.get(p['path']) or [None,None,None])[2]!=p['blobSha']})
        rows.append({'id':item['id'],'stateClaim':item.get('state'),'gap':item.get('gap'),
                     'next':item.get('next'),'pinStatus':'changed_or_missing' if mismatches else
                     'declared_pins_match' if pins else 'unknown',
                     'mismatches':mismatches,'paths':sorted({p['path'] for p in pins if p.get('path')}),
                     'authority':'source mapping only; not gate execution or scope completeness'})
    return rows

def fragmentation(history):
    """Advisory on supplied PR metadata. Explicit objective IDs or exact title tokens.

    No inference from temporal proximity alone; no suggested PR-size gate.
    """
    if not isinstance(history,list):
        raise ValueError('PR history must be a JSON array')
    groups=defaultdict(list)
    seen=set()
    for row in history:
        if not isinstance(row,dict) or not isinstance(row.get('number'),int) or row['number'] in seen:
            raise ValueError('invalid or duplicate PR history identity')
        seen.add(row['number'])
        title=row.get('title') or ''
        if not isinstance(title,str):
            raise ValueError('invalid PR title')
        ids={i.upper() for i in row.get('objectives',[]) if isinstance(i,str)}|_tokens([title.upper()])
        category='documentation' if re.match(r'^docs(?:\(|:)',title,re.I) else 'test' if re.match(r'^test(?:\(|:)',title,re.I) else 'other'
        for ident in ids:
            groups[ident].append((row,category))
    findings=[]
    for ident,entries in sorted(groups.items()):
        entries.sort(key=lambda pair:pair[0]['number'])
        tests=[r['number'] for r,k in entries if k=='test']
        docs=[r['number'] for r,k in entries if k=='documentation']
        if len(tests)<2 or len(docs)<2:
            continue
        paths=defaultdict(list)
        for row,_ in entries:
            for path in set(row.get('paths',[])):
                paths[path].append(row['number'])
        findings.append({'objective':ident,'testPRs':tests,'documentationPRs':docs,
                         'sharedPaths':{p:v for p,v in sorted(paths.items()) if len(v)>1},
                         'potentialPairs':[[a[0]['number'],b[0]['number']] for a,b in zip(entries,entries[1:])
                                           if a[1]=='test' and b[1]=='documentation'],
                         'reason':'Repeated test/documentation slices with same objective; inspect whether one coherent package preserves assertions and rollback.',
                         'authority':'supplied metadata; not authenticated, not measured time or automatic grouping'})
    return findings
