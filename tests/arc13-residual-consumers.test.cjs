"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const { currentId, sourceLine, targetLine } = require("./arc13-v10-test-helpers.cjs");

test("Viewer overview and details keep authored values literal and interface labels separate", () => {
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(root, "app/viewer/viewer.js"), "utf8");
  const slice = (start, end) => {
    const a = source.indexOf("  function " + start + "("), b = source.indexOf("  function " + end + "(", a + 1);
    assert.ok(a >= 0 && b > a);
    return source.slice(a, b);
  };
  const node = tag => ({ tag, children: [], textContent: "", classList: { toggle() {} },
    append(...items) { this.children.push(...items); }, replaceChildren() { this.children = []; },
    set innerHTML(_) { throw Error("HTML interpretation is forbidden"); } });
  const ctx = { document: { createElement: node }, Intl,
    viewerText: (_key, fallback) => fallback, detailHeadingsCopy: { components: "Componentes" },
    data: { detailLayout: [{ id: "components", source: "components", placeholder: "icon.svg" }] } };
  const detailsStart = source.indexOf("  function renderDetails("), detailsEnd = source.indexOf("  renderers.set(", detailsStart);
  assert.ok(detailsStart >= 0 && detailsEnd > detailsStart);
  vm.runInNewContext(slice("element", "renderViews") + source.slice(detailsStart, detailsEnd)
    + "; Object.assign(globalThis, {renderOverview, renderDetails});", ctx);
  const text = "<img src=x onerror=alert(1)>";
  const module = { category: "Aéreo", number: "01", title: text, description: text,
    benefits: [text], components: [text], dimensionLabel: "600 mm", basePriceCents: 100 };
  const overview = node("div");
  ctx.renderOverview(overview, module);
  assert.equal(overview.children[1].textContent, text);
  assert.equal(overview.children[2].children[0].textContent, text);
  const grid = node("div"), target = { querySelector: () => grid };
  ctx.renderDetails(target, module);
  assert.equal(grid.children[0].children[0].textContent, "Componentes");
  assert.equal(grid.children[0].children[1].children[0].children[1].textContent, text);
});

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

test("ARC-13 occurrence reviews cover the generated inventory without silent conflicts", () => {
  const read = file => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
  const inventory = read("architecture/arc13/ui-text-candidates.json");
  const folder = "docs/architecture/arc13";
  const reviews = new Map();
  for (const name of fs.readdirSync(path.join(root, folder)).filter(n => n.includes("overlay") && n.endsWith(".json"))) {
    const overlay = read(folder + "/" + name);
    if (overlay.schema !== "ARC13ReviewedDispositionOverlay/1") continue;
    for (const item of overlay.items) {
      const id = currentId(folder + "/" + name, item.id);
      if (!id) continue; // Superseded occurrences remain unreviewed.
      const records = reviews.get(id) || [];
      records.push({ name, disposition: item.disposition });
      reviews.set(id, records);
    }
  }
  const ids = new Set(inventory.entries.map(entry => entry.id));
  assert.equal(ids.size, inventory.entries.length, "generated IDs must be unique");
  for (const id of reviews.keys()) assert.ok(ids.has(id), "missing carried occurrence " + id);
  for (const entry of inventory.entries) if (!reviews.has(entry.id)) {
    assert.equal(entry.classification, "unreviewed", entry.id + " must remain unreviewed");
  }
  for (const [id, records] of reviews) {
    for (const { disposition } of records) {
      assert.ok(disposition.rationale, id + " needs a rationale");
      assert.equal(disposition.state === "held", disposition.classification === "unknown", id);
    }
    if (records.length > 1) {
      assert.equal(records.length, 2, id + " has unexpected overlapping reviews");
      assert.ok(records.some(r => r.name.startsWith("loc006-admin-runtime-copy-reviewed-overlay")), id);
      assert.ok(records.some(r => r.name.startsWith("loc006-admin-runtime-role-correction-reviewed-overlay")), id);
      const corrected = records.find(r => r.name.startsWith("loc006-admin-runtime-role-correction-reviewed-overlay"));
      assert.equal(corrected.disposition.state, "reviewed", id);
    }
  }
});

