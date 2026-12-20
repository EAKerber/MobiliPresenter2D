import io
import json
import unittest
from urllib.error import HTTPError
from unittest.mock import patch
import github_readonly as g


class Response(io.BytesIO):
    def __init__(self, data, link=''):
        super().__init__(json.dumps(data).encode())
        self.headers = {'Link': link}


class Client:
    def __init__(self, responses):
        self.responses = iter(responses)
        self.requests = []

    def open(self, request, timeout):
        self.requests.append(request)
        value = next(self.responses)
        if isinstance(value, Exception):
            raise value
        return value


class GitHubReads(unittest.TestCase):
    def test_pages(self):
        client = Client([Response([1], '<https://api.github.com/repos/a/b/issues?page=2>; rel="next"'), Response([2])])
        self.assertEqual(g.get('a/b', 'issues?per_page=100', 'secret', paginated=True, opener=client), [1, 2])
        self.assertEqual(len(client.requests), 2)

    def test_numeric_repository_pagination(self):
        client = Client([Response([1], '<https://api.github.com/repositories/123/issues?page=2>; rel="next"'), Response([2])])
        self.assertEqual(g.get('a/b', 'issues?state=all&per_page=100', 'secret', paginated=True, opener=client), [1, 2])
        self.assertEqual(client.requests[1].full_url,
                         'https://api.github.com/repos/a/b/issues?state=all&per_page=100&page=2')

    def test_hostile_link(self):
        client = Client([Response([], '<https://evil.example/repos/a/b/issues>; rel="next"')])
        with self.assertRaisesRegex(RuntimeError, 'pagination URL'):
            g.get('a/b', 'issues', 'secret', paginated=True, opener=client)
        self.assertEqual(len(client.requests), 1)

    def test_cycle(self):
        client = Client([Response([], '<https://api.github.com/repos/a/b/issues>; rel="next"')])
        with self.assertRaisesRegex(RuntimeError, 'pagination URL'):
            g.get('a/b', 'issues', 'secret', paginated=True, opener=client)

    def test_http_error_sanitized(self):
        client = Client([HTTPError('https://secret.example', 403, 'secret', {}, None)])
        with self.assertRaisesRegex(RuntimeError, 'HTTP 403'):
            g.get('a/b', 'issues', 'secret', opener=client)

    @patch('github_readonly.time.sleep')
    def test_retry(self, sleep):
        client = Client([HTTPError('url', 429, 'limited', {'Retry-After': '1'}, None), Response({'ok': True})])
        self.assertEqual(g.get('a/b', 'issues', 'secret', opener=client), {'ok': True})
        sleep.assert_called_once_with(1)

    def test_nonlist_rejected(self):
        with self.assertRaisesRegex(RuntimeError, 'not a list'):
            g.get('a/b', 'issues', 'secret', paginated=True, opener=Client([Response({})]))


if __name__ == '__main__':
    unittest.main()
