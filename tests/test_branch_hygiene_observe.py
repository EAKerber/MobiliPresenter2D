"""Read-only discovery retries never reuse a stale observation."""
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import branch_hygiene_observe as observer


class ObservationRetryTests(unittest.TestCase):
    def test_drift_collects_a_fresh_observation(self):
        first, second, evidence = {"hash": "first"}, {"hash": "second"}, {"hash": "second"}
        with patch.object(observer, "observe", side_effect=[first, second]) as observe, \
             patch.object(observer, "discover_merged_heads", side_effect=[
                 RuntimeError("DISCOVERY_INVENTORY_DRIFT"), evidence
             ]) as discover:
            self.assertEqual(observer.observe_with_merged_evidence("repo", "main", "token"),
                             (second, evidence))
            self.assertEqual(observe.call_count, 2)
            self.assertEqual(discover.call_args_list[0].args[0], first)
            self.assertEqual(discover.call_args_list[1].args[0], second)

    def test_persistent_drift_fails_closed(self):
        with patch.object(observer, "observe", return_value={}) as observe, \
             patch.object(observer, "discover_merged_heads",
                          side_effect=RuntimeError("DISCOVERY_INVENTORY_DRIFT")):
            with self.assertRaisesRegex(RuntimeError, "^DISCOVERY_INVENTORY_DRIFT$"):
                observer.observe_with_merged_evidence("repo", "main", "token")
            self.assertEqual(observe.call_count, 3)

    def test_other_errors_are_not_retried(self):
        with patch.object(observer, "observe", return_value={}) as observe, \
             patch.object(observer, "discover_merged_heads", side_effect=RuntimeError("API_FAILURE")):
            with self.assertRaisesRegex(RuntimeError, "^API_FAILURE$"):
                observer.observe_with_merged_evidence("repo", "main", "token")
            self.assertEqual(observe.call_count, 1)


class FetchScopeTests(unittest.TestCase):
    def test_observation_fetches_heads_without_implicitly_fetching_tags(self):
        # Receipt tags have long names and are read explicitly by the consumption
        # reader. Fetching them implicitly can fail on Windows before discovery.
        with patch.object(observer, "run", return_value="") as git, \
             patch.object(observer, "paginate", side_effect=RuntimeError("STOP_AFTER_FETCH")):
            with self.assertRaisesRegex(RuntimeError, "^STOP_AFTER_FETCH$"):
                observer.observe("repo", "development", "token")
        git.assert_called_once_with(
            "git", "fetch", "--no-tags", "--prune", "origin",
            "+refs/heads/*:refs/remotes/origin/*"
        )

class ApiReadRetryTests(unittest.TestCase):
    def test_transient_disconnect_and_server_error_recover(self):
        from http.client import RemoteDisconnected
        from io import BytesIO
        from urllib.error import HTTPError
        unavailable = HTTPError("https://api.github.com", 503, "unavailable", {}, None)
        with patch.object(observer, "urlopen", side_effect=[
                RemoteDisconnected(), unavailable, BytesIO(b'{"ok": true}')]) as request, \
             patch.object(observer, "sleep") as wait:
            self.assertEqual(observer.api_get("repo", "branches", "token"), {"ok": True})
            self.assertEqual(request.call_count, 3)
            self.assertEqual([call.args[0] for call in wait.call_args_list], [1, 2])

    def test_permission_errors_fail_immediately_and_transport_is_bounded(self):
        from urllib.error import HTTPError, URLError
        denied = HTTPError("https://api.github.com", 403, "denied", {}, None)
        with patch.object(observer, "urlopen", side_effect=denied) as request, patch.object(observer, "sleep") as wait:
            with self.assertRaises(HTTPError):
                observer.api_get("repo", "branches", "token")
            self.assertEqual(request.call_count, 1)
            wait.assert_not_called()
        with patch.object(observer, "urlopen", side_effect=URLError("offline")) as request, patch.object(observer, "sleep"):
            with self.assertRaises(URLError):
                observer.api_get("repo", "branches", "token")
            self.assertEqual(request.call_count, 3)


if __name__ == "__main__":
    unittest.main()