test("administrative load errors expose only bounded copy and preserve retry policy", async () => {
  const vm = require("node:vm");
  const { AdminBootstrapRequestError } = await import("../app/core/admin-bootstrap-retry.mjs");
  const source = fs.readFileSync(path.join(root, "app/admin/admin.js"), "utf8");
  const start = source.indexOf("function showAdminLoadError(");
  const end = source.indexOf("\n// Restore focus", start);
  const helper = source.indexOf("function adminLoadErrorMessage(");
  assert.ok(start >= 0 && end > start && helper > end);
  const messages = [];
  const panel = { hidden: true, append() {} };
  const ctx = {
    AdminBootstrapRequestError, adminViewRun: 3, adminServiceError: panel,
    adminLoadCopy: { bootstrapFailures: { forbidden: "Sem permissão", network: "Sem conexão" },
      configurationLoadFailure: "Falha na configuração", configurationNotPublished: "Ainda não publicada",
      adminDataLoadFallback: "Falha administrativa", retryLoad: "Tentar novamente" },
    publicationCopy: { publicationOutcomeUnknown: "Resultado desconhecido", publishConflict: "Conflito" },
    setMessage: (_panel, message) => messages.push(message),
    document: { createElement: () => ({ addEventListener() {} }), createTextNode: text => text }
  };
  vm.runInNewContext(source.slice(start, end) + source.slice(helper) + "; Object.assign(globalThis, {showAdminLoadError, adminLoadErrorMessage});", ctx);
  assert.equal(ctx.adminLoadErrorMessage(new Error("private provider detail")), "Falha administrativa");
  assert.equal(ctx.adminLoadErrorMessage(new AdminBootstrapRequestError("network", "private detail")), "Sem conexão");
  assert.equal(ctx.adminLoadErrorMessage({ code: "forbidden", message: "private detail" }), "Falha administrativa");
  assert.equal(ctx.adminLoadErrorMessage(new Error("Conflito")), "Conflito");
  ctx.showAdminLoadError(new Error("private detail"), 2);
  assert.equal(messages.length, 0);
  ctx.showAdminLoadError(new AdminBootstrapRequestError("forbidden", "private detail"), 3);
  assert.deepEqual(messages, ["Sem permissão"]);
  assert.equal(panel.hidden, false);
  let retries = 0;
  ctx.document.createElement = () => ({ addEventListener() { retries++; } });
  ctx.showAdminLoadError({ code: "forbidden", message: "private detail" }, 3);
  assert.equal(retries, 1);
  assert.equal(messages.at(-1), "Falha administrativa");
  assert.equal((source.match(/setMessage\(adminServiceError, adminLoadErrorMessage\(error\), "error"\)/g) || []).length, 2);
});

test("pricing validation messages come only from the fixed catalog", () => {
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(root, "app/admin/admin.js"), "utf8");
  const a = source.indexOf("function pricingInputError(");
  const b = source.indexOf("function validatePricingInputs(", a);
  assert.ok(a >= 0 && b > a);
  const ctx = {
    pricingEditorCopy: { invalidPercentageValue: "Percentual inválido", invalidAmountValue: "Valor inválido" },
    saveMessage: { id: "save" },
    model: { pricing: { roles: { base: { a: { type: "amount", cents: 0 } } } } }
  };
  vm.runInNewContext(source.slice(a, b) + "; Object.assign(globalThis, {pricingInputError, applyPricingInput});", ctx);
  const attrs = new Map();
  const note = { textContent: "", hidden: true };
  attrs.set("aria-describedby", "existing-help");
  const input = { value: "", valueAsNumber: 12.34, validity: { valid: false },
    dataset: { priceType: "percentage", priceRole: "base", priceId: "a", priceErrorId: "field-error" },
    ownerDocument: { getElementById: id => id === "field-error" ? note : null },
    setAttribute: (k, v) => attrs.set(k, v), getAttribute: k => attrs.get(k),
    removeAttribute: k => attrs.delete(k) };
  assert.equal(ctx.applyPricingInput(input), "Percentual inválido");
  assert.equal(attrs.get("aria-invalid"), "true");
  assert.equal(attrs.get("aria-describedby"), "existing-help field-error");
  assert.deepEqual(note, { textContent: "Percentual inválido", hidden: false });
  input.dataset.priceType = "amount";
  assert.equal(ctx.applyPricingInput(input), "Valor inválido");
  input.value = "12.34"; input.validity.valid = true;
  input.dataset.priceId = "missing";
  assert.equal(ctx.applyPricingInput(input), "Valor inválido");
  input.dataset.priceId = "a";
  assert.equal(ctx.applyPricingInput(input), "");
  assert.equal(ctx.model.pricing.roles.base.a.cents, 1234);
  assert.equal(attrs.has("aria-invalid"), false);
  assert.equal(attrs.get("aria-describedby"), "existing-help");
  assert.deepEqual(note, { textContent: "", hidden: true });
  assert.equal((source.match(/const error = applyPricingInput\(input\)/g) || []).length, 2);
});

