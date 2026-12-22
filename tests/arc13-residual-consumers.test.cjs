"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");

test("every ARC-13 occurrence has a reviewed or explicitly held disposition", () => {
  const inventory = require("../architecture/arc13/ui-text-candidates.json");
  const directory = path.join(root, "docs/architecture/arc13");
  const dispositions = new Map();
  for (const file of fs.readdirSync(directory).filter(name => name.includes("reviewed-overlay") && name.endsWith(".json"))) {
    const overlay = JSON.parse(fs.readFileSync(path.join(directory, file), "utf8"));
    for (const item of overlay.items || []) {
      const states = dispositions.get(item.id) || new Set();
      states.add(item.disposition.state);
      dispositions.set(item.id, states);
    }
  }
  const missing = inventory.entries.filter(entry => {
    const states = dispositions.get(entry.id);
    return !states || !(states.has("reviewed") || states.has("held"));
  });
  assert.deepEqual(missing.map(({ source, line, id }) => ({ source, line, id })), []);
});
