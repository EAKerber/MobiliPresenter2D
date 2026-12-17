#!/usr/bin/env python3
"""Apply one bounded batch of the pinned, user-authorized cleanup review."""
import argparse
import collections
import datetime as dt
import http.client
import json
import os
import pathlib
import re
import subprocess
import tempfile
import time

import cleanup_review as c
import m2d_evidence_migrate as m
import runner as r

PLAN_SHA = '853452612aa71fa99e88d30869c761f9793d981f7fb16d1cdc9eaa66157b36e1'
PLAN_PATH = 'maintenance-v1/cleanup-plans/49951891457-1-' + PLAN_SHA + '.json'
COUNT = 3187
BATCH = 100
AUTO_EVENTS = {'push', 'pull_request', 'pull_request_target', 'schedule',
               'workflow_run', 'merge_group'}


class ApplyAPI(r.ReadOnlyAPI):
    """Only the pinned repository's run/ref reads and one artifact DELETE."""
    def request_scoped(self, method, suffix):
        allowed = ((method == 'GET' and re.fullmatch(r'/actions/runs/[1-9][0-9]*|/git/ref/heads/main', suffix))
                   or (method == 'DELETE' and re.fullmatch(r'/actions/artifacts/[1-9][0-9]*', suffix)))
        c.need(allowed, 'forbidden apply endpoint')
        self.budget()
        if self.clock() - self.last >= 15:
            self.close()
        self.last = self.clock()
        self.starts.append(self.last)
        if self.conn is None:
            self.conn = http.client.HTTPSConnection('api.github.com', timeout=45)
        try:
            self.conn.request(method, '/repos/' + r.REPO + suffix, headers={
                'Authorization': 'Bearer ' + self.token,
                'Accept': 'application/vnd.github+json',
                'X-GitHub-Api-Version': '2022-11-28',
                'User-Agent': 'M2D-evidence-cleanup'})
            response = self.conn.getresponse()
            headers = {k.lower(): v for k, v in response.getheaders()}
            data = response.read()
            status = response.status
            if response.will_close:
                self.close()
        except (OSError, http.client.HTTPException):
            self.close()
            # A DELETE may already have reached GitHub. Never retry it here.
            raise RuntimeError('apply transport outcome unknown') from None
        if 'x-ratelimit-limit' in headers:
            self.limit = int(headers['x-ratelimit-limit'])
            self.remaining = int(headers['x-ratelimit-remaining'])
            self.reset = int(headers['x-ratelimit-reset'])
        c.need(status == (204 if method == 'DELETE' else 200),
               'apply request rejected or outcome uncertain')
        return None if method == 'DELETE' else json.loads(data)

    def run_info(self, run_id):
        c.need(re.fullmatch(r'[1-9][0-9]*', str(run_id)), 'invalid run id')
        return self.request_scoped('GET', '/actions/runs/' + str(run_id))

    def main_sha(self):
        return self.request_scoped('GET', '/git/ref/heads/main')['object']['sha']

    def delete_artifact(self, aid):
        c.need(re.fullmatch(r'[1-9][0-9]*', str(aid)), 'invalid artifact id')
        self.request_scoped('DELETE', '/actions/artifacts/' + str(aid))


def load_plan(drive):
    raw = drive.cmd('cat', r.REMOTE + PLAN_PATH)
    c.need(m.sha_bytes(raw) == PLAN_SHA, 'plan digest mismatch')
    plan = json.loads(raw)
    c.need(m.canonical(plan) == raw and plan['schema'] == c.SCHEMA and
           plan['state'] == 'review_only' and plan['deletion_authorized'] is False and
           plan['inventory_complete'] is True and plan['repo'] == r.REPO and
           plan['candidate_count'] == COUNT and len(plan['candidates']) == COUNT,
           'unexpected plan')
    seen = set()
    for entry in plan['candidates']:
        i = entry['artifact']
        c.need(i['repo'] == r.REPO and re.fullmatch(r'[1-9][0-9]*', i['id']) and
               i['id'] not in seen and re.fullmatch(r'[0-9a-f]{64}', i['sha256']) and
               re.fullmatch(r'[0-9a-f]{40}', i['head_sha']) and
               re.fullmatch(r'[1-9][0-9]*', i['run_id']) and
               type(i['bytes']) is int and 0 < i['bytes'] <= m.MAX_ZIP and
               entry['run_state'] == 'requires_fresh_completed_automatic_run_check' and
               re.fullmatch(r'[0-9a-f]{64}', entry['manifest_sha256']) and
               entry['source_proof']['kind'] in ('hosted_receipt', 'receipt_digest_alias'),
               'invalid candidate')
        seen.add(i['id'])
    c.need(sum(x['artifact']['bytes'] for x in plan['candidates']) == plan['candidate_bytes'],
           'plan size mismatch')
    return plan


