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

test("runtime review covers exactly the current configurator occurrences", () => {
  const inventory = require("../architecture/arc13/ui-text-candidates.json");
  const review = require("../docs/architecture/arc13/loc002-configurator-runtime-reviewed-overlay-2026-12-22.json");
  const actual = inventory.entries.filter(entry => entry.source === "app/app.js");
  const { currentId } = require("./arc13-v10-test-helpers.cjs");
  const overlay = "docs/architecture/arc13/loc002-configurator-runtime-reviewed-overlay-2026-12-22.json";
  const reviewed = new Map(review.items.map(item => [currentId(overlay, item.id), item]).filter(([id]) => id));
  assert.equal(reviewed.size, review.items.filter(item => currentId(overlay, item.id)).length);
  for (const entry of actual) {
    const item = reviewed.get(entry.id);
    if (!item) {
      assert.equal(entry.classification, "unreviewed", entry.id);
      continue;
    }
    assert.deepEqual(item.expected.routeConsumers, ["/config/"]);
    assert.equal(item.disposition.state, item.disposition.classification === "unknown" ? "held" : "reviewed");
  }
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
  assert.ok(calls("createMaterialFact").some(line => line.includes("finishLabelById(core.BASE_FINISH_ID)")));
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

test("price breakdown keeps interface copy separate from authored option labels", () => {
  const vm = require("node:vm");
  const between = (start, end) => {
    const a = source.indexOf("  function " + start + "(");
    const b = source.indexOf("  function " + end + "(", a + 1);
    assert.ok(a >= 0 && b > a);
    return source.slice(a, b);
  };
  const document = {
    createElement(tag) {
      return { tag, textContent: "", children: [], append(...nodes) { this.children.push(...nodes); } };
    }
  };
  const context = {
    document,
    uiCopy(key, fallback) {
      const value = key.split(".").reduce((part, segment) => part?.[segment], require("../app/core/ui-copy.js"));
      assert.equal(value, fallback, key);
      return value;
    },
    formatCurrency: cents => "R$ " + cents,
    selectedFrontFinishLabel: () => "Acabamento editado",
    selectedHandle: () => ({ label: "<Puxador editado>" }),
    pricing: { distributeCents: (cents, count) => count ? Array(count).fill(cents / count) : [] }
  };
  vm.runInNewContext(
    between("formatDetailCopy", "finishCopy") +
    between("appendPriceBreakdownRow", "createOrientativeInternalFront") +
    "; Object.assign(globalThis, {createCommercialItemPriceBreakdown});", context
  );
  const rows = context.createCommercialItemPriceBreakdown({}, {
    baseCents: 1000, finishCents: 200, handleCents: 100, handleFrontCount: 2, localCents: 300
  }).children;
  const read = row => [row.children[0].textContent, ...row.children[1].children.map(node => node.textContent)];
  assert.deepEqual(rows.map(read), [
    ["Módulo", "R$ 1000", "Valor-base do módulo."],
    ["Acabamento", "+R$ 200", "Acabamento editado · adicional percentual do módulo."],
    ["Puxador", "+R$ 100", "<Puxador editado> · Frentes no rateio: 2. Cotas: R$ 50 · R$ 50."],
    ["Pedra cooktop", "+R$ 300", "Obrigatória neste módulo."]
  ]);
  const withoutExtras = context.createCommercialItemPriceBreakdown({}, { baseCents: 1000 }).children;
  assert.deepEqual(withoutExtras.map(read), [["Módulo", "R$ 1000", "Valor-base do módulo."]]);
  const withoutFronts = context.createCommercialItemPriceBreakdown({}, {
    baseCents: 1000, handleCents: 100, handleFrontCount: 0
  }).children;
  assert.deepEqual(read(withoutFronts[1]), ["Puxador", "+R$ 100", "<Puxador editado> · Sem frentes aplicáveis."]);
  for (const count of [1, 3]) {
    const rows = context.createCommercialItemPriceBreakdown({}, {
      baseCents: 1000, handleCents: 120, handleFrontCount: count
    }).children;
    const amounts = Array(count).fill("R$ " + 120 / count).join(" · ");
    assert.deepEqual(read(rows[1]), ["Puxador", "+R$ 120", "<Puxador editado> · Frentes no rateio: " + count + ". Cotas: " + amounts + "."]);
  }
});


test("summary breakdown preserves catalog names and localized explanations", () => {
  const vm = require("node:vm");
  const slice = (start, end) => {
    const a = source.indexOf("  function " + start + "(");
    const b = source.indexOf("  function " + end + "(", a + 1);
    assert.ok(a >= 0 && b > a);
    return source.slice(a, b);
  };
  const makeElement = tag => ({
    tag, textContent: "", children: [],
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; }
  });
  const target = makeElement("section");
  const estimate = {
    status: "estimate", label: "Estimativa editada", totalCents: 1400, disclaimer: "Nota comercial",
    moduleEstimates: [{item: {referenceLabel: "01", title: "<Módulo editado>"}, estimate: {totalCents: 1000, localCents: 100}}],
    breakdown: {modulesCents: 1000, finishesCents: 100, handlesCents: 100, localCents: 100},
    global: {items: [{id: "stone-custom", cents: 100}]}
  };
  const context = {
    document: {createElement: makeElement}, summaryContent: target,
    getEstimate: () => estimate,
    catalog: {options: {stonePackages: [{id: "stone-custom", label: "<Pedra editada>"}]}, accessories: [], services: []},
    selectedFrontFinishLabel: () => "Cor editada",
    selectedHandle: () => ({label: "Puxador editado"}),
    formatCurrency: cents => "R$ " + cents,
    uiCopy: (key, fallback) => {
      const value = key.split(".").reduce((part, segment) => part?.[segment], require("../app/core/ui-copy.js"));
      assert.equal(value, fallback, key);
      return value;
    }
  };
  vm.runInNewContext(slice("formatDetailCopy", "finishCopy") +
    slice("appendPriceBreakdownRow", "createCommercialItemPriceBreakdown") +
    slice("globalItemLabel", "customStageItemLabel") + source.slice(source.indexOf("  function appendLocalAdjustments("), source.indexOf("})(window);")) + "; renderSummary();", context);
  const composition = target.children[2].children[2];
  const rows = composition.children.map(row => [
    row.children[0].textContent, ...row.children[1].children.map(node => node.textContent)
  ]);
  assert.deepEqual(rows, [
    ["Módulos", "R$ 1000", "Módulos incluídos: 1."],
    ["Cor global", "+R$ 100", "Cor editada aplicada aos módulos elegíveis."],
    ["Puxador global", "+R$ 100", "Puxador editado rateado nas frentes dos módulos incluídos."],
    ["Adicionais locais", "+R$ 100", "Incluídos em: <Módulo editado>."],
    ["<Pedra editada>", "+R$ 100", "Impacto global aplicado uma única vez à composição."]
  ]);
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
      uiCopy: (key, fallback) => {
        assert.equal(catalog.miniScene[key.split(".").at(-1)], fallback);
        return fallback;
      },
      syncFingerprint() {}
    };
    vm.runInNewContext(update + "\nupdateVisibleCount();", sandbox);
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

test("finish labels follow commercial catalog data and never invent a missing finish", () => {
  const vm = require("node:vm");
  const start = source.indexOf("  function finishLabelById(");
  const end = source.indexOf("\n  }", start) + 4;
  assert.ok(start >= 0 && end > start);
  const context = {
    catalog: { options: { finishes: [{ id: "base-light", publicLabel: "Base autoral" }, { id: "custom", publicLabel: "Acabamento comercial" }] } },
    uiCopy: (key, fallback) => { assert.equal(key, "configurator.moduleDetail.finishUnavailable"); return fallback; }
  };
  vm.runInNewContext(source.slice(start, end) + "; globalThis.resolve = finishLabelById;", context);
  assert.equal(context.resolve("base-light"), "Base autoral");
  assert.equal(context.resolve("custom"), "Acabamento comercial");
  assert.equal(context.resolve("missing"), "Acabamento não informado");
});

test("Repeated configurator announcements are re-emitted without replacing newer feedback", () => {
  const vm = require("node:vm");
  const start = source.indexOf("  function announce(");
  const end = source.indexOf("  function shouldReduceMotion(", start);
  assert.ok(start >= 0 && end > start);
  const frames = [];
  const context = {
    configurationAnnouncement: { textContent: "", replaceChildren() { this.textContent = ""; } },
    requestAnimationFrame: callback => frames.push(callback)
  };
  vm.runInNewContext(source.slice(start, end) + "; globalThis.announce = announce;", context);
  context.announce("Acabamento aplicado.");
  assert.equal(context.configurationAnnouncement.textContent, "Acabamento aplicado.");
  context.announce("Acabamento aplicado.");
  assert.equal(context.configurationAnnouncement.textContent, "");
  frames.shift()();
  assert.equal(context.configurationAnnouncement.textContent, "");
  frames.shift()();
  assert.equal(context.configurationAnnouncement.textContent, "Acabamento aplicado.");
  context.announce("Acabamento aplicado.");
  context.announce("Detalhes abertos.");
  while (frames.length) frames.shift()();
  assert.equal(context.configurationAnnouncement.textContent, "Detalhes abertos.");
});

test("repeated configuration announcements cannot outlive a clear or a newer message", () => {
  const vm = require("node:vm");
  const start = source.indexOf("  function announce(message) {");
  const end = source.indexOf("  function shouldReduceMotion()", start);
  assert.ok(start >= 0 && end > start);
  const frames = [];
  const region = { textContent: "", replaceChildren() { this.textContent = ""; } };
  const context = { configurationAnnouncement: region, requestAnimationFrame: callback => frames.push(callback) };
  vm.runInNewContext(source.slice(start, end) + "; globalThis.send = announce;", context);
  const flush = () => { while (frames.length) frames.shift()(); };
  context.send("Saved");
  context.send("Saved");
  assert.equal(region.textContent, "");
  context.send("");
  flush();
  assert.equal(region.textContent, "");
  context.send("Saved");
  context.send("Saved");
  context.send("Updated");
  flush();
  assert.equal(region.textContent, "Updated");
  context.send("Updated");
  flush();
  assert.equal(region.textContent, "Updated");
});

test("dimension facts and summaries use contextual copy without changing domain measurements", () => {
  const vm = require("node:vm");
  const start = source.indexOf("  function detailDimensionFacts(product) {");
  const end = source.indexOf("  function createProportionalView(", start);
  const formatStart = source.indexOf("  function formatDetailCopy(");
  const formatEnd = source.indexOf("  function finishCopy(", formatStart);
  assert.ok(start >= 0 && end > start && formatStart >= 0 && formatEnd > formatStart);
  const calls = [];
  const context = { uiCopy(key, fallback) { calls.push(key); return key.endsWith("dimensionSummary") ? "Resumo {measures}{axes}" : "eixo:" + key.split(".").at(-1); } };
  vm.runInNewContext(source.slice(formatStart, formatEnd) + source.slice(start, end)
    + "; Object.assign(globalThis, {detailDimensionFacts, dimensionSummary});", context);
  const plain = value => JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(context.detailDimensionFacts({ dimensions: { nominalMm: { width: 600, height: 700, depth: 350 } } })),
    [["eixo:axisWidth", 600], ["eixo:axisHeight", 700], ["eixo:axisDepth", 350]]);
  assert.deepEqual(plain(context.detailDimensionFacts({ dimensions: { nominalMm: {} }, drawingSpec: {
    kind: "panel", faceHeightMm: 900, faceWidthMm: 550, thicknessMm: 18
  } })), [["eixo:axisHeight", 900], ["eixo:axisDepth", 550], ["eixo:axisThickness", 18]]);
  assert.equal(context.dimensionSummary({ dimensions: { display: "600 × 700 × 350", displayAxes: "L × A × P" } }),
    "Resumo 600 × 700 × 350 (L × A × P)");
  assert.equal(context.dimensionSummary({ dimensions: { display: "18" } }), "Resumo 18");
  assert.ok(calls.every(key => key.startsWith("configurator.moduleDetail.")));
});

test("handle allocation help follows the published front count and stays absent without a valid count", () => {
  const vm = require("node:vm");
  const part = (start, end) => source.slice(source.indexOf("  function " + start + "("), source.indexOf("  function " + end + "("));
  const help = { textContent: "" };
  let count = 8;
  const context = {
    handleOptions: { replaceChildren() {} },
    document: { getElementById: () => help },
    selectedHandle: () => ({}), catalog: { options: { handles: [] } },
    handleFrontTotal: () => count, uiCopy: (key, fallback) => key === "configurator.controls.handleHelp" ? "Frentes: {count}" : fallback
  };
  vm.runInNewContext(part("formatDetailCopy", "finishCopy") + part("renderHandleControlsFromData", "renderStonePackages")
    + "; globalThis.render = renderHandleControlsFromData;", context);
  context.render();
  assert.equal(help.textContent, "Frentes: 8");
  count = 14;
  context.render();
  assert.equal(help.textContent, "Frentes: 14");
  count = 0;
  context.render();
  assert.equal(help.textContent, "");
});
test("lighting guidance names only missing configured requirements", () => {
  const vm = require("node:vm");
  const start = source.indexOf("  function lightingRequirementMessage(");
  const end = source.indexOf("  function appendLocalAdjustments(", start);
  const format = source.slice(source.indexOf("  function formatDetailCopy("), source.indexOf("  function finishCopy("));
  for (const missing of [["a"], ["b", "unknown"], []]) {
    const context = {
      requirementsForEntity: () => ["a", "b", "unknown"],
      selectionIsActive: id => !missing.includes(id),
      catalogByEntityId: new Map([["a", { title: "Armário A" }]]),
      catalog: { accessories: [{ entityId: "b", title: "Acessório B" }] },
      uiCopy: (_, fallback) => fallback
    };
    vm.runInNewContext(format + source.slice(start, end) + "; globalThis.message = lightingRequirementMessage();", context);
    const expected = missing.length
      ? "Inclua os itens necessários para habilitar a iluminação: " + missing.map(id => ({ a: "Armário A", b: "Acessório B" })[id] || id).join(", ") + "."
      : "Iluminação indisponível nesta configuração.";
    assert.equal(context.message, expected);
  }
});

test("local adjustment summary names the actual contributing modules", () => {
  const vm = require("node:vm");
  const start = source.indexOf("  function appendLocalAdjustments(");
  const end = source.indexOf("})(window);", start);
  const format = source.slice(source.indexOf("  function formatDetailCopy("), source.indexOf("  function finishCopy("));
  const rows = [];
  const context = { uiCopy: (_, fallback) => fallback, formatCurrency: cents => String(cents), appendPriceBreakdownRow: (...args) => rows.push(args) };
  vm.runInNewContext(format + source.slice(start, end) + "; globalThis.append = appendLocalAdjustments;", context);
  context.append({}, { breakdown: { localCents: 300 }, moduleEstimates: [
    { item: { title: "A" }, estimate: { localCents: 0 } },
    { item: { title: "B" }, estimate: { localCents: 100 } },
    { item: { title: "C" }, estimate: { localCents: 200 } }
  ] });
  assert.equal(rows[0][1], "Adicionais locais");
  assert.equal(rows[0][2], "+300");
  assert.equal(rows[0][3], "Incluídos em: B, C.");
});
test("stage navigation localizes built-in compact labels and preserves authored custom labels", () => {
  const vm = require("node:vm");
  const start = source.indexOf("  function renderStageNavigation()");
  const end = source.indexOf("  function applyConfiguratorSettings(", start);
  assert.ok(start >= 0 && end > start);
  const stages = [
    ...["modules", "finishes", "services", "summary"].map(kind => ({ id: kind, kind, label: "Long " + kind })),
    { id: "custom-care", kind: "custom", label: "Cuidados <autorais>" }
  ];
  const buttons = [];
  const keys = [];
  const repin = {};
  const ctx = {
    mobileSceneRepin: repin, normalizedFlow: {},
    stageKind: stage => stage.kind || stage.id,
    flowLayout: { stageNavigation: () => stages },
    stagePanelFor: stage => ({ id: stage.id + "-panel" }),
    flowNav: { style: {}, querySelectorAll: () => [], insertBefore: (button, ref) => {
      assert.equal(ref, repin); buttons.push(button);
    } },
    document: { createElement: tag => ({
      tag, dataset: {}, attrs: {}, children: [],
      setAttribute(name, value) { this.attrs[name] = value; },
      append(...children) { this.children.push(...children); }
    }) },
    uiCopy(key, fallback) {
      keys.push(key);
      const value = key.split(".").reduce((item, part) => item?.[part], require("../app/core/ui-copy.js"));
      return value ?? fallback;
    }
  };
  vm.runInNewContext(source.slice(start, end) + "; renderStageNavigation();", ctx);
  assert.equal(ctx.flowNav.style.gridTemplateColumns, "repeat(5, minmax(0, 1fr))");
  assert.deepEqual(keys, ["modules", "finishes", "services", "summary"].map(kind =>
    "configurator.stageNavigation.compactLabels." + kind));
  assert.deepEqual(buttons.map(button => button.children[1].dataset.compactLabel),
    ["Módulos", "Acab.", "Serv.", "Resumo", "Cuidados <autorais>"]);
  assert.deepEqual(buttons.map(button => button.attrs["aria-label"]), stages.map(stage => stage.label));
  assert.deepEqual(buttons.map(button => button.attrs["aria-controls"]), stages.map(stage => stage.id + "-panel"));
});
