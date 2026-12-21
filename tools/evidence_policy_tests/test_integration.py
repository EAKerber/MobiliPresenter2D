import datetime as dt
import unittest
import json
import pathlib
import tempfile
from unittest.mock import patch
import cleanup_review as c
from git_metadata_policy import metadata_index, classify


class IntegrationTest(unittest.TestCase):
    def setUp(self):
        self.sha = "a" * 40
        self.item = {"id": "87654321", "name": "variant-fidelity-12345678",
                     "run_id": "12345678", "head_sha": self.sha, "head_branch": "old",
                     "created_at": "2020-01-01T00:00:00Z"}
        self.index = metadata_index(c.References)([self.item])
        self.source = "repo@" + "b" * 40 + ":docs/architecture/register.json:1"
        self.line = '  "headSha": "' + self.sha + '",'
        self.index.add(self.source, self.line, file="docs/architecture/register.json")
        self.index.allow_commit_metadata = True
        self.cutoff = dt.datetime.now(dt.timezone.utc)

    def test_metadata_allowed_after_core_guards(self):
        self.assertEqual(classify(self.item, self.index), "commit_metadata_only")
        self.assertIsNone(c.hold_reason(self.item, None, {}, {}, self.index, self.cutoff))
        state = {"repo": {"branches": {"main": self.sha}, "open_prs": []}}
        self.assertEqual(c.hold_reason(self.item, None, state, {}, self.index, self.cutoff),
                         "current_head_or_open_pr")

    def test_direct_reference_blocks_exception(self):
        self.index.add("repo:workflow", "download-artifact " + self.item["id"],
                       file=".github/workflows/test.yml")
        self.assertEqual(classify(self.item, self.index), "direct_reference")
        self.assertIsNotNone(c.hold_reason(self.item, None, {}, {}, self.index, self.cutoff))

    def test_consumer_context_blocks_exception(self):
        index = metadata_index(c.References)([self.item])
        index.add(self.source, self.line, file="docs/architecture/register.json",
                  context="download-artifact " + self.sha)
        self.assertEqual(classify(self.item, index), "possible_consumer")


class DuplicateSelectionTest(unittest.TestCase):
    def test_preserves_original_and_rejects_singletons(self):
        with tempfile.TemporaryDirectory() as d:
            root = pathlib.Path(d)
            artifacts = [{"repo": c.r.REPO, "id": str(n)} for n in range(1, 5)]
            maps = ["same", "same", "same", "unique"]
            for artifact, value in zip(artifacts, maps):
                path = c.m.manifestfile(root, artifact)
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(json.dumps({"artifact": artifact, "restore_scope": c.RESTORE_SCOPE,
                    "members": [{"path": "a.png", "sha256": value, "size": 1}]}))
            candidates = [{"artifact": a, "references": {}} for a in (artifacts[0], artifacts[1], artifacts[3])]
            with patch.object(c.m, "read_manifest", side_effect=lambda p: json.loads(p.read_text())), \
                 patch.object(c, "eligible_members", return_value=True):
                chosen, rejected = c.select_duplicate_candidates(root, artifacts, candidates)
            self.assertEqual({x["artifact"]["id"] for x in chosen}, {"1", "2"})
            self.assertEqual({x["retained_artifact"]["id"] for x in chosen}, {"3"})
            self.assertEqual([x["artifact"]["id"] for x in rejected], ["4"])

    def test_metadata_exception_requires_opt_in(self):
        case = IntegrationTest()
        case.setUp()
        case.index.allow_commit_metadata = False
        self.assertIsNotNone(c.hold_reason(case.item, None, {}, {}, case.index, case.cutoff))


if __name__ == "__main__":
    unittest.main()
