"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");

test("Admin material counts agree with zero, one and multiple selections", () => {
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(root, "app/admin/admin.js"), "utf8");
  const start = source.indexOf("function appendMaterialAvailabilityList(");
  const helper = source.indexOf("function materialCountLabel(");
  const end = source.indexOf("function reconcileInitialMaterials(", start);
  assert.ok(start >= 0 && end > start && helper > end);
  const copy = require("../app/core/ui-copy.js");
  const makeNode = () => ({ children: [], style: {}, dataset: {}, append(...nodes) { this.children.push(...nodes); } });
  const context = { document: { createElement: makeNode, createTextNode: text => text },
    materialAvailabilityCopy: copy.admin.materials, MATERIALS_PER_PAGE: 10, materialAvailabilityPage: 0, renderPager() {} };
  vm.runInNewContext(source.slice(start, end) + source.slice(helper) + "; Object.assign(globalThis, {appendMaterialAvailabilityList, makeMaterialCheckboxDropdown});", context);
  for (const [count, available, selected] of [[0, "disponíveis", "selecionados"], [1, "disponível", "selecionado"], [2, "disponíveis", "selecionados"]]) {
    const ids = Array.from({ length: count }, (_, i) => String(i));
    const parent = makeNode();
    context.appendMaterialAvailabilityList(parent, "Materiais", [], ids, "group");
    assert.equal(parent.children[0].children[0].textContent, `Materiais · ${count} ${available}`);
    const dropdown = context.makeMaterialCheckboxDropdown("Materiais", [], ids, "group");
    assert.equal(dropdown.children[0].textContent, `Materiais · ${count} ${selected}`);
  }
});
