"""Conservative recognition of commit metadata in architecture inventories."""
import hashlib
import re

FIELD = re.compile(
    r'^\s*"(?:sha|headSha|head_sha|commitSha|commit_sha)"\s*:\s*"([0-9a-f]{40})"\s*,?\s*$'
)

def metadata_index(base):
    class MetadataIndex(base):
        def __init__(self, identities):
            super().__init__(identities)
            self.commit_metadata = set()

        def add(self, source, txt, file=None, closed=False, context=None):
            super().add(source, txt, file=file, closed=closed, context=context)
            if not file or not file.startswith(("docs/architecture/", "docs/work/")):
                return
            if not file.endswith(".json") or "\n" in txt:
                return
            match = FIELD.fullmatch(txt)
            if match:
                digest = hashlib.sha256(txt.encode()).hexdigest()
                self.commit_metadata.add((source, digest, match.group(1)))

    return MetadataIndex

def classify(item, index):
    """Return a review classification only. Never authorize deletion."""
    keys = (item["id"], item["name"].lower(), item["run_id"])
    if any(index.hits.get(key) or key in index.legacy for key in keys):
        return "direct_reference"
    sha = item["head_sha"]
    hits = index.hits.get(sha, [])
    if not hits:
        return "no_commit_metadata"
    for hit in hits:
        if hit.get("consumer") or hit.get("dependency_cue"):
            return "possible_consumer"
        if (hit["source"], hit["sha256"], sha) not in getattr(index, 'commit_metadata', set()):
            return "unclassified_reference"
    return "commit_metadata_only"