def automatic_run(run, i):
    return (str(run.get('id')) == i['run_id'] and
            run.get('repository', {}).get('full_name') == r.REPO and
            run.get('head_sha') == i['head_sha'] and
            run.get('head_branch') == i['head_branch'] and
            run.get('status') == 'completed' and bool(run.get('conclusion')) and
            run.get('event') in AUTO_EVENTS and
            type(run.get('run_attempt')) is int and run['run_attempt'] >= 1)


def run_stamp(run):
    return (run.get('run_attempt'), run.get('updated_at'), run.get('conclusion'), run.get('event'))


def wait_quiet():
    deadline = time.monotonic() + 900
    while True:
        try:
            return c.quiet()
        except RuntimeError as e:
            if str(e) != 'other active workflow' or time.monotonic() >= deadline:
                raise
            time.sleep(30)


def scan_binary(root, state, index):
    """Hold direct references in tracked binary blobs as well as text references."""
    patterns = sorted(index.keys)
    c.need(patterns and all(re.fullmatch(r'[a-z0-9_-]+', x) for x in patterns),
           'unsupported reference token')
    pattern_file = root / 'binary-patterns.txt'
    pattern_file.write_text(''.join(x + '\n' for x in patterns), encoding='ascii')
    overlap = max(map(len, patterns)) + 2
    for repo, snap in state.items():
        work = root / repo.split('/')[1]
        for sha in sorted(set(snap['branches'].values())):
            def matches(mode):
                out = c.call('git', '-C', str(work), 'grep', mode, '-i', '-l', '-z',
                             '-F', '-f', str(pattern_file), sha, '--', ok=(0, 1))
                return set(x for x in out.split('\0') if x)
            for ref in sorted(matches('-a') - matches('-I')):
                c.need(ref.startswith(sha + ':'), 'unexpected binary reference')
                size = int(c.call('git', '-C', str(work), 'cat-file', '-s', ref).strip())
                c.need(0 <= size <= m.MAX_EXPANDED, 'binary reference exceeds scan limit')
                proc = subprocess.Popen(['git', '-C', str(work), 'cat-file', 'blob', ref],
                                        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
                tail = b''
                try:
                    while True:
                        chunk = proc.stdout.read(1024 * 1024)
                        if not chunk:
                            break
                        data = tail + chunk
                        index.add(repo + '@' + ref, data.decode('utf-8', errors='replace'),
                                  file='binary-asset')
                        tail = data[-overlap:]
                    c.need(proc.wait(timeout=300) == 0, 'binary reference read failed')
                finally:
                    proc.stdout.close()
                    if proc.poll() is None:
                        proc.kill()
                        proc.wait()


def current_identity(api, expected):
    try:
        code, _, raw = api.get('/' + expected['id'])
    except r.Gone:
        return False
    c.need(code == 200, 'artifact lookup failed')
    row = json.loads(raw)
    if row.get('expired'):
        return False
    try:
        actual = r.identity(row)
    except (ValueError, KeyError, TypeError, RuntimeError):
        return False
    return r.same_source(actual, expected)


def publish_record(drive, remote, data, folder):
    raw = m.canonical(data)
    p = folder / 'record.json'
    p.write_bytes(raw)
    drive.cmd('copyto', str(p), r.REMOTE + remote, '--immutable', '--checksum')
    q = folder / 'record-readback.json'
    drive.cmd('cat', r.REMOTE + remote, output=q)
    c.need(q.read_bytes() == raw, 'journal readback mismatch')


def journal_prefix():
    return 'maintenance-v1/cleanup-apply/' + PLAN_SHA + '/'


def confirm_pilot(drive, plan):
    pilot = json.loads(drive.cmd('cat', r.REMOTE + journal_prefix() + 'pilot.json'))
    aid = pilot['artifact_id']
    entries = {x['artifact']['id']: x['artifact'] for x in plan['candidates']}
    c.need(pilot['schema'] == 'm2d-cleanup-pilot/1' and pilot['plan_sha256'] == PLAN_SHA
           and aid in entries, 'invalid pilot receipt')
    raw = drive.cmd('cat', r.REMOTE + journal_prefix() + aid + '/result.json')
    result = json.loads(raw)
    c.need(m.sha_bytes(raw) == pilot['result_sha256'] and
           result['status'] == 'deleted_confirmed' and result['plan_sha256'] == PLAN_SHA and
           result['artifact_id'] == aid and result['original_sha256'] == entries[aid]['sha256'],
           'pilot result not confirmed')


def publish_pilot(drive, entry, folder):
    aid = entry['artifact']['id']
    prefix = journal_prefix()
    raw = drive.cmd('cat', r.REMOTE + prefix + aid + '/result.json')
    result = json.loads(raw)
    c.need(result['status'] == 'deleted_confirmed' and result['plan_sha256'] == PLAN_SHA
           and result['artifact_id'] == aid and
           result['original_sha256'] == entry['artifact']['sha256'], 'invalid pilot result')
    publish_record(drive, prefix + 'pilot.json',
                   {'schema': 'm2d-cleanup-pilot/1', 'plan_sha256': PLAN_SHA,
                    'artifact_id': aid, 'result_sha256': m.sha_bytes(raw)}, folder)


def backup_original(api, drive, i, folder):
    url = api.download_url(i['id'])
    original = folder / 'original.zip'
    r.download(url, i, original)
    c.need(original.stat().st_size == i['bytes'] and m.sha(original) == i['sha256'],
           'original identity mismatch')
    remote = 'maintenance-v1/original-zips/' + i['sha256'] + '.zip'
    c.need(drive.used() + i['bytes'] + 1_000_000 <= m.CAP, 'Drive quota reserve')
    drive.cmd('copyto', str(original), r.REMOTE + remote, '--immutable', '--checksum')
    readback = folder / 'original-readback.zip'
    drive.cmd('cat', r.REMOTE + remote, output=readback)
    c.need(readback.stat().st_size == i['bytes'] and m.sha(readback) == i['sha256'],
           'original ZIP readback mismatch')
    return remote


def apply_one(api, drive, entry, state, stalled, index, cutoff, guard):
    i = entry['artifact']
    reason = c.hold_reason(i, {}, state, stalled, index, cutoff)
    if reason:
        return 'held_reference_or_state'
    if not current_identity(api, i):
        return 'absent_or_changed'
    run = api.run_info(i['run_id'])
    if not automatic_run(run, i):
        return 'held_run_state'
    stamp = run_stamp(run)
    with tempfile.TemporaryDirectory(prefix='evidence-apply-') as t:
        folder = pathlib.Path(t)
        backup = r.private_call(backup_original, api, drive, i, folder)
        prefix = journal_prefix() + i['id'] + '/'
        intent = {'schema': 'm2d-cleanup-intent/1', 'plan_sha256': PLAN_SHA,
                  'artifact': i, 'original_zip': backup, 'original_sha256': i['sha256']}
        r.private_call(publish_record, drive, prefix + 'intent.json', intent, folder)
        guard()
        c.need(api.main_sha() == os.environ['GITHUB_SHA'], 'main changed')
        if not current_identity(api, i):
            return 'absent_or_changed'
        run = api.run_info(i['run_id'])
        if not automatic_run(run, i) or run_stamp(run) != stamp:
            return 'held_run_state'
        # The only mutation. The exact original and intent were read back first.
        api.delete_artifact(i['id'])
        result = {'schema': 'm2d-cleanup-result/1', 'plan_sha256': PLAN_SHA,
                  'artifact_id': i['id'], 'status': 'deleted_confirmed',
                  'original_zip': backup, 'original_sha256': i['sha256'],
                  'run_id': os.environ['GITHUB_RUN_ID'], 'at': m.now()}
        r.private_call(publish_record, drive, prefix + 'result.json', result, folder)
    return 'deleted_confirmed'


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--cursor', type=int, required=True)
    p.add_argument('--pilot', choices=('true', 'false'), required=True)
    args = p.parse_args()
    c.need(os.environ.get('GITHUB_REPOSITORY') == r.REPO and
           os.environ.get('GITHUB_REF') == 'refs/heads/main' and
           os.environ.get('GITHUB_EVENT_NAME') in ('push', 'workflow_dispatch') and
           os.environ.get('GITHUB_RUN_ATTEMPT') == '1', 'wrong execution context')
    c.need(0 <= args.cursor < COUNT, 'invalid cursor')
    api = ApplyAPI(os.environ['GH_TOKEN'], time.time() + r.WORK_SECONDS)
    counts = collections.Counter()
    end = min(args.cursor + BATCH, COUNT)
    try:
        m.FOLDER = r.private_call(r.discover_folder, pathlib.Path(os.environ['RCLONE_CONFIG']))
        drive = m.Drive(r.REMOTE)
        r.private_call(drive.identity)
        plan = r.private_call(load_plan, drive)
        if args.pilot == 'false':
            r.private_call(confirm_pilot, drive, plan)
        r.emit('apply_plan_verified', candidates=COUNT, cursor=args.cursor, end=end)
        stalled = wait_quiet()
        _, _, complete, diagnostic = r.audit_inventory(api)
        r.emit('apply_inventory', **diagnostic)
        c.need(complete, 'incomplete inventory')
        state = c.refs()
        c.need(state[r.REPO]['branches']['main'] == os.environ['GITHUB_SHA'], 'main changed')
        c.need(c.quiet() == stalled, 'workflow state changed')
        entries = plan['candidates'][args.cursor:end]
        with tempfile.TemporaryDirectory(prefix='evidence-scan-') as t:
            index = r.private_call(c.scan, pathlib.Path(t), state, [x['artifact'] for x in entries])
            r.private_call(scan_binary, pathlib.Path(t), state, index)
        cutoff = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=c.HISTORY_DAYS)
        last_guard = [0.]
        def guard():
            if time.monotonic() - last_guard[0] >= 60:
                c.need(c.refs() == state and c.quiet() == stalled, 'state changed')
                last_guard[0] = time.monotonic()
        cursor = args.cursor
        pilot = args.pilot == 'true'
        for entry in entries:
            try:
                status = apply_one(api, drive, entry, state, stalled, index, cutoff, guard)
            except r.QuotaStop:
                # The budget check happens before a request. Do not advance
                # past this entry; the next run must revalidate it from scratch.
                c.need(cursor > args.cursor, 'quota stopped before progress')
                break
            counts[status] += 1
            cursor += 1
            if pilot and status == 'deleted_confirmed':
                with tempfile.TemporaryDirectory() as t:
                    r.private_call(publish_pilot, drive, entry, pathlib.Path(t))
                pilot = False
                break
        c.need(c.refs() == state and c.quiet() == stalled, 'final state changed')
        r.private_call(drive.identity)
        summary = {'schema': 'm2d-cleanup-batch/1', 'plan_sha256': PLAN_SHA,
                   'run_id': os.environ['GITHUB_RUN_ID'], 'cursor': args.cursor,
                   'next_cursor': cursor, 'pilot': pilot, 'counts': dict(counts)}
        with tempfile.TemporaryDirectory() as t:
            dest = 'maintenance-v1/cleanup-apply/' + PLAN_SHA + '/runs/' + os.environ['GITHUB_RUN_ID'] + '.json'
            r.private_call(publish_record, drive, dest, summary, pathlib.Path(t))
        r.emit('apply_batch_complete', next_cursor=cursor, total=COUNT, pilot=pilot, counts=dict(counts))
        out = os.environ.get('GITHUB_OUTPUT')
        if out:
            with open(out, 'a', encoding='utf-8') as f:
                f.write('next_cursor=' + str(cursor) + '\n')
                f.write('pilot=' + str(pilot).lower() + '\n')
    except Exception as e:
        r.emit('apply_stopped', error_type=type(e).__name__, counts=dict(counts))
        return 1
    finally:
        api.close()
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
