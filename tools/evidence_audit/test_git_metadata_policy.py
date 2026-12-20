import hashlib
import unittest
from git_metadata_policy import metadata_index, classify

SHA = "a" * 40
ITEM = {"id": "12345678", "name": "visual-12345678", "run_id": "87654321", "head_sha": SHA}

class Base:
    def __init__(self, identities):
        from collections import defaultdict
        self.hits = defaultdict(list)
        self.legacy = set()

    def add(self, source, txt, file=None, closed=False, context=None):
        self.hits[SHA].append({"source": source, "sha256": hashlib.sha256(txt.encode()).hexdigest(),
                              "consumer": False, "dependency_cue": False})

class PolicyTests(unittest.TestCase):
    def make(self, file="docs/architecture/inventory.json", line=None):
        index = metadata_index(Base)([])
        index.add("repo@commit:file:1", line or '  "sha": "' + SHA + '",', file=file)
        return index

    def test_exact_metadata(self):
        self.assertEqual(classify(ITEM, self.make()), "commit_metadata_only")

    def test_direct_identifier_even_if_historical(self):
        index = self.make()
        index.legacy.add(ITEM["id"])
        self.assertEqual(classify(ITEM, index), "direct_reference")

    def test_operational_files_remain_protected(self):
        for file in ("ops/branch-dispositions.json", "tests/fixture.json", ".github/workflows/a.yml"):
            self.assertEqual(classify(ITEM, self.make(file)), "unclassified_reference")

    def test_free_text_and_consumer_remain_protected(self):
        self.assertEqual(classify(ITEM, self.make(line='"detail": "' + SHA + '"')), "unclassified_reference")
        index = self.make()
        index.hits[SHA][0]["consumer"] = True
        self.assertEqual(classify(ITEM, index), "possible_consumer")

    def test_all_hits_must_match(self):
        index = self.make()
        index.hits[SHA].append({"source": "issue", "sha256": "other"})
        self.assertEqual(classify(ITEM, index), "unclassified_reference")

if __name__ == "__main__":
    unittest.main()
