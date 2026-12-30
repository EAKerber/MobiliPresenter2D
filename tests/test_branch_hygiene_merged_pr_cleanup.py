#!/usr/bin/env python3
"""Fail-closed identity checks for merged-PR source branch cleanup."""
import unittest
import copy
import json
import os
import subprocess
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from tools.branch_hygiene_merged_pr_cleanup import merged_head_identity, cleanup
from tools import branch_hygiene_merged_pr_cleanup as subject

REPO = "EAKerber/MobiliPresenter2D"
SHA = "1" * 40
MERGE = "2" * 40


def event():
    return {
        "action": "closed",
        "pull_request": {
            "number": 281, "state": "closed", "merged": True,
            "merge_commit_sha": MERGE,
            "head": {"ref": "codex/branch-hygiene-test", "sha": SHA,
                     "repo": {"full_name": REPO}},
            "base": {"ref": "main", "repo": {"full_name": REPO}},
        },
    }


class MergedHeadIdentityTests(unittest.TestCase):
    def test_exact_merged_same_repo_main_head_is_accepted(self):
        self.assertEqual(
            merged_head_identity(event(), REPO),
            {"number": 281, "branch": "codex/branch-hygiene-test",
             "sha": SHA, "mergeSha": MERGE, "controlBranch": "main"},
        )

    def test_development_supported(self):
        payload = event()
        payload["pull_request"]["base"]["ref"] = "development"
        self.assertEqual(merged_head_identity(payload, REPO)["controlBranch"], "development")

    def test_unmerged_or_wrong_event_is_rejected(self):
        payload = event()
        payload["action"] = "opened"
        with self.assertRaises(RuntimeError):
            merged_head_identity(payload, REPO)
        payload = event()
        payload["pull_request"]["merged"] = False
        with self.assertRaises(RuntimeError):
            merged_head_identity(payload, REPO)

    def test_wrong_repo_base_or_main_head_is_rejected(self):
        for update in (
            {"base": {"ref": "feature", "repo": {"full_name": REPO}}},
            {"head": {"ref": "development", "sha": SHA, "repo": {"full_name": REPO}}},
            {"head": {"ref": "archive/retained", "sha": SHA, "repo": {"full_name": REPO}}},
            {"base": {"ref": "main", "repo": {"full_name": "other/repo"}}},
            {"head": {"ref": "main", "sha": SHA, "repo": {"full_name": REPO}}},
            {"head": {"ref": "feature", "sha": "bad", "repo": {"full_name": REPO}}},
        ):
            payload = event()
            payload["pull_request"].update(update)
            with self.subTest(update=update), self.assertRaises(RuntimeError):
                merged_head_identity(payload, REPO)



class DeleteIntentOrderingTests(unittest.TestCase):
    def test_drift_never_records_intent_or_pushes(self):
        refs = {"feature": SHA, "main": MERGE}
        primitive = subject.delete_exact_ref
        with patch.dict(primitive.__globals__, {"remote_refs": lambda: {"main": MERGE}}), \
             patch.object(subject.subprocess, "run") as push, \
             patch(__name__ + ".record_placeholder", create=True) as intent:
            with self.assertRaisesRegex(RuntimeError, "REF_DRIFT_BEFORE_DELETE"):
                primitive("feature", SHA, refs, before_delete=intent)
            intent.assert_not_called()
            push.assert_not_called()

    def test_intent_precedes_push_and_survives_uncertain_push(self):
        refs = {"feature": SHA, "main": MERGE}
        events = []
        primitive = subject.delete_exact_ref
        def failed_push(*args, **kwargs):
            events.append("push")
            raise RuntimeError("uncertain push")
        with patch.dict(primitive.__globals__, {"remote_refs": lambda: refs}), \
             patch.object(subject.subprocess, "run", side_effect=failed_push):
            with self.assertRaisesRegex(RuntimeError, "uncertain push"):
                primitive("feature", SHA, refs, before_delete=lambda: events.append("intent"))
        self.assertEqual(events, ["intent", "push"])


