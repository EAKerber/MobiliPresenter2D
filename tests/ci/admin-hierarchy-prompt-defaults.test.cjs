"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../..");

test("Admin stage prompts agree with interface labels for each stage kind", () => {
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(root, "app/admin/admin.js"), "utf8");
  const start = source.indexOf('byId("addStageButton").addEventListener');
  const end = source.indexOf('byId("addMaterialButton").addEventListener', start);
  assert.ok(start >= 0 && end > start);
  const copy = require("../../app/core/ui-copy.js").admin.hierarchyEditor;
  for (const [kind, expected] of [
    ["custom", copy.newStageDefaults.custom], ["finishes", copy.newStageDefaults.finishes], ["services", copy.newStageDefaults.services], ["unknown", copy.newStageDefaults.custom]
  ]) {
    let handler, prompt;
    const context = {
      byId: id => id === "addStageButton"
        ? { addEventListener: (_, callback) => { handler = callback; } }
        : { value: kind },
      model: { stages: [] }, hierarchyEditorCopy: copy,
      window: { prompt: (...args) => { prompt = args; return null; } }
    };
    vm.runInNewContext(source.slice(start, end), context);
    handler();
    assert.deepEqual(prompt, [copy.newStagePrompt, expected], kind);
  }
});


test("Admin group prompts preserve authored labels and localize the empty fallback", () => {
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(root, "app/admin/admin.js"), "utf8");
  const start = source.indexOf("  const splitSection = event.target.closest");
  const end = source.indexOf("  const mergeSection =", start);
  assert.ok(start >= 0 && end > start);
  const copy = require("../../app/core/ui-copy.js").admin.hierarchyEditor;
  for (const [sectionLabel, expected] of [["Seção editada", "Seção editada"], ["", copy.newGroupDefault]]) {
    let prompt;
    const context = {
      model: { stages: [{ id: "stage", groups: [{ id: "group", sections: [{ id: "section", label: sectionLabel }] }] }] },
      hierarchyEditorCopy: copy,
      window: { prompt: (...args) => { prompt = args; return null; } }
    };
    vm.runInNewContext("function handle(event) {" + source.slice(start, end) + "} ; globalThis.handle = handle;", context);
    context.handle({ target: { closest: () => ({ dataset: { splitHierarchySection: "stage|group|section" } }) } });
    assert.deepEqual(prompt, [copy.newGroupPrompt, expected]);
  }
});
