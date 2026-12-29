"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");

// Exercita o código entregue ao navegador, não outro validador substituto.
// A resposta é inteiramente em memória, sem Netlify, banco, deploy ou network.
const source = readFileSync(resolve(__dirname, "../../app/viewer/public-data.js"), "utf8");
const viewerSource = readFileSync(resolve(__dirname, "../../app/viewer/viewer.js"), "utf8");
const adapterSources = [
  "core/ui-copy.js", "data/scene-data.js", "data/catalog-data.js", "core/state.js",
  "core/visibility.js", "core/validation.js", "core/finishes.js", "core/scene-geometry.js",
  "core/scene-component.js", "viewer/data.js", "viewer/public-data.js", "viewer/scene-adapters.js"
];
const UNPRICED = "PublicModulePresentation2D 0.1";
const PRICED = "PublicModulePresentation2D 0.2";
function fixture(version = UNPRICED) {
  return {
    schemaVersion: version,
    modules: [{
      id: "module-01", title: "Módulo A",
      nominalDimensionsMm: { width: 1000, height: 800, depth: 550 },
      dimensionLabel: "1000 × 800 × 550 mm",
      ...(version === PRICED ? { basePriceCents: 45200 } : {})
    }],
    publicState: {
      viewerEntities: { "module-01": true },
      finishId: "base-light",
      availableFinishes: [{ id: "base-light", label: "Branco", color: "#faf9f6", textureAsset: "", textureSize: "cover" }]
    }
  };
}
function assertPublicWireAllowlist(result) {
  assert.deepEqual(Object.keys(result).sort(), ["publicModules", "publicState"]);
  assert.deepEqual(Object.keys(result.publicState).sort(), ["availableFinishes", "finishId", "viewerEntities"]);
  const moduleKeys = new Set([
    "id", "referenceLabel", "title", "description", "category", "dimensionLabel",
    "nominalDimensionsMm", "benefits", "components", "requirements", "basePriceCents"
  ]);
  for (const module of result.publicModules) {
    assert.ok(Object.keys(module).every((key) => moduleKeys.has(key)));
    assert.deepEqual(Object.keys(module.nominalDimensionsMm).sort(), ["depth", "height", "width"]);
  }
  for (const finish of result.publicState.availableFinishes)
    assert.deepEqual(Object.keys(finish).sort(), ["color", "id", "label", "textureAsset", "textureSize"]);
}

