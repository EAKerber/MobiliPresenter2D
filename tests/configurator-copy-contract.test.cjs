"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const catalog = require("../app/core/ui-copy.js").configurator;
const source = fs.readFileSync(require.resolve("../app/app.js"), "utf8");

test("literal runtime copy fallbacks match the shared pt-BR catalog", () => {
  const shared = require("../app/core/ui-copy.js");
  const calls = [...source.matchAll(/uiCopy\(\s*("(?:[^"\\]|\\.)*")\s*,\s*("(?:[^"\\]|\\.)*")\s*\)/g)];
  assert.ok(calls.length > 0, "runtime copy calls must be inspected");
  for (const [, keyLiteral, fallbackLiteral] of calls) {
    const key = JSON.parse(keyLiteral);
    const value = key.split(".").reduce((entry, part) => entry?.[part], shared);
    assert.equal(typeof value, "string", key + " must resolve to text");
    assert.equal(value, JSON.parse(fallbackLiteral), key);
  }
});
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

test("configurator helper flows preserve interface, commercial and accessible owners", () => {
  const vm = require("node:vm");
  const between = (start, end) => {
    const a = source.indexOf("  function " + start + "(");
    const b = source.indexOf("  function " + end + "(", a + 1);
    assert.ok(a >= 0 && b > a, start);
    return source.slice(a, b);
  };
  const makeNode = tag => ({
    tag, textContent: "", children: [],
    append(...children) { this.children.push(...children); }
  });
  const document = {
    createElement: makeNode,
    createTextNode: text => ({ textContent: text })
  };
  const ctx = { document, configurationAnnouncement: makeNode("p") };
  const helpers = between("createDetailList", "createCommercialItemPriceBreakdown")
    + between("createCarouselPage", "createModuleFocus")
    + between("announce", "shouldReduceMotion");
  vm.runInNewContext(helpers + "; Object.assign(globalThis, {createDetailList, createMaterialFact, appendPriceBreakdownRow, createCarouselPage, announce});", ctx);
  const list = ctx.createDetailList(["Benefício do produto", "<componente>"], "details");
  assert.deepEqual(list.children.map(n => n.textContent), ["Benefício do produto", "<componente>"]);
  const fact = ctx.createMaterialFact("Frentes", "Acabamento publicado");
  assert.deepEqual(fact.children.map(n => n.textContent), ["Frentes", "Acabamento publicado"]);
  const prices = makeNode("dl");
  ctx.appendPriceBreakdownRow(prices, "Módulo", "R$ 10,00", "Valor-base");
  assert.equal(prices.children[0].children[1].children[0].textContent, "R$ 10,00");
  assert.equal(prices.children[0].children[1].children[1].textContent, "Valor-base");
  const page = ctx.createCarouselPage("Vista frontal", makeNode("svg"), "Dimensões nominais");
  assert.equal(page.children[0].textContent, "Vista frontal");
  assert.equal(page.children[2].textContent, "Dimensões nominais");
  ctx.announce("Módulo aberto.");
  assert.equal(ctx.configurationAnnouncement.textContent, "Módulo aberto.");

  const calls = name => source.split("\n").filter(line => line.includes(name + "(") && !line.includes("function " + name + "("));
  assert.equal(calls("createDetailList").length, 2);
  assert.ok(calls("createDetailList").every(line => /product\.(benefits|components)/.test(line)));
  assert.equal(calls("createMaterialFact").length, 2);
  assert.ok(calls("createMaterialFact").every(line => line.includes("uiCopy(")));
  assert.ok(calls("createMaterialFact").some(line => line.includes("selectedFrontFinishLabel(product)")));
  assert.ok(calls("createMaterialFact").some(line => line.includes('"Base clara"')));
  assert.equal(calls("appendPriceBreakdownRow").length, 9);
  assert.ok(calls("appendPriceBreakdownRow").every(line => line.includes("formatCurrency(")));
  assert.ok(calls("appendPriceBreakdownRow").some(line => line.includes("globalItemLabel(")));
  assert.equal(calls("createCarouselPage").length, 5);
  assert.ok(calls("createCarouselPage").every(line => line.includes("uiCopy(")));
  assert.ok(source.includes("createProportionalView(product, \"front\"), frontViewNote(product)"));
  assert.ok(source.includes("createProportionalView(product, \"side\"), sideViewNote(product)"));
  for (const name of ["frontViewNote", "sideViewNote"]) {
    const next = name === "frontViewNote" ? "sideViewNote" : "createModuleViewPages";
    const a = source.indexOf("  function " + name + "(");
    const b = source.indexOf("\n  }", a);
    assert.ok(b > a && source.slice(a, b).includes("uiCopy("));
    assert.doesNotMatch(source.slice(a, b), /return product\.[a-zA-Z]+;/);
  }
  const html = fs.readFileSync(require.resolve("../app/config/index.html"), "utf8");
  assert.match(html, /id="configurationAnnouncement" aria-live="polite"/);
  const announcements = source.split(/\bannounce\(/).slice(1);
  assert.ok(announcements.length > 10);
  for (const call of announcements) {
    if (call.startsWith("message)")) continue;
    assert.match(call.slice(0, 650), /^(?:\s*uiCopy\(|\s*formatDetailCopy\(uiCopy\(|\s*finishCopy\(|\s*isVisible \? formatDetailCopy\(uiCopy\(|\s*handle\.id === "none" \? uiCopy\()/);
  }
});

test("summary uses complete templates while preserving commercial values as text", () => {
  const vm = require("node:vm");
  const slice = (start, end) => {
    const a = source.indexOf("  function " + start + "(");
    const b = source.indexOf("  function " + end + "(", a + 1);
    assert.ok(a >= 0 && b > a, start);
    return source.slice(a, b);
  };
  const node = tag => ({ tag, children: [], textContent: "", append(...children) { this.children.push(...children); } });
  const target = { replaceChildren(...children) { this.children = children; } };
  const rows = [];
  const translations = {
    "configurator.summary.moduleRowWithAdditions": "{title} / {reference} / {total} / {additions}",
    "configurator.summary.moduleRow": "{title} / {reference} / {total}",
    "configurator.summary.includedCount": "Count: {count}",
    "configurator.summary.globalColorDescription": "Color: {label}",
    "configurator.summary.globalHandleDescription": "Handle: {label}"
  };
  const context = {
    document: { createElement: node }, summaryContent: target,
    uiCopy: (key, fallback) => translations[key] || fallback,
    formatCurrency: cents => "R$ " + cents,
    selectedFrontFinishLabel: () => "Cocoa", selectedHandle: () => ({ label: "Ponto" }),
    appendPriceBreakdownRow: (_parent, label, amount, detail) => rows.push({ label, amount, detail }),
    getEstimate: () => ({ status: "estimate", label: "Estimativa", totalCents: 300,
      moduleEstimates: [
        { item: { referenceLabel: "01", title: "<Módulo>" }, estimate: { totalCents: 200, finishCents: 10 } },
        { item: { referenceLabel: "02", title: "Outro" }, estimate: { totalCents: 100 } }
      ], breakdown: { modulesCents: 300, finishesCents: 10, handlesCents: 20 }, global: { items: [] } })
  };
  const start = source.indexOf("  function formatDetailCopy(");
  const end = source.indexOf(String.fromCharCode(10) + "  }", start) + 4;
  assert.ok(start >= 0 && end > start);
  vm.runInNewContext(source.slice(start, end) + slice("renderSummary", "customStageItemLabel") + "; renderSummary({});", context);
  assert.deepEqual(target.children[0].children.map(n => n.textContent), [
    "<Módulo> / 01 / R$ 200 / acabamento +R$ 10", "Outro / 02 / R$ 100"
  ]);
  assert.deepEqual(rows.map(row => row.detail), ["Count: 2", "Color: Cocoa", "Handle: Ponto"]);
});
