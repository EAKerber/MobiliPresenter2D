"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const copy = require("../../app/core/ui-copy.js");
const html = fs.readFileSync(require.resolve("../../app/admin.html"), "utf8");
const source = fs.readFileSync(require.resolve("../../app/admin/admin.js"), "utf8");
const roots = {
  "admin-auth-copy": copy.admin.authentication,
  "admin-shell-copy": copy.admin.shell,
  "admin-shell-aria-label": copy.admin.shell,
  "admin-shell-alt": copy.admin.shell,
  "admin-materials-copy": copy.admin.materials.librarySection,
  "admin-publication-copy": copy.admin.publication
};
const attributeFor = { "admin-shell-aria-label": "aria-label", "admin-shell-alt": "alt" };
const resolve = (root, path) => path.split(".").reduce((value, key) => value?.[key], root);
const camel = name => name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());

test("Admin static copy resolves every declared binding through the real handlers", () => {
  const elements = new Map(Object.keys(roots).map(name => [name, []]));
  for (const tag of html.matchAll(/<([a-z][\w-]*)\b([^<>]*)>/gi)) {
    const attrs = Object.fromEntries([...tag[2].matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
    for (const [name, root] of Object.entries(roots)) {
      const key = attrs["data-" + name];
      if (key === undefined) continue;
      const expected = resolve(name.startsWith("admin-shell-") && /^(brand|navigation)\./.test(key) ? copy : root, key);
      assert.equal(typeof expected, "string", name + ": " + key);
      assert.ok(expected.trim(), name + ": empty catalog value " + key);
      const text = html.slice(tag.index + tag[0].length).match(/^[^<]*/)[0];
      const attribute = attributeFor[name];
      const fallback = attribute ? attrs[attribute] : text;
      if (fallback?.trim()) assert.equal(fallback, expected, name + ": fallback " + key);
      const values = { ...attrs, [attribute]: "__unbound__" };
      elements.get(name).push({
        dataset: { [camel(name)]: key }, textContent: "__unbound__",
        getAttribute: key => values[key],
        setAttribute: (key, value) => { values[key] = value; },
        result() { return attribute ? values[attribute] : this.textContent; },
        expected
      });
    }
  }
  for (const [name, items] of elements) assert.ok(items.length, "missing binding family " + name);
  const start = source.indexOf('document.querySelectorAll("[data-admin-auth-copy]")');
  const end = source.indexOf("function configuredHierarchyItemLabel(", start);
  assert.ok(start >= 0 && end > start, "Admin binding handlers must be present");
  const document = { querySelectorAll: selector => elements.get(selector.slice(6, -1)) || [] };
  vm.runInNewContext(source.slice(start, end), {
    document, uiCopy: copy, authenticationCopy: roots["admin-auth-copy"],
    adminShellCopy: roots["admin-shell-copy"], materialAvailabilityCopy: copy.admin.materials,
    publicationCopy: roots["admin-publication-copy"]
  });
  for (const [name, items] of elements) {
    for (const item of items) assert.equal(item.result(), item.expected, name);
  }
});

test("Admin object selector keeps fixed prefixes separate from authored product labels", () => {
  const start = source.indexOf("function catalogObjects(");
  const end = source.indexOf("function assetChoices(", start);
  assert.ok(start >= 0 && end > start);
  const catalog = { modules: [{ entityId: "m", referenceLabel: "01", title: "Sala" }],
    accessories: [{ entityId: "a", title: "Acessório" }], services: [{ id: "s", title: "Serviço" }],
    options: { handles: [{ id: "h", label: "Tango / Íris" }],
      stonePackages: [{ id: "p", label: "<pedra do catálogo>" }] } };
  const context = { catalog, adminShellCopy: copy.admin.shell };
  vm.runInNewContext(source.slice(start, end) + "; globalThis.result = catalogObjects();", context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.result)), [
    { id: "m", label: "01 · Sala" }, { id: "a", label: "Acessório" }, { id: "s", label: "Serviço" },
    { id: "h", label: "Puxador · Tango / Íris" }, { id: "p", label: "Pedra · <pedra do catálogo>" }
  ]);
  assert.ok(source.slice(start, end).includes("adminShellCopy.objectSelectorPrefixes.handle"));
  assert.ok(source.slice(start, end).includes("adminShellCopy.objectSelectorPrefixes.stone"));
});

test("Admin material targets retain catalog labels and literal V5 handle names", () => {
  const start = source.indexOf("function materialTargetOptions(");
  const end = source.indexOf("function setMaterialTarget(", start);
  assert.ok(start >= 0 && end > start);
  const name = '<img src=x onerror=alert(1)> $& {name}';
  const context = { materialAvailabilityCopy: copy.admin.materials,
    model: { handleProducts: [{ id: "handle-1", label: name }] } };
  vm.runInNewContext(source.slice(start, end) + "; globalThis.result = materialTargetOptions();", context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.result)), [
    ["fronts-all", copy.admin.materials.frontTarget],
    ["stone-all", copy.admin.materials.stoneTarget],
    ["handle:handle-1", copy.admin.materials.handleTargetPrefix + " · " + name]
  ]);
  assert.match(source, /optionLabel\.append\(input, document\.createTextNode\(label\)\)/,
    "the composed label is rendered as text");
});

test("Admin pricing basis keeps known labels and formats unknown values through the catalog", () => {
  const formatter = source.slice(source.indexOf("function formatAdminCopy("), source.indexOf('byId("revisionLabel")'));
  const assignment = source.match(/basis\.textContent = ([^;]+);/)?.[1];
  const typeAssignment = source.match(/option\.textContent = (Object\.hasOwn\(pricingTypeLabels[^;]+);/)?.[1];
  assert.ok(typeAssignment, "pricing type renderer is present");
  assert.ok(assignment, "pricing basis renderer is present");
  const pricingEditorCopy = copy.admin.pricing.editor;
  const context = { pricingEditorCopy, pricingBasisLabels: pricingEditorCopy.basisLabels };
  vm.runInNewContext(formatter, context);
  const render = basis => vm.runInNewContext(assignment, { ...context, rule: { basis } });
  const renderType = type => vm.runInNewContext(typeAssignment, { pricingTypeLabels: pricingEditorCopy.typeLabels, type });
  assert.equal(renderType("amount"), pricingEditorCopy.typeLabels.amount);
  for (const value of ["constructor", "toString", "__proto__"]) assert.equal(renderType(value), value);
  assert.equal(render("eligible-module-base"), pricingEditorCopy.basisLabels["eligible-module-base"]);
  assert.equal(render("custom-$&-{basis}"), "Base: custom-$&-{basis}");
  for (const value of ["constructor", "toString", "__proto__"]) {
    assert.equal(render(value), "Base: " + value);
  }
});

test("Admin loads the current material explanation catalog before the matching bundle", () => {
  const catalogScript = html.match(/<script src="\/core\/ui-copy\.js\?v=([^"]+)"/);
  const bundleScript = html.match(/<script type="module" src="admin\/admin\.bundle\.js\?v=([^"]+)"/);
  assert.ok(catalogScript && bundleScript);
  assert.equal(catalogScript[1], "admin-material-removal-reasons-v1");
  assert.equal(bundleScript[1], "admin-rule-removal-focus-v1&amp;reload-published=1");
  assert.equal(copy.admin.pricing.editor.basisFallback, "Base: {basis}");
  assert.equal(typeof copy.admin.materials.lockedRemovalReason, "string");
  assert.equal(typeof copy.admin.materials.lastMaterialRemovalReason, "string");
  assert.ok(catalogScript.index < bundleScript.index);
});