test("failed published Viewer startup releases a partially mounted scene", async () => {
  const events = [];
  const root = {
    children: [],
    replaceChildren(...children) { this.children = children; },
    append(child) { this.children.push(child); }
  };
  const element = (tag) => ({
    tag, children: [], attributes: {}, handlers: {},
    append(...children) { this.children.push(...children); },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, handler) { this.handlers[name] = handler; },
    focus() { document.activeElement = this; }
  });
  const window = {
    CASA_PUBLIC_VIEWER: { layout: ["scene"] },
    CASA_PUBLIC_VIEWER_DATA: { load: async () => ({}) },
    CASA_PUBLIC_SCENE_ADAPTERS: { create: () => ({
      getState: () => ({ visibleModuleIds: ["module-01"] }),
      mount() { events.push("mount"); },
      subscribe() {},
      getSelectedModule() { throw new Error("render failed"); },
      unmount() { events.push("unmount"); }
    }) },
    location: { search: "" },
    history: { state: null },
    addEventListener() {}
  };
  const document = { getElementById: () => root, createElement: element };
  runInNewContext(viewerSource, { window, document, URLSearchParams });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, ["mount", "unmount"]);
  assert.equal(root.children.length, 1);
  const feedback = root.children[0];
  assert.equal(feedback.className, "viewer-public-feedback");
  assert.equal(feedback.children[0].className, "viewer-public-error");
  assert.equal(feedback.children[0].attributes.role, "alert");
  assert.equal(feedback.children[1].textContent, "Tentar novamente");
  feedback.children[1].handlers.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, ["mount", "unmount", "mount", "unmount"]);
  assert.equal(document.activeElement, root.children[0].children[1]);
});
async function invoke(payload, { status = 200, reject = false } = {}) {
  const calls = [];
  const context = {
    window: {
      fetch: async (url, options) => {
        calls.push({ url, options });
        if (reject) throw new Error("simulated_offline");
        return { ok: status >= 200 && status < 300, json: async () => payload };
      }
    }
  };
  runInNewContext(source, context, { filename: "app/viewer/public-data.js" });
  let result, error;
  try { result = await context.window.CASA_PUBLIC_VIEWER_DATA.load(); }
  catch (caught) { error = caught; }
  assert.equal(calls.length, 1, "one read, no data source fallback");
  assert.equal(calls[0].url, "/api/public-modules");
  assert.equal(calls[0].options.method, "GET");
  assert.equal(calls[0].options.cache, "no-store");
  assert.equal(calls[0].options.credentials, "same-origin");
  assert.equal(calls[0].options.headers["X-Public-Modules-Version"], "0.2");
  return { result, error };
}
test("0.1 response has no price: OFF/default are safe for new Viewer", async () => {
  const { result, error } = await invoke(fixture());
  assert.equal(error, undefined);
  assert.equal(result.publicModules.length, 1);
  assert.equal(Object.hasOwn(result.publicModules[0], "basePriceCents"), false);
  assert.equal(result.publicModules[0].dimensionLabel, "1000 × 800 × 550 mm");
});
test("0.2 explicitly priced scalar survives unchanged without local pricebook", async () => {
  const { result, error } = await invoke(fixture(PRICED));
  assert.equal(error, undefined);
  assert.equal(result.publicModules[0].basePriceCents, 45200);
  assertPublicWireAllowlist(result);
  assert.equal(result.publicState.viewerEntities["module-01"], true);
});
test("stale 0.1 clients cannot smuggle prices into the 0.2-capable Viewer", async () => {
  const body = fixture();
  body.modules[0].basePriceCents = 45200;
  const { error, result } = await invoke(body);
  assert.equal(result, undefined);
  assert.match(error.message, /invalid_public_base_price/);
});
test("malformed or unauthorized price scalars fail closed", async () => {
  for (const cents of [0, -1, 100000001, 4.5, "45200", null, Number.NaN, Infinity]) {
    const body = fixture(PRICED);
    body.modules[0].basePriceCents = cents;
    const { error, result } = await invoke(body);
    assert.equal(result, undefined, "must reject cents " + String(cents));
    assert.match(error.message, /invalid_public_base_price/);
  }
});
test("module membership and published scene state remain authoritative", async () => {
  const invalid = [
    (v) => v.modules.push({ ...v.modules[0] }),
    (v) => { v.publicState.viewerEntities = {}; },
    (v) => { v.publicState.finishId = "nonexistent"; },
    (v) => { v.modules[0].nominalDimensionsMm.width = 0; }
  ];
  for (const mutate of invalid) {
    const body = fixture(PRICED);
    mutate(body);
    const { result, error } = await invoke(body);
    assert.equal(result, undefined);
    assert.match(String(error?.message), /^invalid_public_/, "invalid published state must be denied");
  }
});
test("public DTO rejects unknown fields and non-exact nested memberships", async () => {
  const invalid = [
    (v) => { v.admin = { pricing: { secret: true } }; },
    (v) => { v.modules[0].adminNotes = "private"; },
    (v) => { v.modules[0].internalMarginBps = 875; },
    (v) => { v.modules[0].nominalDimensionsMm.widthMm = 1000; },
    (v) => { v.publicState.viewerEntities["unpublished-module"] = true; },
    (v) => { v.publicState.availableFinishes[0].internalCost = 12; },
    (v) => { v.publicState.availableFinishes[0].textureAsset = "https://example.test/finish.png"; },
    (v) => { v.publicState.debug = true; }
  ];
  for (const mutate of invalid) {
    const body = fixture();
    mutate(body);
    const { result, error } = await invoke(body);
    assert.equal(result, undefined);
    assert.match(String(error?.message), /^invalid_public_/);
  }
});
test("HTTP failure, network failure, unknown schema: no fallback to local catalog", async () => {
  for (const options of [{ status: 503 }, { reject: true }]) {
    const { result, error } = await invoke(fixture(PRICED), options);
    assert.equal(result, undefined);
    assert.ok(error);
  }
  const unknown = fixture("PublicModulePresentation2D 0.3");
  unknown.modules[0].basePriceCents = 45200;
  const { result, error } = await invoke(unknown);
  assert.equal(result, undefined);
  assert.match(error.message, /invalid_public_module_projection/);
});


test("hidden modules cannot carry a public base price", async () => {
  const body = fixture(PRICED);
  body.publicState.viewerEntities["module-01"] = false;
  const denied = await invoke(body);
  assert.equal(denied.result, undefined);
  assert.match(denied.error.message, /invalid_public_base_price/);
  delete body.modules[0].basePriceCents;
  const allowed = await invoke(body);
  assert.equal(allowed.error, undefined, "an unpriced hidden module is a valid projection");
});
test("finish texture sizes follow the authored material contract", async () => {
  for (const size of ["cover", "contain", "120px 120px"]) {
    const body = fixture();
    body.publicState.availableFinishes[0].textureSize = size;
    assert.equal((await invoke(body)).error, undefined, "valid size " + size);
  }
  for (const size of ["", "auto", "calc(100% + 1px)", null, 42]) {
    const body = fixture();
    body.publicState.availableFinishes[0].textureSize = size;
    const denied = await invoke(body);
    assert.equal(denied.result, undefined, "invalid size " + String(size));
    assert.match(denied.error.message, /invalid_public_finish/);
  }
});