test("Admin hierarchy labels retain authored values and catalog defaults", () => {
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(root, "app/admin/admin.js"), "utf8");
  const between = (a, b) => {
    const start = source.indexOf("function " + a + "(");
    const end = source.indexOf("function " + b + "(", start + 1);
    assert.ok(start >= 0 && end > start);
    return source.slice(start, end);
  };
  const ctx = {
    model: { stages: [{ id: "stage", kind: "modules" }], objects: { mod: { title: "Título editado" } }, materials: [{ id: "mat", label: "Material editado" }] },
    catalog: { modules: [{ entityId: "mod", referenceLabel: "01", title: "Título original" }],
      accessories: [{ entityId: "accessory", title: "Acessório" }], services: [], options: { handles: [], finishes: [], stonePackages: [] } },
    configurationCore: { itemRegistry: () => new Map([["mod", "module"], ["accessory", "accessory"], ["custom", "custom"]]) },
    capabilityCore: { stageAllowsItem: () => true },
    hierarchyDefaults: { stages: [{ groups: [{ sections: [{ itemIds: ["custom"], label: "Grupo publicado" }] }] }] }
  };
  const helpers = between("configuredHierarchyItemLabel", "getItemOptions")
    .slice(0, between("configuredHierarchyItemLabel", "getItemOptions").indexOf("const pricingRoles"))
    + between("getItemOptions", "sectionBehavior") + between("itemLabel", "hierarchyErrors") + between("priceLabel", "pricingInputError");
  vm.runInNewContext(helpers + "; Object.assign(globalThis, {getItemOptions, itemLabel, priceLabel});", ctx);
  assert.equal(ctx.itemLabel("stage", "mod"), "01 · Título editado");
  assert.equal(ctx.itemLabel("stage", "accessory"), "Acessório");
  assert.equal(ctx.itemLabel("stage", "custom"), "Grupo publicado");
  assert.equal(ctx.itemLabel("stage", "missing"), "missing");
  assert.equal(ctx.priceLabel("base", "mat"), "Material editado");
  assert.equal(ctx.priceLabel("base", "mod"), "01 · Título original");
  assert.equal(ctx.priceLabel("base", "missing"), "missing");
  assert.match(source, /label\.textContent = item\.label/);
  assert.match(source, /title\.textContent = item\.label/);
  assert.match(source, /section\?\.label \|\| hierarchyEditorCopy\.newGroupDefault/);
});

test("Viewer section headings use interface copy while element text remains data-safe", () => {
  const source = fs.readFileSync(path.join(root, "app/viewer/viewer.js"), "utf8");
  const sections = source.split("\n").filter(line => line.includes("const block = section("));
  assert.equal(sections.length, 4);
  assert.ok(sections.some(line => line.includes('section("overview"') && !line.includes("viewerText(")));
  assert.ok(source.includes('viewerSceneCopy("heading", "Cena interativa")'));
  assert.ok(source.includes('viewerSceneCopy("instruction",'));
  for (const key of ["sections.viewsTitle", "sections.viewsDescription", "sections.detailsTitle", "sections.detailsDescription"]) {
    assert.ok(source.includes('viewerText("' + key + '"'), key);
  }
  const vm = require("node:vm");
  const a = source.indexOf("function element("), b = source.indexOf("function valueFor(", a);
  assert.ok(a >= 0 && b > a);
  const ctx = { document: { createElement: tag => ({ tag, append() {}, textContent: "",
    set innerHTML(_value) { throw Error("HTML interpretation is forbidden"); } }) } };
  vm.runInNewContext(source.slice(a, b) + "; Object.assign(globalThis, {element, section});", ctx);
  const text = "<img src=x onerror=alert(1)>";
  assert.equal(ctx.element("span", "", text).textContent, text);
});

