import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const bindings = require("../app/core/campaign-scene-bindings.js");
const api = require("../app/core/public-campaign-context.js");
const window = {};
vm.runInNewContext(readFileSync(new URL("../app/data/scene-data.js", import.meta.url), "utf8"), { window });
const scene = window.CASA_EM_MODULOS_SCENE;
const requested = { campaignId: "alpha", roomId: "room-1", unitId: null };
const payload = { ok: true, ...requested, campaignRevision: 2, campaignStatus: "active",
  collectionId: "kitchen", collectionRevision: 1, sceneId: "kitchen-scene", sceneVersion: 1,
  modules: [{ id: "module-01", status: "available" }, { id: "module-02", status: "unavailable" }] };

test("campaign workspace accepts only its published transport schema", () => {
  const workspace = { schemaVersion: api.WORKSPACE_SCHEMA, context: payload, objects: { "module-01": { title: "Aéreo" } },
    canNegotiate: false, lightingAvailable: true, services: [{ id: "service", title: "Serviço" }],
    dependencies: [{ id: "dep", dependentId: "module-01", requires: [] }],
    events: [{ id: "event", triggerId: "module-01", when: "enabled", action: "set-enabled", targetId: "module-02" }] };
  assert.equal(api.validateWorkspace(workspace), workspace);
  for (const patch of [{ schemaVersion: undefined }, { schemaVersion: "CampaignWorkspace 2.0" }, { context: null },
    { objects: [] }, { objects: { "module-01": {} } }, { services: [{}] },
    { dependencies: [{ id: "dep", dependentId: "module-01" }] }, { events: [{}] },
    { canNegotiate: "true" }, { lightingAvailable: null }]) {
    assert.throws(() => api.validateWorkspace({ ...workspace, ...patch }));
  }
});

test("workspace and public scene must refer to the same published revision and scope", () => {
  const workspace = { context: { ...payload } };
  assert.equal(api.workspaceContextMatches(workspace, payload), true);
  for (const patch of [{ campaignId: "other" }, { roomId: "other" }, { unitId: "u1" },
    { campaignRevision: 3 }, { collectionId: "other" }, { collectionRevision: 2 },
    { sceneId: "other" }, { sceneVersion: 2 }, { campaignRevision: undefined }]) {
    assert.equal(api.workspaceContextMatches(workspace, { ...payload, ...patch }), false);
  }
});

test("workspace loads scene context only for the supported published DTO version", async () => {
  class Element {
    setAttribute() {}
    addEventListener() {}
    append() {}
    replaceChildren() {}
  }
  const source = readFileSync(new URL("../app/config/campaign-workspace.js", import.meta.url), "utf8");
  for (const [schemaVersion, expectedLoads] of [[api.WORKSPACE_SCHEMA, 1], ["CampaignWorkspace 2.0", 0]]) {
    let contextLoads = 0;
    const browser = {
    window: { CasaPublicCampaignContext: { selection: () => requested, query: () => "query",
      workspaceContextMatches: api.workspaceContextMatches,
      validateWorkspace: api.validateWorkspace, loadScene: async () => { contextLoads++; throw Error("stop"); } },
      CasaCampaignSceneBindings: {createResourceRegistry: () => ({})} },
    document: { documentElement: { hasAttribute: () => true }, createElement: () => new Element(),
      querySelector: () => ({ before() {} }) },
    location: { search: "?campaignId=alpha&roomId=room-1" },
    fetch: async () => ({ ok: true, json: async () => ({
      schemaVersion, context: payload, objects: {}, dependencies: [], events: [], services: [],
      canNegotiate: false, lightingAvailable: false
    }) })
    };
    vm.runInNewContext(source, browser);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(contextLoads, expectedLoads);
  }
});

