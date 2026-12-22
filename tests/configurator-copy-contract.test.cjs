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

test("persistent estimate renders authored labels as text in both states", () => {
  const vm = require("node:vm");
  const start = source.indexOf("  function renderCurrentValue(resolved) {");
  const end = source.indexOf("  function globalItemLabel(id) {", start);
  assert.ok(start >= 0 && end > start);
  const nodes = [];
  const target = {
    title: "",
    replaceChildren(...children) { nodes.splice(0, nodes.length, ...children); },
    removeAttribute(name) { if (name === "title") this.title = ""; },
    set innerHTML(_value) { throw Error("HTML interpretation is forbidden"); }
  };
  let estimate = { status: "estimate", label: "<img src=x onerror=alert(1)>", totalCents: 123, disclaimer: "Nota" };
  const context = {
    configurationValue: target,
    document: { createElement(tag) { return { tag, textContent: "" }; } },
    getEstimate: () => estimate,
    formatCurrency: () => "R$ 1,23",
    uiCopy: (_key, fallback) => fallback
  };
  vm.runInNewContext(source.slice(start, end) + "; renderCurrentValue();", context);
  assert.deepEqual(nodes.map(n => [n.tag, n.textContent]), [
    ["span", estimate.label], ["strong", "R$ 1,23"], ["small", "Estimativa"]
  ]);
  assert.equal(target.title, "Nota");
  estimate = { status: "pending" };
  vm.runInNewContext(source.slice(start, end) + "; renderCurrentValue();", context);
  assert.deepEqual(nodes.map(n => [n.tag, n.textContent]), [
    ["span", "Valor do conjunto"], ["strong", "Em configuração"]
  ]);
  assert.equal(target.title, "");
});

test("configurator brand images are decorative beside the accessible heading", () => {
  const html = fs.readFileSync(require.resolve("../app/config/index.html"), "utf8");
  const logos = [...html.matchAll(/<img class="brand__logo [^"]+"[^>]*>/g)].map(match => match[0]);
  assert.equal(logos.length, 2);
  assert.ok(logos.every(logo => /alt=""/.test(logo)));
  assert.match(html, /<h1 class="visually-hidden">Casa em Módulos<\/h1>/);
});
