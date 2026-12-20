"""Prepare a replacement review restricted to the unfinished approved plan."""
import argparse
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile

import cleanup_review as review
import execute_cleanup as execution
import m2d_evidence_migrate as migrate
import runner as runner

PARENT_RUN = '50610523078'
PARENT_ATTEMPT = '1'
PARENT_SHA = '3e061247a27c095e790a5e816c33f819a8cfec0a8dd1497c4d68b3debd603ee7'


def remaining(selected, candidates, done, intents):
    execution.require(done == intents, 'unresolved deletion intent')
    execution.require(len(done) >= 380, 'parent journal incomplete')
    result = []
    for item in selected:
        aid = item['id']
        if aid in candidates and aid not in done:
            execution.require(runner.same_source(item, candidates[aid]['artifact']), 'artifact identity changed')
            result.append(item)
    return result


def main():
    execution.require(os.environ.get('GITHUB_REPOSITORY') == runner.REPO
                      and os.environ.get('GITHUB_REF') == 'refs/heads/main'
                      and os.environ.get('GITHUB_EVENT_NAME') == 'push'
                      and os.environ.get('GITHUB_WORKFLOW_REF', '').endswith(
                          '/.github/workflows/evidence-resume-approved.yml@refs/heads/main'),
                      'wrong execution context')
    migrate.FOLDER = runner.discover_folder(Path(os.environ['RCLONE_CONFIG']))
    drive = migrate.Drive(runner.REMOTE)
    raw = drive.cmd('cat', runner.REMOTE + f'maintenance-v1/cleanup-plans/{PARENT_RUN}-{PARENT_ATTEMPT}-{PARENT_SHA}.json')
    _, candidates = execution.approved_plan(raw, PARENT_SHA)
    with tempfile.TemporaryDirectory() as tmp:
        done, intents = execution.read_journal(Path(tmp), drive, PARENT_SHA, candidates)
    execution.require(done == intents, 'unresolved deletion intent')
    original = review.scoped_inventory

    def restricted(*args, **kwargs):
        return remaining(original(*args, **kwargs), candidates, done, intents)

    review.scoped_inventory = restricted
    os.environ['REVIEW_SCOPE'] = 'consolidated-three'
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        status = review.main()
    events = []
    for line in output.getvalue().splitlines():
        try:
            events.append(json.loads(line))
        except ValueError:
            pass
    for event in events:
        if event.get('stage') in ('prepared_review', 'stopped', 'review_three_parts'):
            print(json.dumps(event), flush=True)
    plans = [x for x in events if x.get('stage') == 'prepared_review']
    if status or len(plans) != 1 or plans[0]['candidate_count'] == 0:
        return 1
    digest = plans[0]['plan_sha256']
    execution.require(len(digest) == 64 and all(c in '0123456789abcdef' for c in digest), 'invalid digest')
    with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf8') as out:
        out.write('plan_sha256=' + digest + '\n')
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception:
        print('Approved review stopped; inspect the journal and execution controls.', flush=True)
        sys.exit(1)
