#!/usr/bin/env python3
"""Tests for Git-backed one-shot consumption receipts."""
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

from tools.branch_hygiene_consumption import (
    TAGGER_EMAIL,
    TAGGER_NAME,
    create_annotated_tag,
)


class AnnotatedTagIdentityTests(unittest.TestCase):
    def test_tag_creation_does_not_depend_on_runner_user_config(self):
        with tempfile.TemporaryDirectory() as temporary:
            repository = Path(temporary)
            empty_config = repository / "empty.gitconfig"
            empty_config.write_text("", encoding="utf-8")
            env = os.environ.copy()
            env.update({
                "GIT_CONFIG_GLOBAL": str(empty_config),
                "GIT_CONFIG_SYSTEM": str(empty_config),
                "GIT_CONFIG_NOSYSTEM": "1",
                "GIT_TERMINAL_PROMPT": "0",
            })
            for key in (
                "GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL",
                "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL",
            ):
                env.pop(key, None)

            subprocess.run(
                ["git", "init", "--quiet", str(repository)],
                check=True, capture_output=True, text=True, env=env,
            )
            subprocess.run(
                [
                    "git", "-c", "user.name=Fixture", "-c",
                    "user.email=fixture@example.invalid",
                    "-C", str(repository), "commit", "--allow-empty",
                    "-m", "fixture",
                ],
                check=True, capture_output=True, text=True, env=env,
            )
            commit_sha = subprocess.run(
                ["git", "-C", str(repository), "rev-parse", "HEAD"],
                check=True, capture_output=True, text=True, env=env,
            ).stdout.strip()

            create_annotated_tag(
                "consumption-marker-test", '{"stage":"reservation"}',
                commit_sha, cwd=str(repository), env=env,
            )
            tag_object = subprocess.run(
                ["git", "-C", str(repository), "cat-file", "-p", "refs/tags/consumption-marker-test"],
                check=True, capture_output=True, text=True, env=env,
            ).stdout
            self.assertIn(
                f"tagger {TAGGER_NAME} <{TAGGER_EMAIL}>",
                tag_object,
            )
            self.assertIn(f"object {commit_sha}", tag_object)


class MarkerRetryTests(unittest.TestCase):
    def test_retry_only_after_absent_readback(self):
        from unittest.mock import patch
        from types import SimpleNamespace
        from tools import branch_hygiene_consumption as markers
        key = "a" * 64
        sha = "b" * 40
        identity = {"number": 1}
        expected = {
            "schemaVersion": markers.SCHEMA, "key": key, "repository": "owner/repo",
            "flow": "test", "identity": identity, "runId": "123", "commitSha": sha,
            "stage": "applied",
        }
        with patch.object(markers, "read_marker", side_effect=[None, None, expected]), \
             patch.object(markers, "create_annotated_tag"), patch.object(markers, "_git"), \
             patch.object(markers.time, "sleep") as delay, \
             patch.object(markers.subprocess, "run", side_effect=[
                 SimpleNamespace(returncode=1), SimpleNamespace(returncode=0)
             ]) as push:
            self.assertEqual(markers.write_marker(key, "applied", "owner/repo", "test",
                                                  identity, "123", sha), expected)
            self.assertEqual(push.call_count, 2)
            delay.assert_called_once()
            self.assertIn("--force-with-lease=", push.call_args.args[0][2])

    def test_conflicting_readback_is_never_retried(self):
        from unittest.mock import patch
        from types import SimpleNamespace
        from tools import branch_hygiene_consumption as markers
        with patch.object(markers, "read_marker", side_effect=[None, {"stage": "other"}]), \
             patch.object(markers, "create_annotated_tag"), patch.object(markers, "_git"), \
             patch.object(markers.subprocess, "run", return_value=SimpleNamespace(returncode=1)) as push:
            with self.assertRaisesRegex(RuntimeError, "CONSUMPTION_MARKER_CREATE_FAILED:applied"):
                markers.write_marker("a" * 64, "applied", "owner/repo", "test",
                                     {"number": 1}, "123", "b" * 40)
            self.assertEqual(push.call_count, 1)


    def test_failed_push_reports_only_a_safe_category(self):
        from unittest.mock import patch
        from types import SimpleNamespace
        from tools import branch_hygiene_consumption as markers
        cases = (
            ("Authentication failed: token=secret", "authentication"),
            ("GH013: repository rule violation", "repository_rule"),
            ("permission denied", "permission"),
            ("stale info", "ref_conflict"),
            ("connection timed out", "transport"),
            ("unexpected private output", "unknown"),
        )
        for message, category in cases:
            self.assertEqual(markers._push_failure_category(message), category)
        with patch.object(markers, "read_marker", side_effect=[None, None, None]), \
             patch.object(markers, "create_annotated_tag"), patch.object(markers, "_git"), \
             patch.object(markers.time, "sleep"), patch.object(markers.subprocess, "run",
                 return_value=SimpleNamespace(returncode=1, stderr=cases[0][0])):
            with self.assertRaisesRegex(RuntimeError, "^CONSUMPTION_MARKER_CREATE_FAILED:applied:authentication$"):
                markers.write_marker("a" * 64, "applied", "owner/repo", "test",
                                     {"number": 1}, "123", "b" * 40)

if __name__ == "__main__":
    unittest.main()
