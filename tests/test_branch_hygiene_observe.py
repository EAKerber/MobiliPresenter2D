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


if __name__ == "__main__":
    unittest.main()
