"""Dispatch the existing guarded executor once, using the review's pinned digest."""
import json
import os
import re
from urllib.request import Request, build_opener
from github_readonly import NoRedirect, get
from runner import REPO


def main():
    if (os.environ.get('GITHUB_REPOSITORY') != REPO or
            os.environ.get('GITHUB_REF') != 'refs/heads/main' or
            os.environ.get('GITHUB_EVENT_NAME') != 'push'):
        raise RuntimeError('wrong execution context')
    token = os.environ['GH_TOKEN']
    digest = os.environ['PLAN_SHA256']
    run = os.environ['GITHUB_RUN_ID']
    attempt = os.environ['GITHUB_RUN_ATTEMPT']
    if not (re.fullmatch('[0-9a-f]{64}', digest) and re.fullmatch('[1-9][0-9]*', run)
            and re.fullmatch('[1-9][0-9]*', attempt)):
        raise RuntimeError('invalid review identity')
    if get(REPO, 'branches/main', token)['commit']['sha'] != os.environ['GITHUB_SHA']:
        raise RuntimeError('main changed')
    payload = {'ref': 'main', 'inputs': {'plan_run_id': run, 'plan_attempt': attempt,
               'plan_sha256': digest, 'confirm_member_only': 'true'}}
    req = Request('https://api.github.com/repos/' + REPO +
                  '/actions/workflows/evidence-approved-three-part-cleanup.yml/dispatches',
                  data=json.dumps(payload).encode(), method='POST', headers={
                      'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json',
                      'Content-Type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28',
                      'User-Agent': 'MobiliPresenter2D-evidence-review'})
    # Never retry a dispatch with an uncertain outcome.
    with build_opener(NoRedirect()).open(req, timeout=30) as response:
        if response.status != 204:
            raise RuntimeError('dispatch not confirmed')
    print('Guarded cleanup dispatched.', flush=True)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        print('Dispatch stopped or uncertain; check Actions before retrying.', flush=True)
        raise SystemExit(1)