test("Admin rule selections preserve authored labels and fixed option copy as text", () => {
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(root, "app/admin/admin.js"), "utf8");
  const start = source.indexOf("function makeRuleSelect(");
  const end = source.indexOf("function renderMaterials(", start);
  assert.ok(start >= 0 && end > start);
  const document = {
    createTextNode: text => ({ textContent: text }),
    createElement(tag) {
      return {
        tag, dataset: {}, children: [], textContent: "",
        append(...nodes) { this.children.push(...nodes); },
        set innerHTML(_value) { throw Error("HTML interpretation is forbidden"); }
      };
    }
  };
  const context = { document };
  vm.runInNewContext(source.slice(start, end) + "; Object.assign(globalThis, {makeRuleSelect});", context);
  const field = context.makeRuleSelect("Acabamento inicial", "edited", "initialFinish", [
    ["none", "Definir depois"], ["edited", "<Acabamento editado>"]
  ]);
  assert.equal(field.children[0].textContent, "Acabamento inicial");
  const select = field.children[1];
  assert.equal(select.dataset.initialFinish, "true");
  assert.deepEqual(select.children.map(option => [option.value, option.textContent, option.selected]), [
    ["none", "Definir depois", false], ["edited", "<Acabamento editado>", true]
  ]);
  const multiple = context.makeRuleSelect("Requisitos", ["a", "c"], "requires", [
    ["a", "A"], ["b", "B"], ["c", "C"]
  ], true).children[1];
  assert.equal(multiple.multiple, true);
  assert.deepEqual(multiple.children.map(option => option.selected), [true, false, true]);
});

test("Admin stage prompts agree with interface labels for each stage kind", () => {
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(root, "app/admin/admin.js"), "utf8");
  const start = source.indexOf('byId("addStageButton").addEventListener');
  const end = source.indexOf('byId("addMaterialButton").addEventListener', start);
  assert.ok(start >= 0 && end > start);
  const copy = require("../app/core/ui-copy.js").admin.hierarchyEditor;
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
  const copy = require("../app/core/ui-copy.js").admin.hierarchyEditor;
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

test("Browser replaceChildren compatibility preserves nodes and renders values as text", () => {
  const vm = require("node:vm");
  class Element {
    constructor() { this.children = []; }
    get firstChild() { return this.children[0]; }
    removeChild(child) { assert.equal(this.children.shift(), child); }
    appendChild(child) { this.children.push(child); }
  }
  const window = { Element, document: { createTextNode: text => ({ nodeType: 3, text }) } };
  vm.runInNewContext(fs.readFileSync(path.join(root, "app/core/browser-compat.js"), "utf8"), { window });
  const target = new Element(), existing = { nodeType: 1 };
  target.appendChild({ nodeType: 1 });
  target.replaceChildren(existing, "<b>literal</b>", 42);
  assert.equal(target.children[0], existing);
  assert.deepEqual(target.children.slice(1), [
    { nodeType: 3, text: "<b>literal</b>" }, { nodeType: 3, text: "42" }
  ]);
  target.replaceChildren();
  assert.equal(target.children.length, 0);
});

test("Hierarchy success feedback is optional and caller owned", () => {
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(root, "app/admin/admin.js"), "utf8");
  const start = source.indexOf("function commitHierarchy(");
  const end = source.indexOf("function defaultEmptyPlacement(", start);
  assert.ok(start >= 0 && end > start);
  const messages = [], calls = [];
  const ctx = {
    model: {}, hierarchyErrors: () => [], hierarchyStructureValidationCandidate: x => x,
    rememberHierarchyControl: () => () => calls.push("restore"),
    renderStages: () => calls.push("render"), saveMessage: {},
    setMessage: (_target, message, kind) => messages.push([message, kind])
  };
  vm.runInNewContext(source.slice(start, end) + "; globalThis.commitHierarchy = commitHierarchy;", ctx);
  assert.equal(ctx.commitHierarchy({}), true);
  assert.equal(messages.length, 0);
  assert.equal(ctx.commitHierarchy({}, "Caller message"), true);
  assert.deepEqual(messages, [["Caller message", "success"]]);
  assert.deepEqual(calls, ["render", "restore", "render", "restore"]);
});