class RejectedDeleteReadbackTests(unittest.TestCase):
    def test_push_rejection_does_not_hide_a_live_head(self):
        branch="codex/branch-hygiene-test"
        refs={"main":MERGE,branch:SHA}
        command=["git","push",f"--force-with-lease=refs/heads/{branch}:{SHA}",
                 "origin",f":refs/heads/{branch}"]
        with patch.object(subject,"delete_exact_ref",
                          side_effect=subprocess.CalledProcessError(1,command)), \
             patch.object(subject,"remote_refs",return_value=refs):
            with self.assertRaises(subprocess.CalledProcessError):
                subject.delete_with_absence_readback(branch,SHA,refs,lambda:None)

    def test_other_command_failure_is_never_treated_as_a_delete_race(self):
        branch="codex/branch-hygiene-test"
        refs={"main":MERGE,branch:SHA}
        with patch.object(subject,"delete_exact_ref",
                          side_effect=subprocess.CalledProcessError(1,["git","fetch"])), \
             patch.object(subject,"remote_refs") as readback:
            with self.assertRaises(subprocess.CalledProcessError):
                subject.delete_with_absence_readback(branch,SHA,refs,lambda:None)
            readback.assert_not_called()


class RuntimeCleanupTests(unittest.TestCase):
    def test_final_marker_failure_preserves_deletion_readback(self):
        self.run_case(marker_failure=True)

    def run_case(self, mutate=None, proof_error=None, drift=False, ruleset=False,
                 fresh_mutate=None, fresh_ruleset=False, fresh_proof_error=None,
                 remote_drift=False, trusted_drift=False, delete_error=None,
                 observation_error=None, retry_mutate=None, marker_failure=False,
                 raced_absent=False):
        payload=event()
        payload["pull_request"]["base"]["ref"]="development"
        pr=copy.deepcopy(payload["pull_request"])
        pr["merged_at"]="2026-11-25T12:00:00Z"
        name=pr["head"]["ref"]
        refs={"main":"3"*40,"development":"4"*40,name:SHA}
        obs={"schemaVersion":"BranchObservation 0.1","repository":REPO,
             "controlBranch":"development","controlSha":refs["development"],
             "observationHash":"z"*64,"complete":True,"openPrHeads":[],"openPrBases":[],
             "branches":[{"name":n,"sha":s,"treeSha":"5"*40,"protected":False,
                          "ancestorOfControl":False} for n,s in refs.items()]}
        if mutate:
            mutate(obs)
        refs={x["name"]:x["sha"] for x in obs["branches"]}
        fresh=copy.deepcopy(obs)
        if fresh_mutate:
            fresh_mutate(fresh)
        if drift:
            fresh["branches"].append({"name":"new-work","sha":"6"*40})
        retry=copy.deepcopy(fresh)
        if retry_mutate:
            retry_mutate(retry)
        retry_refs={x["name"]:x["sha"] for x in retry["branches"]}
        disp={"schemaVersion":"BranchDispositionSet 0.1","controlBranch":"development",
              "preserveBranches":["main","development"],"terminalBranches":[]}
        attempted={"value":False}
        def current_refs():
            if raced_absent and attempted["value"]:
                return {n:s for n,s in refs.items() if n!=name}
            return {**refs,"other":"9"*40} if remote_drift else refs
        def raced_delete(branch, sha, inventory, **kwargs):
            kwargs["before_delete"]()
            attempted["value"]=True
            raise subprocess.CalledProcessError(1,["git","push",
                f"--force-with-lease=refs/heads/{branch}:{sha}","origin",
                f":refs/heads/{branch}"])
        with tempfile.TemporaryDirectory() as tmp:
            e,r=Path(tmp)/"event.json",Path(tmp)/"receipt.json"
            e.write_text(json.dumps(payload))
            with patch.dict(os.environ,{"GITHUB_TOKEN":"test","GITHUB_REPOSITORY":REPO,
                   "GITHUB_EVENT_NAME":"pull_request_target",
                   "MOBILIPRESENTER2D_BRANCH_HYGIENE_AUTHORIZED":"1"},clear=True), \
                 patch.multiple(subject, api_get=lambda *args:pr,
                   load_json=lambda *args:disp,remote_refs=current_refs,
                   verify_no_workflow_dependency=lambda *args:None,
                   verify_control_workflow_dependencies=lambda *args:None,
                   reserve_operation=lambda *args:("key",None),
                   pin_marker=lambda *args:None,
                   write_pin_marker=lambda *args:{},
                   mark_applied=lambda *args: (_ for _ in ()).throw(RuntimeError("marker failed")) if marker_failure else {}), \
                 patch.object(subject,"observe",side_effect=(
                     RuntimeError(observation_error) if observation_error else [obs,fresh,retry])), \
                 patch.object(subject.subprocess,"run",return_value=SimpleNamespace(stdout="9"*40 if trusted_drift else refs["main"],returncode=0)), \
                 patch.object(subject,"verify_no_rulesets",side_effect=(
                     RuntimeError("RULESETS_REQUIRE_REVIEW") if ruleset else
                     [None, RuntimeError("RULESETS_REQUIRE_REVIEW")] if fresh_ruleset else None)), \
                 patch.object(subject,"verify_squash_merge",return_value={"proof":"SQUASH_TREE_IDENTICAL"},
                              side_effect=(RuntimeError(proof_error) if proof_error else
                                  [{"proof":"SQUASH_TREE_IDENTICAL"}, RuntimeError(fresh_proof_error)]
                                  if fresh_proof_error else None)), \
                 patch.object(subject,"reserve_operation",return_value=("key",None)) as reserve, \
                 patch.object(subject,"write_pin_marker") as marker, \
                 patch.object(subject,"delete_exact_ref",return_value={n:s for n,s in refs.items() if n!=name},
                              side_effect=(raced_delete if raced_absent else
                                           [RuntimeError(delete_error), {n:s for n,s in retry_refs.items() if n!=name}]
                                           if delete_error and retry_mutate else
                                           RuntimeError(delete_error) if delete_error else None)) as delete:
                if raced_absent:
                    if marker_failure:
                        with self.assertRaisesRegex(RuntimeError,"marker failed"):
                            cleanup(e,r)
                        receipt=json.loads(r.read_text())
                        self.assertEqual(receipt["result"],"ABSENT_RECEIPT_PENDING")
                        self.assertEqual(receipt["status"],"FAIL")
                        self.assertFalse(receipt["deleted"])
                        self.assertEqual(receipt["readback"],"PASS")
                        return receipt
                    result=cleanup(e,r)
                    self.assertEqual(result,json.loads(r.read_text()))
                    self.assertEqual(result["result"],"ALREADY_ABSENT")
                    self.assertEqual(result["readback"],"PASS")
                    self.assertFalse(result["deleted"])
                    self.assertTrue(attempted["value"])
                    marker.assert_called()
                    delete.assert_called_once()
                    return result
                if drift:
                    result=cleanup(e,r)
                    self.assertEqual(result["result"],"PRESERVED")
                    self.assertEqual(result["reason"],"INVENTORY_CHANGED_DURING_PROOF")
                    self.assertEqual(result,json.loads(r.read_text()))
                    delete.assert_not_called()
                    reserve.assert_not_called()
                    return result
                if observation_error:
                    result=cleanup(e,r)
                    self.assertEqual(result["result"],"PRESERVED")
                    self.assertEqual(result["reason"],"INVENTORY_CHANGED_DURING_OBSERVATION")
                    delete.assert_not_called()
                    reserve.assert_not_called()
                    return result
                if fresh_ruleset or fresh_proof_error:
                    with self.assertRaisesRegex(RuntimeError, "RULESETS_REQUIRE_REVIEW" if fresh_ruleset else fresh_proof_error):
                        cleanup(e,r)
                    delete.assert_not_called()
                    reserve.assert_not_called()
                    marker.assert_not_called()
                    return None
                if marker_failure:
                    with self.assertRaisesRegex(RuntimeError, "marker failed"):
                        cleanup(e,r)
                    receipt=json.loads(r.read_text())
                    self.assertEqual(receipt["result"],"DELETED_RECEIPT_PENDING")
                    self.assertEqual(receipt["status"],"FAIL")
                    self.assertTrue(receipt["deleted"])
                    self.assertEqual(receipt["readback"],"PASS")
                    self.assertEqual(receipt["markerFailure"],"finalization_failed")
                    delete.assert_called_once()
                    return receipt
                result=cleanup(e,r)
                self.assertEqual(result,json.loads(r.read_text()))
                if delete_error and not retry_mutate:
                    self.assertEqual(result["result"],"PRESERVED")
                    self.assertEqual(result["reason"],"INVENTORY_CHANGED_BEFORE_DELETE")
                    self.assertFalse(result["deleted"])
                    delete.assert_called_once()
                    return result
                if result["deleted"] and retry_mutate:
                    self.assertEqual(delete.call_count,2)
                    self.assertEqual(delete.call_args.args, (name,SHA,retry_refs))
                    self.assertTrue(delete.call_args.kwargs["allow_unrelated_drift"])
                    self.assertTrue(callable(delete.call_args.kwargs["before_delete"]))
                elif result["deleted"] or (delete_error and retry_mutate):
                    delete.assert_called_once()
                    self.assertEqual(delete.call_args.args, (name,SHA,refs))
                    self.assertTrue(delete.call_args.kwargs["allow_unrelated_drift"])
                    self.assertTrue(callable(delete.call_args.kwargs["before_delete"]))
                else:
                    delete.assert_not_called()
                    if fresh_mutate:
                        reserve.assert_not_called()
                        marker.assert_not_called()
                return result

    def test_exact_development_merge_uses_common_lease_primitive(self):
        self.assertEqual(self.run_case()["result"],"DELETED")

    def test_external_deletion_during_leased_push_is_read_back_without_claiming_it(self):
        self.run_case(raced_absent=True)

    def test_external_deletion_with_failed_final_marker_keeps_absence_receipt(self):
        self.run_case(raced_absent=True,marker_failure=True)

    def test_partial_tree_and_ruleset_preserve(self):
        self.assertEqual(self.run_case(proof_error="SQUASH_TREE_MISMATCH:example")["result"],"PRESERVED")
        self.assertEqual(self.run_case(ruleset=True)["result"],"PRESERVED")

    def test_moved_open_and_protected_preserve(self):
        name=event()["pull_request"]["head"]["ref"]
        for change in (
            lambda o:o["branches"][-1].update(sha="9"*40),
            lambda o:o["openPrHeads"].append(name),
            lambda o:o["openPrBases"].append(name),
            lambda o:o["branches"][-1].update(protected=True)):
            with self.subTest(change=change):
                self.assertEqual(self.run_case(mutate=change)["result"],"PRESERVED")

    def test_new_protection_or_open_pr_after_initial_proof_preserves(self):
        name=event()["pull_request"]["head"]["ref"]
        for change in (
            lambda o:o["branches"][-1].update(protected=True),
            lambda o:o["openPrHeads"].append(name),
            lambda o:o["openPrBases"].append(name),
        ):
            with self.subTest(change=change):
                result=self.run_case(fresh_mutate=change)
                self.assertEqual(result["result"],"PRESERVED")
                self.assertEqual(result["reason"],"NEW_PROTECTION_OR_OPEN_PR")
                self.assertEqual(result["readback"],"NOT_APPLIED")

    def test_ruleset_or_preservation_proof_changes_after_initial_proof_block(self):
        self.run_case(fresh_ruleset=True)
        self.run_case(fresh_proof_error="SQUASH_TREE_MISMATCH:late")

    def test_concurrent_drift_blocks(self):
        self.run_case(drift=True)
        self.assertEqual(self.run_case(remote_drift=True)["reason"],"INVENTORY_CHANGED_BEFORE_PROOF")
        self.assertEqual(self.run_case(trusted_drift=True)["reason"],"TRUSTED_MAIN_CHANGED")
        self.assertEqual(self.run_case(observation_error="branch SHA mismatch: example")["result"],"PRESERVED")
        self.assertEqual(self.run_case(delete_error="REF_DRIFT_BEFORE_DELETE:codex/branch-hygiene-test")["result"],"PRESERVED")
        with self.assertRaisesRegex(RuntimeError,"REF_READBACK_FAILED"):
            self.run_case(delete_error="REF_READBACK_FAILED: example")

    def test_predelete_unrelated_drift_rechecks_before_retry(self):
        error="REF_DRIFT_BEFORE_DELETE:codex/branch-hygiene-test"
        result=self.run_case(delete_error=error, retry_mutate=lambda o:o["branches"].append(
            {"name":"other","sha":"9"*40,"protected":False}))
        self.assertEqual(result["result"],"DELETED")

    def test_predelete_recheck_preserves_changed_target_or_control(self):
        error="REF_DRIFT_BEFORE_DELETE:codex/branch-hygiene-test"
        name=event()["pull_request"]["head"]["ref"]
        for branch in (name,"main","development"):
            def change(observation):
                next(x for x in observation["branches"] if x["name"]==branch)["sha"]="9"*40
            with self.subTest(branch=branch):
                result=self.run_case(delete_error=error, retry_mutate=change)
                self.assertEqual(result["result"],"PRESERVED")
                self.assertFalse(result["deleted"])

    def test_predelete_recheck_preserves_new_protection_or_open_pr(self):
        error="REF_DRIFT_BEFORE_DELETE:codex/branch-hygiene-test"
        name=event()["pull_request"]["head"]["ref"]
        for change in (
            lambda o:next(x for x in o["branches"] if x["name"]==name).update(protected=True),
            lambda o:o["openPrHeads"].append(name),
            lambda o:o["openPrBases"].append(name),
        ):
            def mutate(observation):
                observation["branches"].append({"name":"other","sha":"9"*40,"protected":False})
                change(observation)
            with self.subTest(change=change):
                result=self.run_case(delete_error=error,retry_mutate=mutate)
                self.assertEqual(result["result"],"PRESERVED")
                self.assertEqual(result["reason"],"NEW_PROTECTION_OR_OPEN_PR")
                self.assertFalse(result["deleted"])

    def test_applied_cleanup_preserves_recreated_exact_head(self):
        payload=event()
        pr=copy.deepcopy(payload["pull_request"])
        pr["merged_at"]="2026-11-25T12:00:00Z"
        name=pr["head"]["ref"]
        refs={"main":"3"*40,"development":"4"*40,name:SHA}
        obs={"schemaVersion":"BranchObservation 0.1","repository":REPO,
             "controlBranch":"development","controlSha":refs["development"],
             "observationHash":"z"*64,"complete":True,"openPrHeads":[],"openPrBases":[],
             "branches":[{"name":n,"sha":s,"treeSha":"5"*40,"protected":False,
                          "ancestorOfControl":False} for n,s in refs.items()]}
        disp={"schemaVersion":"BranchDispositionSet 0.1","controlBranch":"development",
              "preserveBranches":["main","development"],"terminalBranches":[]}
        with tempfile.TemporaryDirectory() as tmp:
            event_path,receipt_path=Path(tmp)/"event.json",Path(tmp)/"receipt.json"
            event_path.write_text(json.dumps(payload))
            with patch.dict(os.environ,{"GITHUB_TOKEN":"test","GITHUB_REPOSITORY":REPO,
                   "GITHUB_EVENT_NAME":"pull_request_target","GITHUB_RUN_ID":"run-2",
                   "GITHUB_SHA":"7"*40,
                   "MOBILIPRESENTER2D_BRANCH_HYGIENE_AUTHORIZED":"1"},clear=True), \
                 patch.multiple(subject,api_get=lambda *args:pr,load_json=lambda *args:disp,
                   remote_refs=lambda:refs,verify_no_workflow_dependency=lambda *args:None,
                   verify_control_workflow_dependencies=lambda *args:None,
                   reserve_operation=lambda *args:("key",{"runId":"run-1"}),
                   pin_marker=lambda *args:None,write_pin_marker=lambda *args:{},
                   mark_applied=lambda *args:{}), \
                 patch.object(subject,"observe",return_value=obs), \
                 patch.object(subject.subprocess,"run",return_value=SimpleNamespace(stdout=refs["main"],returncode=0)), \
                 patch.object(subject,"verify_no_rulesets"), \
                 patch.object(subject,"verify_squash_merge",return_value={"proof":"SQUASH_TREE_IDENTICAL"}), \
                 patch.object(subject,"delete_exact_ref") as delete:
                result=cleanup(event_path,receipt_path)
                self.assertEqual(result["result"],"PRESERVED")
                self.assertEqual(result["reason"],"CONSUMED_HEAD_RECREATED")
                delete.assert_not_called()

    def test_no_authorization_blocks_before_reading_event(self):
        for env in ({},
                    {"GITHUB_EVENT_NAME":"pull_request_target", "GITHUB_TOKEN":"test", "GITHUB_REPOSITORY":REPO},
                    {"GITHUB_EVENT_NAME":"pull_request", "GITHUB_TOKEN":"test", "GITHUB_REPOSITORY":REPO,
                     "MOBILIPRESENTER2D_BRANCH_HYGIENE_AUTHORIZED":"1"}):
            with self.subTest(env=env), patch.dict(os.environ,env,clear=True):
                with patch.object(subject,"api_get") as api, patch.object(subject,"delete_exact_ref") as delete:
                    with self.assertRaisesRegex(RuntimeError,"AUTHORIZATION_MISSING"):
                        cleanup(Path("unread-event"),Path("unwritten-receipt"))
                    api.assert_not_called()
                    delete.assert_not_called()


if __name__ == "__main__":
    unittest.main()
