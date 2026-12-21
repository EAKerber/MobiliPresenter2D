"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const catalog = require("../app/core/ui-copy.js").configurator;
const source = fs.readFileSync(require.resolve("../app/app.js"), "utf8");
test("configurator detail, selection, summary and custom stage preserve catalog fallbacks", () => {
  const calls = [...source.matchAll(/uiCopy\(("(?:[^"\\]|\\.)*"),\s*("(?:[^"\\]|\\.)*")\)/g)]
    .map(match => [JSON.parse(match[1]), JSON.parse(match[2])]);
  for (const group of ["moduleDetail", "selectionState", "summary", "customStage", "moduleViews", "controls", "feedback", "navigation", "valueState"]) {
    const prefix = "configurator." + group + ".";
    const scoped = calls.filter(([key]) => key.startsWith(prefix));
    assert.deepEqual([...new Set(scoped.map(([key]) => key.slice(prefix.length)))].sort(), Object.keys(catalog[group]).sort());
    for (const [key, fallback] of scoped) assert.equal(fallback, catalog[group][key.slice(prefix.length)], key);
  }
});
