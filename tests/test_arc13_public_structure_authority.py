import json
import unittest
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "docs/architecture/arc13/loc002-public-structure-authority"


class Structure(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = Counter()
        self.stack = []
        self.named_glyphs = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids[attrs["id"]] += 1
        if tag not in {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}:
            self.stack.append((tag, attrs))

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == tag:
                del self.stack[index:]
                break

    def handle_data(self, data):
        value = data.strip()
        if value and any(attrs.get("aria-hidden") == "true" or (tag == "button" and attrs.get("aria-label"))
                         for tag, attrs in self.stack):
            self.named_glyphs.add(value)


class PublicStructureAuthority(unittest.TestCase):
    def test_all_non_catalog_occurrences_are_classified_and_references_resolve(self):
        overlay = json.loads(Path(str(BASE) + "-reviewed-overlay-2026-12-22.json").read_text(encoding="utf-8"))
        review = json.loads(Path(str(BASE) + "-review-2026-12-22.json").read_text(encoding="utf-8"))
        inventory = json.loads((ROOT / "architecture/arc13/ui-text-candidates.json").read_text(encoding="utf-8"))
        sources = {}
        for source in overlay["pinnedSources"]:
            page = Structure()
            page.feed((ROOT / source).read_text(encoding="utf-8"))
            sources[source] = page
        entries = [e for e in inventory["entries"] if e["source"] in sources
                   and e["authoring"]["origin"]["kind"] != "catalog-key"]
        items = {item["id"]: item for item in overlay["items"]}
        self.assertEqual(len(entries), len(items))
        for entry in entries:
            with self.subTest(id=entry["id"]):
                disposition = items[entry["id"]]["disposition"]
                rule = disposition["rationale"].rsplit("Rule: ", 1)[1].rstrip(".")
                self.assertEqual(disposition["classification"], review["rules"][rule]["classification"])
                if rule == "references":
                    for target in entry["value"].split():
                        self.assertEqual(sources[entry["source"]].ids[target], 1, target)
                elif rule == "symbols":
                    self.assertIn(entry["value"], sources[entry["source"]].named_glyphs)
                elif rule == "ordinals":
                    self.assertIn(entry["value"], {"01", "02", "03", "04", "05", "06"})
                elif rule == "statistic":
                    self.assertIn(entry["value"], {"200", "+"})
                else:
                    self.fail(rule)


if __name__ == "__main__":
    unittest.main()
