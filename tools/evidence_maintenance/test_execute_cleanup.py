import json
import unittest
from unittest import mock

import execute_cleanup as e


def item(aid="123"):
    return {"artifact": {"repo": e.r.REPO, "id": aid, "name": "keyboard-browser-123", "run_id": "123", "bytes": 10}, "manifest_sha256": "a" * 64,
            "source_proof": {"kind": "hosted_receipt"}, "references": {}}


def plan(items):
    return {"schema": e.c.SCHEMA, "state": "review_only", "repo": e.r.REPO,
            "inventory_complete": True, "candidate_count": len(items), "candidates": items,
            "refs": {"main": "pinned"}, "stalled_incidents": {}}


class CleanupTests(unittest.TestCase):
    def test_failure_codes_do_not_expose_exception_details(self):
        self.assertEqual(e.failure_code(RuntimeError("other active workflow")), "concurrent_workflow")
        self.assertEqual(e.failure_code(RuntimeError("secret token 123")), "unclassified")

    def test_browser_scope_rejects_other_families(self):
        candidate = item()
        p = plan([candidate])
        p['inventory_complete'] = False
        p['scope_verified'] = True
        p['scope'] = e.c.BROWSER_SCOPE
        raw = e.m.canonical(p)
        with self.assertRaises(RuntimeError):
            e.approved_plan(raw, e.m.sha_bytes(raw))
        candidate['artifact']['name'] = 'summary-pricing-123'
        raw = e.m.canonical(p)
        self.assertEqual(len(e.approved_plan(raw, e.m.sha_bytes(raw))[1]), 1)

    def test_plan_is_bound_to_exact_bytes(self):
        raw = e.m.canonical(plan([item()]))
        self.assertEqual(len(e.approved_plan(raw, e.m.sha_bytes(raw))[1]), 1)
        with self.assertRaises(RuntimeError):
            e.approved_plan(raw + b" ", e.m.sha_bytes(raw))

    def test_consolidated_plan_validates_all_parts_and_pins_main(self):
        items = [item(str(n)) for n in range(123, 129)]
        for x in items:
            x['source_proof'] = {'kind': 'source_zip_recheck'}
        p = plan(items)
        p.update(inventory_complete=False, scope_verified=True, scope=e.c.CONSOLIDATED_SCOPE,
                 main_sha='a' * 40, candidate_bytes=sum(x['artifact']['bytes'] for x in items),
                 parts=e.c.partition_three(items)[2])
        raw = e.m.canonical(p)
        decoded, candidates = e.approved_plan(raw, e.m.sha_bytes(raw))
        with mock.patch.dict('os.environ', {'GITHUB_SHA': 'a' * 40}):
            selected = [e.select_part(decoded, candidates, n) for n in (1, 2, 3)]
            self.assertEqual(sum(map(len, selected)), len(items))
            self.assertEqual(set().union(*[set(x) for x in selected]), set(candidates))
            for bad in (None, 0, 4, True):
                with self.assertRaises(RuntimeError):
                    e.select_part(decoded, candidates, bad)
        with mock.patch.dict('os.environ', {'GITHUB_SHA': 'b' * 40}):
            with self.assertRaises(RuntimeError):
                e.select_part(decoded, candidates, 1)
        with self.assertRaises(RuntimeError):
            e.select_part(plan(items), candidates, 1)
        p['parts'][0]['ids'].append(p['parts'][1]['ids'][0])
        raw = e.m.canonical(p)
        with self.assertRaises(RuntimeError):
            e.approved_plan(raw, e.m.sha_bytes(raw))

    def test_consolidated_workflow_serializes_parts_and_requires_approval(self):
        from pathlib import Path
        workflow = Path(__file__).resolve().parents[2] / '.github/workflows/evidence-approved-three-part-cleanup.yml'
        s = workflow.read_text(encoding='utf-8')
        self.assertIn('max-parallel: 1', s)
        self.assertIn('fail-fast: true', s)
        self.assertIn('part: [1, 2, 3]', s)
        self.assertIn('evidence-maintenance-single-writer', s)
        self.assertIn('inputs.confirm_member_only', s)
        self.assertIn('github.ref == \'refs/heads/main\'', s)
        self.assertNotIn('continue-campaign', s)

    def test_browser_scope_revalidation_uses_active_heads(self):
        from pathlib import Path
        p = plan([])
        p['scope'] = e.c.BROWSER_SCOPE
        with mock.patch.object(e.c, 'refs', return_value={}), \
             mock.patch.object(e.c, 'active_heads', return_value={}) as active, \
             mock.patch.object(e.c, 'quiet', side_effect=AssertionError('wrong concurrency guard')), \
             mock.patch.object(e.c, 'scan'), \
             mock.patch.object(e, 'approved_proofs', return_value={}):
            self.assertEqual(e.revalidate(Path('.'), None, p, {})[0], {})
            self.assertEqual(active.call_count, 2)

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

    def test_revalidation_uses_current_refs_and_requires_current_proof(self):
        from pathlib import Path
        candidates = {x["artifact"]["id"]: x for x in [item(), item("124")]}
        state = {"current": "new"}
        manifest = {"artifact": {}, "restore_scope": e.c.RESTORE_SCOPE,
                    "members": [{"path": "keyboard-stage-navigation.png"}]}
        with mock.patch.object(e.c, "refs", return_value=state), \
             mock.patch.object(e.c, "quiet", return_value={}), \
             mock.patch.object(e.c, "scan"), \
             mock.patch.object(e, "approved_proofs", return_value={"123": candidates["123"]["source_proof"]}), \
             mock.patch.object(e.c, "hold_reason", return_value=None), \
             mock.patch.object(e.m, "manifestfile"), \
             mock.patch.object(e.m, "read_manifest", return_value=manifest), \
             mock.patch.object(e.r, "same_source", return_value=True), \
             mock.patch.object(e.m, "sha", return_value="a" * 64):
            allowed, current, _, reasons = e.revalidate(Path("."), None, plan([]), candidates)
        self.assertEqual(list(allowed), ["123"])
        self.assertEqual(current, state)
        self.assertEqual(reasons["receipt_proof"], 1)

    def test_journal_paths_are_restricted(self):
        self.assertTrue(e.journal_path("a" * 64, "123", "intent").endswith("/intent-123.json"))
        for args in [("a" * 64, "../123", "intent"), ("a" * 64, "123", "other")]:
            with self.assertRaises(RuntimeError):
                e.journal_path(*args)

    def test_run_hold_reason_distinguishes_event_and_conclusion(self):
        artifact = {"run_id": "1", "head_sha": "a" * 40}
        run = {"id": 1, "head_sha": "a" * 40, "status": "completed",
               "conclusion": "success", "event": "push"}
        self.assertIsNone(e.run_hold_reason(run, artifact))
        self.assertEqual(e.run_hold_reason(dict(run, event="workflow_dispatch"), artifact), "run_dispatch")
        self.assertIsNone(e.run_hold_reason(dict(run, conclusion="failure"), artifact))
        self.assertEqual(e.run_hold_reason(dict(run, conclusion="cancelled"), artifact), "run_other_conclusion")
        self.assertEqual(e.run_hold_reason(dict(run, head_sha="b" * 40), artifact), "run_sha_mismatch")
        self.assertEqual(e.run_hold_reason(dict(run, status="queued"), artifact), "run_incomplete")

    def test_cancelled_runs_are_held(self):
        api = mock.Mock()
        api.get.return_value = (200, {}, b"{}")
        with mock.patch.object(e.r, "identity", return_value=item()["artifact"]), \
             mock.patch.object(e.r, "same_source", return_value=True), \
             mock.patch.object(e.c, "gh", return_value={"id": 1, "head_sha": "abc",
                 "status": "completed", "conclusion": "cancelled", "event": "push"}):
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
             mock.patch.object(e, "revalidate", return_value=({"123": item()}, approved["refs"], {}, {})), \
             mock.patch.object(e.c, "refs", return_value=approved["refs"]), \
             mock.patch.object(e.c, "quiet", return_value={}), \
             mock.patch.object(e, "verify_live"), \
             mock.patch.object(e.m, "sha", return_value="a" * 64), \
             mock.patch.object(e.m, "read_manifest", return_value={"members": [{"path": "keyboard-stage-navigation.png"}]}), \
             mock.patch.object(e, "hydrate_packs"), \
             mock.patch.object(e, "write_record", side_effect=lambda *a: events.append(a[-1])), \
             mock.patch.object(e, "delete_exact", side_effect=lambda *a: events.append("delete")), \
             mock.patch.object(e.time, "sleep"), \
             mock.patch.dict(e.os.environ, {"GITHUB_SHA": "b" * 40}):
            result = e.execute(pathlib.Path("."), drive, api, sha, "1", "1")
        self.assertEqual(events, ["intent", "delete", "deleted"])
        self.assertEqual(result["deleted"], 1)

    def test_ineligible_run_is_held_without_deleting_other_candidates(self):
        import pathlib
        approved = plan([item(), item("124")])
        approved["refs"] = {e.r.REPO: {"branches": {"main": "b" * 40}}}
        raw = e.m.canonical(approved)
        drive, api = mock.Mock(), mock.Mock()
        drive.cmd.return_value = raw
        def verify(candidate, _):
            if candidate["artifact"]["id"] == "124":
                raise RuntimeError("run not eligible")
        with mock.patch.object(e, "read_journal", return_value=(set(), set())), \
             mock.patch.object(e, "revalidate", return_value=({x["artifact"]["id"]: x for x in approved["candidates"]}, approved["refs"], {}, {})), \
             mock.patch.object(e.c, "refs", return_value=approved["refs"]), \
             mock.patch.object(e.c, "quiet", return_value={}), \
             mock.patch.object(e, "verify_live", side_effect=verify), \
             mock.patch.object(e.m, "sha", return_value="a" * 64), \
             mock.patch.object(e.m, "read_manifest", return_value={"members": [{"path": "keyboard-stage-navigation.png"}]}), \
             mock.patch.object(e, "hydrate_packs"), \
             mock.patch.object(e, "write_record"), \
             mock.patch.object(e, "delete_exact") as delete, \
             mock.patch.object(e.time, "sleep"), \
             mock.patch.dict(e.os.environ, {"GITHUB_SHA": "b" * 40}):
            result = e.execute(pathlib.Path("."), drive, api, e.m.sha_bytes(raw), "1", "1")
        delete.assert_called_once_with("123", api.token)
        self.assertEqual(result["held"], 1)

    def test_three_part_execution_never_deletes_another_part(self):
        import pathlib
        items = [item(str(n)) for n in range(123, 129)]
        for x in items:
            x['source_proof'] = {'kind': 'source_zip_recheck'}
        state = {e.r.REPO: {'branches': {'main': 'b' * 40}}}
        p = plan(items)
        p.update(inventory_complete=False, scope_verified=True, scope=e.c.CONSOLIDATED_SCOPE,
                 main_sha='b' * 40, candidate_bytes=60, parts=e.c.partition_three(items)[2])
        raw = e.m.canonical(p)
        expected = p['parts'][1]['ids']
        earlier = set(p['parts'][0]['ids'])
        drive, api = mock.Mock(), mock.Mock()
        drive.cmd.return_value = raw
        def revalidate(root, drive, plan, candidates):
            self.assertEqual(list(candidates), expected)
            return candidates, state, {}, {}
        with mock.patch.object(e, 'read_journal', return_value=(earlier, earlier)), \
             mock.patch.object(e, 'revalidate', side_effect=revalidate), \
             mock.patch.object(e, 'execution_guard'), mock.patch.object(e, 'verify_live'), \
             mock.patch.object(e, 'verify_original') as proof, \
             mock.patch.object(e.m, 'sha', return_value='a' * 64), \
             mock.patch.object(e.m, 'read_manifest', return_value={'members': [{'path': 'keyboard-stage-navigation.png'}]}), \
             mock.patch.object(e, 'hydrate_packs'), mock.patch.object(e, 'write_record') as record, \
             mock.patch.object(e, 'delete_exact') as delete, mock.patch.object(e.time, 'sleep'), \
             mock.patch.dict(e.os.environ, {'GITHUB_SHA': 'b' * 40}):
            result = e.execute(pathlib.Path('.'), drive, api, e.m.sha_bytes(raw), '1', '1', part=2)
        self.assertEqual([x.args[0] for x in delete.call_args_list], expected)
        self.assertEqual(proof.call_count, len(expected))
        self.assertEqual(record.call_count, 2 * len(expected))
        self.assertEqual(result['part_completed'], len(expected))
        self.assertEqual(result['held'], 0)

    def test_targeted_hydration_and_receipt_proof(self):
        import io
        import pathlib
        import tempfile
        import zipfile
        data = b"image"
        digest = e.m.sha_bytes(data)
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr(digest, data)
        pack = buf.getvalue()
        ph = e.m.sha_bytes(pack)
        candidate = item()
        candidate["artifact"].update(sha256="a" * 64, bytes=10)
        manifest = {"schema": e.m.SCHEMA, "artifact": candidate["artifact"],
                    "restore_scope": e.c.RESTORE_SCOPE,
                    "members": [{"path": "test.png", "sha256": digest, "size": len(data), "pack": ph}]}
        mr = e.m.canonical(manifest)
        mh = e.m.sha_bytes(mr)
        rel = "manifests/" + e.r.REPO.split("/")[1] + "/123.json"
        receipt = {"schema": "m2d-hosted-migration-receipt/1", "run_id": "1", "attempt": "1",
                   "batch": 1, "deletion_authorized": False,
                   "publication": {"status": "published_verified", "files_sha256": {rel: mh}},
                   "newly_verified_originals": [{"artifact": candidate["artifact"], "manifest_sha256": mh}]}
        rr = e.m.canonical(receipt)
        receipt_path = "maintenance-v1/runs/1-1/batch-1.json"
        candidate["manifest_sha256"] = mh
        candidate["source_proof"] = {"kind": "hosted_receipt", "receipt": receipt_path,
                                    "receipt_sha256": e.m.sha_bytes(rr), "manifest_sha256": mh}
        raw = e.m.canonical(plan([candidate]))
        plan_sha = e.m.sha_bytes(raw)
        files = {rel: mr, "packs/" + ph + ".zip": pack}
        drive = mock.Mock()
        def cmd(_, path):
            if path.endswith(receipt_path):
                return rr
            return raw
        def readback(base, paths):
            for path in paths:
                dest = base / path
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(files[path])
        drive.cmd.side_effect = cmd
        drive.readback_batch.side_effect = readback
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            e.hydrate_approved(root, drive, plan_sha, "1", "1")
            e.hydrate_packs(root, drive, [candidate])
            proofs = e.approved_proofs(root, drive, {"123": candidate})
            self.assertEqual(proofs["123"], candidate["source_proof"])
            drive.cmd.side_effect = lambda *_: b"corrupt"
            with self.assertRaises((RuntimeError, ValueError)):
                e.approved_proofs(root, drive, {"123": candidate})

    def test_targeted_hydration_rejects_unpinned_plan(self):
        import pathlib
        drive = mock.Mock()
        drive.cmd.return_value = b"{}"
        with self.assertRaises(RuntimeError):
            e.hydrate_approved(pathlib.Path("."), drive, "a" * 64, "1", "1")
        drive.readback_batch.assert_not_called()

    def test_targeted_hydration_rejects_invalid_identity(self):
        import pathlib
        drive = mock.Mock()
        with self.assertRaises(RuntimeError):
            e.hydrate_approved(pathlib.Path("."), drive, "a" * 64, "../1", "1")
        drive.cmd.assert_not_called()

    def test_delete_rejects_untrusted_ids_without_network(self):
        with mock.patch.object(e.http.client, "HTTPSConnection") as conn:
            with self.assertRaises(RuntimeError):
                e.delete_exact("../123", "token")
            conn.assert_not_called()


if __name__ == "__main__":
    unittest.main()

