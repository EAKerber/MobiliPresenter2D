"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");

test("ARC-13 occurrence reviews cover the generated inventory without silent conflicts", () => {
  const read = file => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
  const inventory = read("architecture/arc13/ui-text-candidates.json");
  const folder = "docs/architecture/arc13";
  const reviews = new Map();
  for (const name of fs.readdirSync(path.join(root, folder)).filter(n => n.includes("overlay") && n.endsWith(".json"))) {
    const overlay = read(folder + "/" + name);
    if (overlay.schema !== "ARC13ReviewedDispositionOverlay/1") continue;
    for (const item of overlay.items) {
      const records = reviews.get(item.id) || [];
      records.push({ name, disposition: item.disposition });
      reviews.set(item.id, records);
    }
  }
  const ids = new Set(inventory.entries.map(entry => entry.id));
  assert.equal(ids.size, inventory.entries.length, "generated IDs must be unique");
  assert.deepEqual([...reviews.keys()].sort(), [...ids].sort(), "every generated occurrence needs a disposition");
  for (const [id, records] of reviews) {
    for (const { disposition } of records) {
      assert.ok(disposition.rationale, id + " needs a rationale");
      assert.equal(disposition.state === "held", disposition.classification === "unknown", id);
    }
    if (records.length > 1) {
      assert.equal(records.length, 2, id + " has unexpected overlapping reviews");
      assert.ok(records.some(r => r.name.startsWith("loc006-admin-runtime-copy-reviewed-overlay")), id);
      assert.ok(records.some(r => r.name.startsWith("loc006-admin-runtime-role-correction-reviewed-overlay")), id);
      const corrected = records.find(r => r.name.startsWith("loc006-admin-runtime-role-correction-reviewed-overlay"));
      assert.equal(corrected.disposition.state, "reviewed", id);
    }
  }
});