test("every public-data validation failure reaches the localized Viewer alert", async () => {
  const cases = [
    [() => {}, 503, "public_modules_unavailable"],
    [v => { v.schemaVersion = "unknown"; }, 200, "invalid_public_module_projection"],
    [v => { v.publicState.entities = {}; }, 200, "invalid_public_module_visibility"],
    [v => { v.modules.push({ ...v.modules[0] }); }, 200, "invalid_public_module_membership"],
    [v => { v.publicState.finishId = "missing"; }, 200, "invalid_public_finish"],
    [v => { v.publicState.viewerEntities = {}; }, 200, "invalid_public_module_visibility"],
    [v => { v.publicState.availableFinishes[0].textureSize = "invalid"; }, 200, "invalid_public_finish"],
    [v => { v.modules[0].title = ""; }, 200, "invalid_public_module_projection"],
    [v => { v.modules[0].basePriceCents = 0; }, 200, "invalid_public_base_price"],
    [v => { v.modules[0].nominalDimensionsMm.width = 0; }, 200, "invalid_public_module_dimensions"]
  ];
  for (const [mutate, status, expectedError] of cases) {
    const payload = fixture(PRICED);
    mutate(payload);
    const { error } = await invoke(payload, { status });
    assert.equal(error?.message, expectedError);
    const root = { children: [], replaceChildren(...children) { this.children = children; }, append(child) { this.children.push(child); } };
    const document = {
      getElementById: () => root,
      createElement: () => ({
        attributes: {}, children: [],
        setAttribute(key, value) { this.attributes[key] = value; },
        append(...children) { this.children.push(...children); },
        addEventListener() {}
      })
    };
    const window = {
      fetch: async () => ({ ok: status === 200, json: async () => payload }),
      CASA_UI_THEME: { getCopy: key => "localized:" + key },
      location: { search: "" }, history: { state: null }, addEventListener() {}
    };
    const context = { window, document, URLSearchParams };
    runInNewContext(source, context);
    runInNewContext(viewerSource, context);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(root.children.length, 1, expectedError);
    const [message, retry] = root.children[0].children;
    assert.equal(message.attributes.role, "alert");
    assert.equal(message.textContent, "localized:viewer.state.unavailable");
    assert.equal(retry.textContent, "localized:viewer.state.retry");
    assert.ok(!message.textContent.includes(expectedError));
  }
});

test("repository adapter rejects invalid startup contracts before mounting", () => {
  const context = { console, structuredClone };
  context.window = context;
  for (const pathname of adapterSources) runInNewContext(readFileSync(resolve(__dirname, "../../app", pathname), "utf8"), context, { filename: pathname });
  const catalog = context.CASA_EM_MODULOS_CATALOG;
  const dependencies = {
    scene: context.CASA_EM_MODULOS_SCENE, catalog, core: context.CasaModulesCore,
    visibility: context.CasaModulesVisibility, validation: context.CasaModulesValidation
  };
  const cases = [
    [{ scene: null }, /Contratos Scene2D/],
    [{ sceneComponent: {} }, /Componente compartilhado/],
    [{ inlineMasks: {}, finishApi: {} }, /Contrato de acabamentos/],
    [{ publicModules: [{ id: "missing", title: "Missing" }] }, /Unknown or invalid published module/],
    [{ publicModules: [0, 0].map(() => ({ id: catalog.modules[0].entityId, title: "Duplicate" })) }, /Duplicate published module/],
    [{ publicModules: [] }, /O catálogo não contém módulos/],
    [{ publicState: { viewerEntities: { missing: true } } }, /Invalid public module visibility/],
    [{ publicState: { selectedEntityId: 42 } }, /Invalid public module selection/],
    [{ publicState: { finishId: "missing" } }, /Unknown public finish/],
    [{ publicState: { availableFinishes: [] } }, /Invalid public finish options/],
    [{ publicState: { availableFinishes: [{ id: "bad", label: "" }] } }, /Invalid published finish/],
    [{ allowedFinishIds: ["missing"] }, /Invalid public finish availability or selected finish/]
  ];
  for (const [overrides, expected] of cases)
    assert.throws(() => context.CASA_PUBLIC_SCENE_ADAPTERS.createRepositoryAdapter({ ...dependencies, ...overrides }), expected);
});

test("development Viewer wire gate watches every source exercised by this test", () => {
  const workflow = readFileSync(resolve(__dirname, "../../.github/workflows/development-viewer-price-gate.yml"), "utf8");
  const paths = [
    ...adapterSources.map((source) => "app/" + source),
    "app/viewer/public-data.js", "app/viewer/viewer.js",
    "tests/ci/viewer-price-wire-contract.test.cjs",
    ".github/workflows/development-viewer-price-gate.yml"
  ];
  for (const event of ["pull_request", "push"]) {
    const section = workflow.split("  " + event + ":")[1]?.split(/\n  [a-z_]+:/)[0];
    assert.ok(section, "missing " + event);
    for (const path of paths) assert.ok(section.includes("      - '" + path + "'"), event + " must watch " + path);
  }
});
