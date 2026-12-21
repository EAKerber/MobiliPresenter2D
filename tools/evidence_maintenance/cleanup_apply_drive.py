"""Resolve the dedicated Drive folder without exposing rclone diagnostics."""
import configparser
import json
import re
import subprocess
import time

import cleanup_apply_preflight as preflight
import runner as r


class DriveError(preflight.SafeError):
    pass


def classify(stderr):
    s = stderr.decode('utf-8', errors='replace').lower()
    if any(x in s for x in ('invalid_grant', 'invalid_client', 'unauthorized',
                             'couldn\'t fetch token', 'failed to create oauth client',
                             'error 401', 'status code 401')):
        return 'drive_auth', False
    if any(x in s for x in ('ratelimitexceeded', 'userratelimitexceeded', 'rate limit',
                             'too many requests', 'error 429', 'status code 429')):
        return 'drive_rate', True
    if any(x in s for x in ('error 403', 'status code 403', 'insufficient permissions',
                             'access denied', 'forbidden')):
        return 'drive_permission_or_quota', False
    if any(x in s for x in ('timeout', 'timed out', 'connection reset', 'connection refused',
                             'error 500', 'error 502', 'error 503', 'error 504',
                             'temporary failure', 'unexpected eof')):
        return 'drive_transport', True
    return 'drive_list_unknown', False


def discover(config_path):
    cfg = configparser.ConfigParser(interpolation=None)
    cfg.read(config_path, encoding='utf-8')
    if not cfg.has_section('m2d-evidence') or cfg.get('m2d-evidence', 'type', fallback='') != 'drive':
        raise DriveError('drive_config')
    configured = cfg.get('m2d-evidence', 'root_folder_id', fallback='').strip()
    if configured:
        if not re.fullmatch(r'[A-Za-z0-9_-]+', configured):
            raise DriveError('drive_folder_id')
        return configured
    args = ['rclone', '--config', str(config_path), 'lsjson', r.REMOTE,
            '--dirs-only', '--max-depth', '1', '--retries', '2', '--low-level-retries', '3']
    for attempt in range(3):
        try:
            p = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
            if p.returncode == 0:
                break
            code, retry = classify(p.stderr)
        except subprocess.TimeoutExpired:
            code, retry = 'drive_transport', True
        if not retry or attempt == 2:
            raise DriveError(code)
        time.sleep((5, 20)[attempt])
    try:
        rows = json.loads(p.stdout)
        found = [x.get('ID') for x in rows if x.get('Name') == r.FOLDER_NAME and x.get('IsDir')]
    except (ValueError, TypeError, AttributeError):
        raise DriveError('drive_listing_shape') from None
    if len(found) != 1 or not isinstance(found[0], str) or not re.fullmatch(r'[A-Za-z0-9_-]+', found[0]):
        raise DriveError('drive_folder_not_unique')
    return found[0]
