import json
import unittest
from unittest import mock

import execute_cleanup as e


def item(aid="123"):
    return {"artifact": {"repo": e.r.REPO, "id": aid, "name": "keyboard-browser-123", "run_id": "123"}, "manifest_sha256": "a" * 64,
            "source_proof": {"kind": "hosted_receipt"}, "references": {}}


def plan(items):
    return {"schema": e.c.SCHEMA, "state": "review_only", "repo": e.r.REPO,
            "inventory_complete": True, "candidate_count": len(items), "candidates": items,
            "refs": {"main": "pinned"}, "stalled_incidents": {}}


class CleanupTests(unittest.TestCase):
    def test_failure_codes_do_not_expose_exception_details(self):
        self.assertEqual(e.failure_code(RuntimeError("other active workflow")), "concurrent_workflow")
        self.assertEqual(e.failure_code(RuntimeError("secret token 123")), "unclassified")

    def test_plan_is_bound_to_exact_bytes(self):
        raw = e.m.canonical(plan([item()]))
        self.assertEqual(len(e.approved_plan(raw, e.m.sha_bytes(raw))[1]), 1)
        with self.assertRaises(RuntimeError):
            e.approved_plan(raw + b" ", e.m.sha_bytes(raw))

    def test_explicit_receipt_plan_rejected(self):
        candidate = item()
        candidate["artifact"]["name"] = "visual-receipt-123"
        raw = e.m.canonical(plan([candidate]))
        with self.assertRaises(RuntimeError):
            e.approved_plan(raw, e.m.sha_bytes(raw))

    def test_duplicate_ids_rejected(self):
        raw = e.m.canonical(plan([item(), item()]))
        with self.assertRaises(RuntimeError):
            e.approved_plan(raw, e.m.sha_bytes(raw))

    def test_fresh_proofs_and_references_required(self):
        old = plan([item(), item("124")])
        fresh = plan([item(), dict(item("124"), source_proof={})])
        self.assertEqual(list(e.eligible(old, fresh)), ["123"])
        fresh["refs"] = {"main": "changed"}
        with self.assertRaises(RuntimeError):
            e.eligible(old, fresh)

    def test_journal_paths_are_restricted(self):
        self.assertTrue(e.journal_path("a" * 64, "123", "intent").endswith("/intent-123.json"))
        for args in [("a" * 64, "../123", "intent"), ("a" * 64, "123", "other")]:
            with self.assertRaises(RuntimeError):
                e.journal_path(*args)

    def test_unsuccessful_runs_are_held(self):
        api = mock.Mock()
        api.get.return_value = (200, {}, b"{}")
        with mock.patch.object(e.r, "identity", return_value=item()["artifact"]), \
             mock.patch.object(e.r, "same_source", return_value=True), \
             mock.patch.object(e.c, "gh", return_value={"id": 1, "head_sha": "abc",
                 "status": "completed", "conclusion": "failure", "event": "push"}):
            candidate = item()
            candidate["artifact"].update(run_id="1", head_sha="abc")
            with self.assertRaises(RuntimeError):
                e.verify_live(candidate, api)

    def test_execution_journals_before_and_after_delete(self):
        import pathlib
        approved = plan([item()])
        approved["refs"] = {e.r.REPO: {"branches": {"main": "b" * 40}}}
        raw = e.m.canonical(approved)
        sha = e.m.sha_bytes(raw)
        drive, api = mock.Mock(), mock.Mock()
        drive.cmd.return_value = raw
        events = []
        with mock.patch.object(e, "read_journal", return_value=(set(), set())), \
             mock.patch.object(e.c, "prepare", return_value=approved), \
             mock.patch.object(e.c, "refs", return_value=approved["refs"]), \
             mock.patch.object(e.c, "quiet", return_value={}), \
             mock.patch.object(e, "verify_live"), \
             mock.patch.object(e.m, "sha", return_value="a" * 64), \
             mock.patch.object(e.m, "read_manifest", return_value={"members": [{"path": "test.png"}]}), \
             mock.patch.object(e, "write_record", side_effect=lambda *a: events.append(a[-1])), \
             mock.patch.object(e, "delete_exact", side_effect=lambda *a: events.append("delete")), \
             mock.patch.object(e.time, "sleep"), \
             mock.patch.dict(e.os.environ, {"GITHUB_SHA": "b" * 40}):
            result = e.execute(pathlib.Path("."), drive, api, sha, "1", "1")
        self.assertEqual(events, ["intent", "delete", "deleted"])
        self.assertEqual(result["deleted"], 1)

    def test_delete_rejects_untrusted_ids_without_network(self):
        with mock.patch.object(e.http.client, "HTTPSConnection") as conn:
            with self.assertRaises(RuntimeError):
                e.delete_exact("../123", "token")
            conn.assert_not_called()


if __name__ == "__main__":
    unittest.main()
