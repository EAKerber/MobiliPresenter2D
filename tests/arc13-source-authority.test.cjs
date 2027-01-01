"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));

// Source authority is independent of the role of an individual rendered sink.
// These bounded families correspond to the source fields collected by ARC-13.
const families = [
  { source: "app/core/private-navigation.js", authority: "fixed-navigation-label",
    roles: ["navigation-labels"], linked: ["ui-visible"] },
  { source: "app/data/catalog-data.js", authority: "product-catalog", roles: [
    "catalog-accessory-description", "catalog-accessory-title", "catalog-dimension-axis-order",
    "catalog-dimension-display", "catalog-finish-label", "catalog-handle-description",
    "catalog-handle-label", "catalog-module-benefit", "catalog-module-category",
    "catalog-module-component", "catalog-module-reference", "catalog-module-requirement",
    "catalog-module-title", "catalog-service-description", "catalog-service-title",
    "catalog-stone-description", "catalog-stone-label"
  ], linked: ["catalog-commercial"] },
  { source: "app/data/hierarchy-defaults.js", authority: "configurable-hierarchy", roles: [
    "config-default-custom-section-label", "config-default-group-label", "config-default-section-label"
  ], linked: ["v5-authorable-content"] },
  { source: "app/data/configurator-settings.js", authority: "configurable-stages",
    roles: ["config-default-stage-label"], linked: ["v5-authorable-content"] },
  { source: "app/data/scene-data.js", authority: "scene-content",
    roles: ["scene-entity-label"], linked: ["v5-authorable-content"] },
  { source: "app/data/mock-price-book.js", authority: "published-commercial-data",
    roles: ["pricebook-disclaimer", "pricebook-label"], linked: ["catalog-commercial"] },
  { source: "app/core/ui-copy.js", authority: "fixed-interface-catalog", roles: [
    "detail-heading", "error-message-source", "fixed-configurator-copy", "fixed-viewer-copy",
    "public-image-fallback-copy", "technical-drawing-copy", "video-title", "video-playback-failure"
  ], linked: ["ui-visible", "aria-accessibility", "system-message", "editorial-seo",
    "catalog-commercial", "v5-authorable-content"] }
];

test("ARC-13 source records retain their authority, owner and bounded consumers", () => {
  const inventory = read("architecture/arc13/ui-text-candidates.json");
  const byRole = new Map();
  for (const family of families) for (const role of family.roles) {
    assert.ok(!byRole.has(role), role);
    byRole.set(role, family);
  }
  const revalidation = read("docs/architecture/arc13/v10-source-revalidation.json");
  const reviewed = new Map();
  const directory = "docs/architecture/arc13";
  for (const file of fs.readdirSync(path.join(root, directory)).filter(f => f.includes("overlay") && f.endsWith(".json"))) {
    const overlay = read(directory + "/" + file);
    if (overlay.schema !== "ARC13ReviewedDispositionOverlay/1") continue;
    for (const item of overlay.items) if (item.disposition.state === "reviewed") {
      const record = revalidation.overlays[directory + "/" + file];
      const currentId = record ? record.items[item.id] : item.id;
      if (!currentId) continue;
      const prior = reviewed.get(currentId);
      assert.ok(!prior || prior === item.disposition.classification, item.id);
      reviewed.set(currentId, item.disposition.classification);
    }
  }
  const sinks = new Set(inventory.entries.map(entry => entry.id));
  for (const entry of inventory.sourceEntries) {
    assert.ok(entry.owner, entry.id);
    if (entry.classification === "diagnostic") continue;
    if (entry.classification === "unreviewed" && entry.sourceRole === "error-message-source" && entry.source !== "app/core/ui-copy.js") {
      assert.equal(entry.classification, "unreviewed", entry.id);
      assert.equal(entry.consumerLinkStatus, "manual-consumer-review", entry.id);
      assert.equal(entry.useStatus, "diagnostic-or-user-message-review", entry.id);
      assert.ok(entry.consumerEvidence?.length, entry.id);
      continue;
    }
    assert.ok(entry.routeConsumers?.length, entry.id);
    if (entry.classification === "system-message") {
      assert.equal(entry.sourceRole, "error-message-source", entry.id);
      continue;
    }
    assert.equal(entry.classification, "unreviewed", entry.id);
    const family = byRole.get(entry.sourceRole);
    assert.ok(family, entry.sourceRole);
    assert.equal(entry.source, family.source, entry.id);
    assert.ok(entry.consumerEvidence?.length, entry.id);
    if (!entry.consumerRefs?.length) {
      assert.equal(entry.consumerLinkStatus, "field-consumer-evidence", entry.id);
    }
    for (const ref of entry.consumerRefs || []) {
      assert.ok(sinks.has(ref.sinkId), entry.id);
      if (!reviewed.has(ref.sinkId)) {
        const target = read("tools/arc13/target-line-revalidation.json");
        const sink = inventory.entries.find(candidate => candidate.id === ref.sinkId);
        assert.ok(target.moves?.some(([source, line, kind, , newLine, expression]) =>
          sink.source === source && sink.line === newLine && sink.sink === kind && sink.expression === expression
        ), entry.id + ": unreviewed " + ref.sinkId);
      } else assert.ok(family.linked.includes(reviewed.get(ref.sinkId)), entry.id + ": " + ref.sinkId);
    }
  }
});