test("Viewer data errors link to the fixed localized startup alert", () => {
  const inventory = JSON.parse(fs.readFileSync(path.join(root, "architecture/arc13/ui-text-candidates.json"), "utf8"));
  const allSources = inventory.sourceEntries.filter(item => item.source === "app/viewer/public-data.js"
    && item.sourceRole === "error-message-source");
  const sources = allSources.filter(item => item.consumerLinkStatus === "fixed-fallback-only");
  for (const item of allSources.filter(item => !sources.includes(item))) {
    assert.equal(item.classification, "unreviewed");
    assert.equal(item.consumerLinkStatus, "manual-consumer-review");
    assert.ok(!item.failureFallbackRefs?.length);
  }
  assert.deepEqual(sources.map(item => item.line).sort((a, b) => a - b), [24, 32, 35, 39, 45, 52, 63, 73, 80, 85].map(n => sourceLine("app/viewer/public-data.js", n)));
  const sinks = new Map(inventory.entries.map(item => [item.id, item]));
  for (const item of sources) {
    assert.equal(item.consumerLinkStatus, "fixed-fallback-only");
    assert.equal(item.failureFallbackRefs.length, 1);
    const ref = item.failureFallbackRefs[0], sink = sinks.get(ref.sinkId);
    assert.ok(sink, item.id);
    assert.equal(ref.source, "app/viewer/viewer.js");
    assert.equal(ref.line, targetLine("app/viewer/viewer.js", 228));
    assert.match(ref.expression, /viewerCopy\("unavailable"/);
    assert.equal(sink.source, ref.source);
    assert.equal(sink.line, ref.line);
  }
});

test("Viewer startup adapter errors link to the startup alert only where proven", () => {
  const inventory = JSON.parse(fs.readFileSync(path.join(root, "architecture/arc13/ui-text-candidates.json"), "utf8"));
  const sources = inventory.sourceEntries.filter(item => item.source === "app/viewer/scene-adapters.js"
    && item.sourceRole === "error-message-source");
  const linked = sources.filter(item => item.consumerLinkStatus === "fixed-fallback-only");
  assert.deepEqual(linked.map(item => item.line).sort((a, b) => a - b),
    [248, 254, 257, 267, 283, 285, 303, 309, 315, 324, 335, 346].map(n => sourceLine("app/viewer/scene-adapters.js", n)));
  for (const item of linked) {
    assert.equal(item.failureFallbackRefs.length, 1);
    assert.equal(item.failureFallbackRefs[0].source, "app/viewer/viewer.js");
    assert.equal(item.failureFallbackRefs[0].line, targetLine("app/viewer/viewer.js", 228));
    assert.ok(inventory.entries.some(sink => sink.id === item.failureFallbackRefs[0].sinkId));
  }
  for (const line of [197]) {
    const item = sources.find(source => source.line === sourceLine("app/viewer/scene-adapters.js", line));
    assert.equal(item.classification, "diagnostic");
    assert.notEqual(item.consumerLinkStatus, "fixed-fallback-only");
  }
  // The changed local-study guard is a new occurrence, without inherited approval.
  const changed = sources.filter(item => item.value?.startsWith("Acabamento inicial ausente"));
  assert.equal(changed.length, 1);
  assert.equal(changed[0].classification, "unreviewed");
  assert.equal(changed[0].consumerLinkStatus, "manual-consumer-review");
});

test("runtime failure boundaries retain exact localized consumer links", () => {
  const inventory = JSON.parse(fs.readFileSync(path.join(root, "architecture/arc13/ui-text-candidates.json"), "utf8"));
  const sinks = new Map(inventory.entries.map(item => [item.id, item]));
  const cases = [
    ["app/app.js", [2751, 2752, 2926], ["app/app.js:2697"]],
    ["app/core/private-navigation.js", [86], ["app/core/private-navigation.js:66"]],
    ["app/core/private-navigation.js", [232], ["app/core/private-navigation.js:131"]],
    ["app/core/public-video-fullscreen.js", [52, 61], ["app/core/public-video-fullscreen.js:66"]],
    ["app/access/manage.js", [71, 76], ["app/access/manage.js:153", "app/access/manage.js:172", "app/access/manage.js:223"]],
    ["app/core/admin-bootstrap-retry.mjs", [82, 85], ["app/admin/admin.js:1825", "app/admin/admin.js:2603"]],
    ["app/core/published-buyer-projection.js", [14, 18, 39, 204], ["app/app.js:2697"]],
    ["app/landing/landing.js", [273], ["app/index.html:67"]]
  ];
  for (const [source, lines, targets] of cases) for (const line of lines) {
    const item = inventory.sourceEntries.find(entry => entry.source === source && entry.line === sourceLine(source, line)
      && entry.sourceRole === "error-message-source");
    assert.ok(item, source + ":" + line);
    assert.equal(item.consumerLinkStatus, "fixed-fallback-only", item.id);
    assert.deepEqual(item.failureFallbackRefs.map(ref => ref.source + ":" + ref.line).sort(),
      targets.map(target => {
        const split = target.lastIndexOf(":");
        const source = target.slice(0, split);
        return source + ":" + targetLine(source, Number(target.slice(split + 1)));
      }).sort());
    for (const ref of item.failureFallbackRefs) {
      const sink = sinks.get(ref.sinkId);
      assert.ok(sink, item.id + " has an existing sink");
      assert.equal(sink.source, ref.source);
      assert.equal(sink.line, ref.line);
    }
  }
});
