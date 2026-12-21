"""Authenticated, bounded GitHub REST reads without the gh CLI."""
import json
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, parse_qsl, urlencode, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def next_page(link):
    for part in (link or '').split(','):
        match = re.fullmatch(r'\s*<([^>]+)>\s*;\s*rel="([^"]+)"\s*', part)
        if match and match.group(2) == 'next':
            return match.group(1)
    return None


def checked_url(url, repo):
    parsed = urlsplit(url)
    if (parsed.scheme != 'https' or parsed.netloc != 'api.github.com'
            or not parsed.path.startswith('/repos/' + repo + '/')
            or parsed.fragment):
        raise RuntimeError('invalid GitHub pagination URL')
    return url



def following_url(link, current, repo):
    # GitHub may emit /repositories/<numeric-id>/ links. Never send credentials
    # to the supplied URL. Rebuild the next request from the original endpoint.
    target, source = urlsplit(link), urlsplit(current)
    if target.scheme != 'https' or target.netloc != 'api.github.com' or target.fragment:
        raise RuntimeError('invalid GitHub pagination URL')
    prefix = '/repos/' + repo + '/'
    if not source.path.startswith(prefix):
        raise RuntimeError('invalid GitHub pagination URL')
    endpoint = source.path[len(prefix):]
    named = target.path.lower() == source.path.lower()
    numeric = re.fullmatch(r'/repositories/[1-9][0-9]*/' + re.escape(endpoint), target.path)
    if not (named or numeric):
        raise RuntimeError('invalid GitHub pagination URL')
    previous = dict(parse_qsl(source.query, keep_blank_values=True))
    next_values = parse_qs(target.query).get('page', [])
    if len(next_values) != 1 or not next_values[0].isdigit():
        raise RuntimeError('invalid GitHub pagination URL')
    page = int(next_values[0])
    if page != int(previous.get('page', '1')) + 1:
        raise RuntimeError('GitHub pagination incomplete')
    previous['page'] = str(page)
    return checked_url(urlunsplit(source._replace(query=urlencode(previous))), repo)


def get(repo, path, token, *, paginated=False, opener=None):
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo) or not token:
        raise RuntimeError('missing GitHub read credentials')
    url = checked_url('https://api.github.com/repos/' + repo + '/' + path, repo)
    client = opener or build_opener(NoRedirect())
    pages, seen = [], set()
    while url:
        if url in seen or len(seen) >= 1000:
            raise RuntimeError('GitHub pagination incomplete')
        seen.add(url)
        request = Request(url, headers={
            'Authorization': 'Bearer ' + token,
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'MobiliPresenter2D-evidence-review',
        })
        for attempt in range(3):
            try:
                with client.open(request, timeout=30) as response:
                    data = json.load(response)
                    link = response.headers.get('Link', '')
                break
            except HTTPError as exc:
                retry = exc.headers.get('Retry-After', '') if exc.headers else ''
                limited = exc.code == 429 or (exc.code == 403 and retry.isdigit())
                transient = exc.code in (502, 503, 504)
                if attempt < 2 and ((limited and retry.isdigit() and int(retry) <= 30) or transient):
                    time.sleep(max(1, int(retry)) if limited else attempt + 1)
                    continue
                raise RuntimeError('GitHub read HTTP ' + str(exc.code)) from None
            except (URLError, TimeoutError, OSError):
                raise RuntimeError('GitHub read transport failure') from None
        if not paginated:
            return data
        if not isinstance(data, list):
            raise RuntimeError('GitHub paginated response is not a list')
        pages.extend(data)
        following = next_page(link)
        url = following_url(following, url, repo) if following else None
    return pages
