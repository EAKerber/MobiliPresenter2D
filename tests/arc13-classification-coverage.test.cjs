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


test("Viewer data errors link to the fixed localized startup alert", () => {
  const inventory = JSON.parse(fs.readFileSync(path.join(root, "architecture/arc13/ui-text-candidates.json"), "utf8"));
  const sources = inventory.sourceEntries.filter(item => item.source === "app/viewer/public-data.js"
    && item.sourceRole === "error-message-source");
  assert.deepEqual(sources.map(item => item.line).sort((a, b) => a - b), [24, 32, 35, 39, 45, 52, 63, 73, 80, 85]);
  const sinks = new Map(inventory.entries.map(item => [item.id, item]));
  for (const item of sources) {
    assert.equal(item.consumerLinkStatus, "fixed-fallback-only");
    assert.equal(item.failureFallbackRefs.length, 1);
    const ref = item.failureFallbackRefs[0], sink = sinks.get(ref.sinkId);
    assert.ok(sink, item.id);
    assert.equal(ref.source, "app/viewer/viewer.js");
    assert.equal(ref.line, 209);
    assert.match(ref.expression, /viewerCopy\("unavailable"/);
    assert.equal(sink.source, ref.source);
    assert.equal(sink.line, ref.line);
  }
});

test("Viewer startup adapter errors link to the startup alert only where proven", () => {
  const inventory = JSON.parse(fs.readFileSync(path.join(root, "architecture/arc13/ui-text-candidates.json"), "utf8"));
  const sources = inventory.sourceEntries.filter(item => item.source === "app/viewer/scene-adapters.js"
    && item.sourceRole === "error-message-source");
  const linked = sources.filter(item => item.consumerLinkStatus === "fixed-fallback-only");
  assert.deepEqual(linked.map(item => item.line).sort((a, b) => a - b),
    [248, 254, 257, 267, 283, 285, 303, 309, 315, 324, 335, 346]);
  for (const item of linked) {
    assert.equal(item.failureFallbackRefs.length, 1);
    assert.equal(item.failureFallbackRefs[0].source, "app/viewer/viewer.js");
    assert.equal(item.failureFallbackRefs[0].line, 209);
    assert.ok(inventory.entries.some(sink => sink.id === item.failureFallbackRefs[0].sinkId));
  }
  for (const line of [109, 197]) {
    const item = sources.find(source => source.line === line);
    assert.equal(item.classification, "diagnostic");
    assert.notEqual(item.consumerLinkStatus, "fixed-fallback-only");
  }
});

test("runtime failure boundaries retain exact localized consumer links", () => {
  const inventory = JSON.parse(fs.readFileSync(path.join(root, "architecture/arc13/ui-text-candidates.json"), "utf8"));
  const sinks = new Map(inventory.entries.map(item => [item.id, item]));
  const cases = [
    ["app/app.js", [2724, 2725, 2900], ["app/app.js:2686"]],
    ["app/core/private-navigation.js", [86], ["app/core/private-navigation.js:66"]],
    ["app/core/private-navigation.js", [232], ["app/core/private-navigation.js:131"]],
    ["app/core/public-video-fullscreen.js", [52, 61], ["app/core/public-video-fullscreen.js:66"]],
    ["app/access/manage.js", [71, 76], ["app/access/manage.js:153", "app/access/manage.js:172", "app/access/manage.js:223"]],
    ["app/core/admin-bootstrap-retry.mjs", [82, 85], ["app/admin/admin.js:1808", "app/admin/admin.js:2586"]],
    ["app/core/published-buyer-projection.js", [14, 18, 39, 204], ["app/app.js:2686"]],
    ["app/landing/landing.js", [255], ["app/index.html:67"]]
  ];
  for (const [source, lines, targets] of cases) for (const line of lines) {
    const item = inventory.sourceEntries.find(entry => entry.source === source && entry.line === line
      && entry.sourceRole === "error-message-source");
    assert.ok(item, source + ":" + line);
    assert.equal(item.consumerLinkStatus, "fixed-fallback-only", item.id);
    assert.deepEqual(item.failureFallbackRefs.map(ref => ref.source + ":" + ref.line).sort(), [...targets].sort());
    for (const ref of item.failureFallbackRefs) {
      const sink = sinks.get(ref.sinkId);
      assert.ok(sink, item.id + " has an existing sink");
      assert.equal(sink.source, ref.source);
      assert.equal(sink.line, ref.line);
    }
  }
});
