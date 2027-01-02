const test = require("node:test");
const assert = require("node:assert/strict");
const resolver = require("../app/core/campaign-configuration-resolver.js");
const commercial = require("../app/core/commercial-contract.js");
const campaign = require("../app/core/campaign-contract.js");
const configuration = require("../app/core/configuration.js");
const administration = require("../app/core/administration-v5.js");
const flow = require("../app/core/flow-model.js");
const catalog = require("../app/data/catalog-data.js");
const priceBook = require("../app/data/mock-price-book.js");
const scene = require("../app/data/scene-data.js");
const defaults = require("../app/data/configurator-settings.js");
const hierarchy = require("../app/data/hierarchy-defaults.js");

function fixture() {
  const published = administration.upgrade(configuration.createDefaultAdministration(defaults, catalog, priceBook, scene),
    configuration, flow, catalog, priceBook, scene, hierarchy);
  const modules = catalog.modules.map(m => ({ id: m.entityId, revision: 1, priceKey: m.entityId }));
  const campaignCatalog = { schemaVersion: campaign.SCHEMA,
    campaigns: [{ id: "camp", revision: 1, name: "Teste", timeZone: "America/Sao_Paulo",
      addresses: [{ id: "a", street: "Rua", number: "1", city: "São Paulo", region: "SP", postalCode: "01001000" }],
      originalPeriod: { start: "2027-01-01", end: "2027-01-31" }, changes: [] }],
    developments: [{ id: "d", campaignId: "camp", addressId: "a" }], towers: [{ id: "t", developmentId: "d" }],
    floorPlans: [{ id: "f", towerId: "t" }], rooms: [{ id: "r", floorPlanId: "f" }], units: [],
    collections: [{ id: "kitchen", revision: 1, sceneId: "kitchen-scene", sceneVersion: 1, modules }],
    priceBooks: [{ campaignId: "camp", collectionId: "kitchen", collectionRevision: 1, revision: 1,
      pricing: structuredClone(published.pricing), moduleRules: Object.fromEntries(modules.map(m => [m.id, { moduleRevision: 1 }])) }],
    bindings: [{ campaignId: "camp", roomId: "r", unitId: null, collectionId: "kitchen", collectionRevision: 1, priceBookRevision: 1 }] };
  const state = { schemaVersion: "ViewerState2D 2.2",
    visibilityByEntity: Object.fromEntries(scene.entities.map(e => [e.id, scene.defaultConfiguration.visible.includes(e.id)])),
    globalSelections: { finishId: published.initialState.finishId, handleId: "none",
      stonePackageId: "stone-existing", serviceIds: [] }, localSelections: { finishByEntityId: {} } };
  return { published, campaignCatalog, state, selection: { campaignId: "camp", roomId: "r" }, at: "2027-01-15T12:00:00.000Z" };
}


require("../app/data/laundry-study.js");
const study = globalThis.CASA_LAUNDRY_STUDY;
test("scene resource bundles stay isolated and unsupported study cannot borrow kitchen pricing", () => {
  const kitchen = resolver.createConfigurationResolver({ scene, catalog, priceBook, hierarchy });
  const input = fixture();
  const first = kitchen.resolveConfiguration(input);
  assert.equal(first.ok, true);
  const studyResolver = resolver.createConfigurationResolver({
    scene: study.scene, catalog: study.catalog, priceBook, hierarchy
  });
  const studyInput = structuredClone(input);
  studyInput.campaignCatalog.collections[0].sceneId = "laundry-scene";
  const rejected = studyResolver.resolveConfiguration(studyInput);
  assert.equal(rejected.code, "scene_unavailable");
  assert.equal(kitchen.resolveConfiguration(studyInput).code, "scene_unavailable");
  const returned = kitchen.resolveConfiguration(input);
  assert.equal(returned.ok, true);
  assert.deepEqual(returned.estimate, first.estimate);
  assert.notEqual(returned.state, first.state);
  const invalid = structuredClone(input);
  invalid.published.schemaVersion = "unknown";
  assert.equal(kitchen.resolveConfiguration(invalid).code, "published_configuration_invalid");
  assert.throws(() => resolver.createConfigurationResolver({ scene: study.scene }));
});
