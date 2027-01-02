const test = require("node:test");
const assert = require("node:assert/strict");
const campaign = require("../app/core/campaign-contract.js");
const bindings = require("../app/core/campaign-scene-bindings.js");
const pricing = require("../app/core/pricing-contract.js");
const commercial = require("../app/core/commercial-contract.js");
require("../app/core/pricing.js");
require("../app/core/visibility.js");
require("../app/data/laundry-study.js");

// Synthetic prices exist only in this test. The study is never registered
// with the production scene bindings or exposed by a hosted route.
test("the actual laundry study prices and snapshots independently in an isolated registry", () => {
  const { scene, catalog } = globalThis.CASA_LAUNDRY_STUDY;
  const registry = bindings.createRegistry([{ sourceSceneId: "laundry-scene", sourceSceneVersion: 1,
    sceneId: scene.id, manifestVersion: scene.manifestVersion }]);
  const modules = catalog.modules.map((item, index) => ({ id: item.entityId, revision: 1, priceKey: "price-" + index }));
  const rules = { schemaVersion: pricing.SCHEMA, roles: {
    itemBase: { "price-0": { type: "amount", cents: 10000 }, "price-1": { type: "amount", cents: 23000 } },
    handleChoiceTotal: {}, frontFinishAdjustment: {}, localAdjustment: {},
    globalAdjustment: { none: { type: "amount", cents: 0 } }
  }, allocation: { handleFrontTotal: 1 } };
  const catalogData = { schemaVersion: campaign.SCHEMA,
    campaigns: [{ id: "camp", revision: 1, name: "Sintética", timeZone: "America/Sao_Paulo",
      addresses: [{ id: "a", street: "Rua", number: "1", city: "São Paulo", region: "SP", postalCode: "01001000" }],
      originalPeriod: { start: "2027-01-01", end: "2027-01-31" }, changes: [] }],
    developments: [{ id: "d", campaignId: "camp", addressId: "a" }], towers: [{ id: "t", developmentId: "d" }],
    floorPlans: [{ id: "f", towerId: "t" }], rooms: [{ id: "r", floorPlanId: "f" }], units: [],
    collections: [{ id: "laundry", revision: 1, sceneId: "laundry-scene", sceneVersion: 1, modules }],
    priceBooks: [{ campaignId: "camp", collectionId: "laundry", collectionRevision: 1, revision: 1,
      pricing: rules, moduleRules: Object.fromEntries(modules.map(m => [m.id, { moduleRevision: 1 }])) }],
    bindings: [{ campaignId: "camp", roomId: "r", unitId: null, collectionId: "laundry",
      collectionRevision: 1, priceBookRevision: 1 }] };
  const context = campaign.resolveCampaignContext(catalogData, { campaignId: "camp", roomId: "r" }, "2027-01-15T12:00:00.000Z");
  assert.equal(context.ok, true);
  const state = { schemaVersion: "ViewerState2D 2.2",
    visibilityByEntity: Object.fromEntries(scene.entities.map(e => [e.id, true])),
    globalSelections: { ...scene.defaultConfiguration.globalSelections, stonePackageId: "none" },
    localSelections: { finishByEntityId: {} } };
  const visibility = globalThis.CasaModulesVisibility.resolveVisibility(scene, state);
  const engine = globalThis.CasaModulesPricing;
  const estimate = campaign.calculateCampaignEstimate(context, scene, state, catalog, visibility, engine, {}, registry);
  assert.equal(estimate.status, "estimate");
  assert.equal(estimate.totalCents, 33000);
  assert.equal(commercial.captureConfiguration(context, state, estimate).totalCents, 33000);
  assert.equal(campaign.calculateCampaignEstimate(context, scene, state, catalog, visibility, engine).status, "unavailable");
  const missing = structuredClone(context);
  delete missing.pricing.roles.itemBase["price-1"];
  assert.equal(campaign.calculateCampaignEstimate(missing, scene, state, catalog, visibility, engine, {}, registry).status, "unavailable");
  state.visibilityByEntity["laundry-base"] = false;
  const reduced = globalThis.CasaModulesVisibility.resolveVisibility(scene, state);
  assert.equal(campaign.calculateCampaignEstimate(context, scene, state, catalog, reduced, engine, {}, registry).totalCents, 10000);
});
