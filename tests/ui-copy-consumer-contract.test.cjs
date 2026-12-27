"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const catalog = require("../app/core/ui-copy.js");

// Literal calls only. Dynamic keys and authored data are covered by their
// consumer-specific behavior tests.
const consumers = [
  ["app/app.js", { uiCopy: "", finishCopy: "configurator.finishSwatches." }],
  ["app/core/private-navigation.js", { copy: "" }],
  ["app/core/ui-theme.js", { getCopy: "" }],
  ["app/access/access.js", { copy: "" }],
  ["app/access/manage.js", { accessCopy: "accessManagement." }],
  ["app/viewer/scene-adapters.js", { sceneCopy: "viewer.scene." }],
  ["app/viewer/technical-views.js", { copy: "viewer.technical." }],
  ["app/viewer/viewer.js", {
    viewerCopy: "viewer.state.", viewerText: "viewer.",
    viewerViewCopy: "viewer.views.", viewerSceneCopy: "viewer.scene."
  }],
  ["app/core/technical-drawings.js", { copy: "technicalDrawings." }]
];

for (const [source, wrappers] of consumers) {
  test(source + " literal copy fallbacks match the canonical catalog", () => {
    const text = fs.readFileSync(path.resolve(__dirname, "..", source), "utf8");
    const calls = [...text.matchAll(/\b([A-Za-z]+)\(\s*("(?:[^"\\]|\\.)*")\s*,\s*("(?:[^"\\]|\\.)*")(?=\s*[,\)])/g)];
    for (const [wrapper, prefix] of Object.entries(wrappers)) {
      const scoped = calls.filter(call => call[1] === wrapper);
      assert.ok(scoped.length, source + ": missing literal calls for " + wrapper);
      for (const [, , keyLiteral, fallbackLiteral] of scoped) {
        const key = prefix + JSON.parse(keyLiteral);
        const value = key.split(".").reduce((item, part) => item?.[part], catalog);
        assert.equal(typeof value, "string", source + ": " + key);
        assert.equal(value, JSON.parse(fallbackLiteral), source + ": " + key);
      }
    }
  });
}
