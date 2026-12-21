"""Validate the pinned plan without exposing private artifact identities."""
import json
import re

import m2d_evidence_migrate as m


class SafeError(RuntimeError):
    def __init__(self, code):
        super().__init__(code)
        self.code = code


class PlanError(SafeError):
    pass


def check(ok, code):
    if not ok:
        raise PlanError(code)


def matches(pattern, value):
    return isinstance(value, str) and re.fullmatch(pattern, value) is not None


def validate_plan(raw, expected_sha, count, repo, schema):
    check(m.sha_bytes(raw) == expected_sha, 'plan_digest')
    try:
        plan = json.loads(raw)
    except (ValueError, UnicodeError):
        raise PlanError('plan_json') from None
    check(m.canonical(plan) == raw, 'plan_canonical')
    check(isinstance(plan, dict) and plan.get('schema') == schema and
          plan.get('state') == 'review_only' and plan.get('deletion_authorized') is False and
          plan.get('inventory_complete') is True and plan.get('repo') == repo,
          'plan_header')
    entries = plan.get('candidates')
    check(isinstance(entries, list) and plan.get('candidate_count') == count and
          len(entries) == count, 'plan_count')
    seen = set()
    total = 0
    for entry in entries:
        check(isinstance(entry, dict) and isinstance(entry.get('artifact'), dict), 'candidate_shape')
        i = entry['artifact']
        check(i.get('repo') == repo, 'candidate_repo')
        check(matches(r'[1-9][0-9]*', i.get('id')) and i['id'] not in seen, 'candidate_id')
        check(matches(r'[0-9a-f]{64}', i.get('sha256')) and
              matches(r'[0-9a-f]{40}', i.get('head_sha')), 'candidate_digest')
        check(matches(r'[1-9][0-9]*', i.get('run_id')), 'candidate_run')
        check(type(i.get('bytes')) is int and 0 < i['bytes'] <= m.MAX_ZIP, 'candidate_size')
        check(entry.get('run_state') == 'requires_fresh_completed_automatic_run_check',
              'candidate_state')
        check(matches(r'[0-9a-f]{64}', entry.get('manifest_sha256')), 'candidate_manifest')
        proof = entry.get('source_proof')
        check(isinstance(proof, dict) and proof.get('kind') in ('hosted_receipt', 'receipt_digest_alias'),
              'candidate_proof')
        seen.add(i['id'])
        total += i['bytes']
    check(total == plan.get('candidate_bytes'), 'plan_size')
    return plan


def safe_error_code(error):
    if isinstance(error, SafeError):
        return error.code
    text = str(error)
    for prefix, code in (('rclone cat failed', 'drive_read'),
                         ('rclone lsjson failed', 'drive_list'),
                         ('Drive identity sentinel mismatch', 'drive_identity'),
                         ('dedicated Drive remote missing', 'drive_config')):
        if text.startswith(prefix):
            return code
    return type(error).__name__
