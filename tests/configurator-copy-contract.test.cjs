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


test("scene count uses the total to agree singular and plural labels", () => {
  const vm = require("node:vm");
  const start = source.indexOf("  function updateVisibleCount()");
  const end = source.indexOf("  function syncFinishMasks(", start);
  assert.ok(start >= 0 && end > start);
  const update = source.slice(start, end);
  for (const [total, expected] of [[0, "módulos visíveis"], [1, "módulo visível"], [2, "módulos visíveis"]]) {
    const entities = Array.from({ length: total }, (_, id) => ({ id, controllable: true }));
    const sandbox = {
      configuredModuleIds: () => new Set(entities.map(entity => entity.id)),
      scene: { entities }, state: {},
      visibility: { getVisibleControllableEntities: () => entities.slice(0, 1) },
      visibleCount: {}, totalCount: {}, visibleCountLabel: {},
      document: { getElementById: () => sandbox.visibleCountLabel },
      uiCopy: (key, fallback) => {
        assert.equal(catalog.miniScene[key.split(".").at(-1)], fallback);
        return fallback;
      },
      syncFingerprint() {}
    };
    const labelHelper = source.slice(source.indexOf("  function updateVisibleCountLabel("), source.indexOf("})(window);"));
    vm.runInNewContext(update + labelHelper + "\nupdateVisibleCount();", sandbox);
    assert.equal(sandbox.visibleCount.textContent, String(Math.min(total, 1)));
    assert.equal(sandbox.totalCount.textContent, String(total));
    assert.equal(sandbox.visibleCountLabel.textContent, expected);
  }
});

test("dependency announcements preserve authored names for one or multiple modules", () => {
  const vm = require("node:vm");
  const a = source.indexOf("  function setEntityVisibility(");
  const b = source.indexOf("  function selectAdjacentModule(", a);
  assert.ok(a >= 0 && b > a);
  for (const count of [1, 2]) for (const visible of [true, false]) {
    const names = Array.from({ length: count }, (_, i) => "Módulo <" + i + ">");
    const ids = names.map((_, i) => "dep-" + i);
    const state = { visibilityByEntity: { root: !visible } };
    ids.forEach(id => { state.visibilityByEntity[id] = !visible; });
    const entities = ["root", ...ids].map(id => ({ id }));
    const announcements = [];
    const ctx = {
      state, scene: { entities },
      core: { setEntityVisibility(s, id, value) {
        if (s.visibilityByEntity[id] === value) return false;
        s.visibilityByEntity[id] = value; return true;
      } },
      requirementsForEntity: id => visible ? (id === "root" ? ids : []) : (ids.includes(id) ? ["root"] : []),
      catalogByEntityId: new Map(ids.map((id, i) => [id, { title: names[i] }])),
      catalog: { accessories: [] }, syncLayerVisibility() {},
      announce: message => announcements.push(message),
      uiCopy: (key, fallback) => {
        const value = key.split(".").reduce((part, segment) => part?.[segment], require("../app/core/ui-copy.js"));
        assert.equal(value, fallback); return value;
      }
    };
    vm.runInNewContext(source.slice(source.indexOf("  function formatDetailCopy("), source.indexOf("  function finishCopy("))
      + source.slice(a, b) + "; setEntityVisibility('root', " + visible + ");", ctx);
    assert.deepEqual(announcements, [(visible ? "Inclusão de suporte necessário: " : "Remoção por dependência deste módulo: ") + names.join(", ") + "."]);
  }
});
