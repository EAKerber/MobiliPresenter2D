import datetime as dt
import unittest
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


if __name__ == "__main__":
    unittest.main()