test("legacy URLs remain unchanged and partial or repeated contexts fail", () => {
  assert.equal(api.selection("?other=1"), null);
  assert.deepEqual(api.selection("?campaignId=alpha&roomId=room-1"), requested);
  assert.equal(api.query(requested), "campaignId=alpha&roomId=room-1");
  for (const search of ["?roomId=x", "?campaignId=a", "?campaignId=a&roomId=b&unitId=", "?campaignId=a&campaignId=b&roomId=c", "?campaignId=..&roomId=b"]) {
    assert.throws(() => api.selection(search));
  }
});
test("scene bindings require a reviewed scene and valid collection revision", () => {
  assert.equal(bindings.resolve("kitchen", 1, "kitchen-scene", 1).sceneId, scene.id);
  assert.equal(bindings.resolve("another-collection", 2, "kitchen-scene", 1).sceneId, scene.id);
  assert.equal(bindings.resolve("kitchen", 0, "kitchen-scene", 1), null);
  assert.equal(bindings.resolve("__proto__", 1, "kitchen-scene", 1), null);
  assert.equal(bindings.resolve("kitchen", 1, "other-scene", 1), null);
  assert.equal(bindings.resolve("kitchen", 1, "kitchen-scene", 2), null);
});
test("context rejects mismatches and unknown or duplicate modules", () => {
  assert.equal(api.validate(payload, requested, scene).modules.length, 2);
  for (const patch of [{ ok: false }, { campaignId: "other" }, { roomId: "other" },
    { unitId: "u1" }, { collectionRevision: 0 }, { sceneVersion: 2 }, { campaignRevision: 0 },
    { modules: [{ id: "unknown", status: "available" }] },
    { modules: [{ id: "module-01", status: "available" }, { id: "module-01", status: "available" }] },
    { modules: [{ id: "module-01", status: "unknown" }] }]) {
    assert.throws(() => api.validate({ ...payload, ...patch }, requested, scene));
  }
  assert.throws(() => api.validate(payload, requested, { ...scene, manifestVersion: "other" }));
});
test("viewer intersects public visibility, hides prices and restricts finish", () => {
  const context = api.validate(payload, requested, scene);
  const projection = { publicModules: [{ id: "module-01", basePriceCents: 123 }, { id: "module-02", basePriceCents: 456 }],
    publicState: { viewerEntities: { "module-01": true, "module-02": true }, finishId: "f1",
      availableFinishes: [{ id: "f1" }, { id: "f2" }] } };
  const result = api.applyViewer(projection, context);
  assert.deepEqual(result.publicModules, [{ id: "module-01" }]);
  assert.deepEqual(result.publicState.viewerEntities, { "module-01": true });
  assert.deepEqual(result.publicState.availableFinishes, [{ id: "f1" }]);
  projection.publicState.viewerEntities["module-01"] = false;
  assert.throws(() => api.applyViewer(projection, context));
});

test("only scoped campaign prices can enter the contextual Viewer", () => {
  const context = api.validate({ ...payload, modules: [{ id: "module-01", status: "available", priceCents: 2000,
    priceKind: "post_campaign" }] }, requested, scene);
  const projection = { publicModules: [{ id: "module-01", basePriceCents: 9999 }],
    publicState: { viewerEntities: { "module-01": true }, finishId: "f", availableFinishes: [{ id: "f" }] } };
  assert.deepEqual(api.applyViewer(projection, context).publicModules,
    [{ id: "module-01", basePriceCents: 2000, campaignPriceKind: "post_campaign" }]);
  assert.throws(() => api.validate({ ...payload, modules: [{ id: "module-01", status: "unavailable", priceCents: 2,
    priceKind: "base" }] }, requested, scene));
});
test("context requests never use cached data or fallback on failure", async () => {
  const old = globalThis.fetch;
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "/api/public-campaigns?campaignId=alpha&roomId=room-1");
      assert.equal(options.cache, "no-store");
      return { ok: false };
    };
    await assert.rejects(api.load(requested, scene));
    globalThis.fetch = async () => ({ ok: true, json: async () => payload });
    assert.equal((await api.load(requested, scene)).campaignId, "alpha");
  } finally { globalThis.fetch = old; }
});

test("viewer rejects duplicate projected modules even when the count matches", () => {
  const context = api.validate({ ...payload, modules: [
    { id: "module-01", status: "available" }, { id: "module-02", status: "available" }
  ] }, requested, scene);
  const projection = { publicModules: [{ id: "module-01" }, { id: "module-01" }],
    publicState: { viewerEntities: { "module-01": true, "module-02": true }, finishId: "f1",
      availableFinishes: [{ id: "f1" }] } };
  assert.throws(() => api.applyViewer(projection, context), /campaign_projection_mismatch/);
});
