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

test("server resolves published V5 and campaign prices, capturing source revision", () => {
  const input = fixture();
  const result = resolver.resolveConfiguration(input);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.estimate.status, "estimate");
  const snapshot = commercial.captureConfiguration(result.context, result.state, result.estimate);
  assert.equal(snapshot.context.administrationRevision, input.published.revision);
  assert.ok(snapshot.totalCents > 0);
  input.state.totalCents = 1;
  input.state.pricing = { fake: 1 };
  const again = resolver.resolveConfiguration(input);
  assert.equal(again.estimate.totalCents, snapshot.totalCents);
});

test("issued conditional service clauses follow the actual priced lighting selection", () => {
  const template = { id: "template", revision: 1, status: "approved", sections: [{ id: "terms", title: "Termos", clauses: [
    { id: "light", text: "Iluminação incluída", when: { kind: "service", id: "lighting-08", present: true } },
    { id: "no-light", text: "Sem iluminação", when: { kind: "service", id: "lighting-08", present: false } }
  ] }] };
  const policy = { id: "policy", revision: 1, status: "approved", discount: { basis: "configuration-total", maxBps: 0 },
    cost: { basis: "configuration", cents: 0 }, commission: { basis: "net-sale", bps: 0 }, bonus: { basis: "fixed", cents: 0 } };
  for (const enabled of [true, false]) {
    const input = fixture();
    input.state.visibilityByEntity["lighting-08"] = enabled;
    const resolved = resolver.resolveConfiguration(input);
    assert.equal(resolved.ok, true, JSON.stringify(resolved));
    assert.equal(resolved.state.globalSelections.serviceIds.includes("lighting-08"), false);
    assert.equal(resolved.estimate.global.items.some(row => row.id === "lighting-08" && row.scope === "service"), enabled);
    const configuration = commercial.captureConfiguration(resolved.context, resolved.state, resolved.estimate);
    const draft = commercial.createNegotiation({ id: "neg", sellerId: "seller", client: { id: "client", name: "Cliente" },
      configuration, actorId: "seller", at: input.at });
    const issued = commercial.issueContract(draft, { expectedRevision: 1, actorId: "seller", at: input.at,
      contractId: "contract", policy, discountBps: 0, template });
    assert.deepEqual(issued.contracts[0].document.sections[0].clauses.map(row => row.id), [enabled ? "light" : "no-light"]);
    assert.equal(commercial.validateNegotiation(issued), true);
  }
});

test("server requires explicit enrollment for each unit, even on a bound floor plan", () => {
  const input = fixture();
  input.campaignCatalog.units.push({ id: "u", floorPlanId: "f" });
  input.selection.unitId = "u";
  assert.equal(resolver.resolveConfiguration(input).code, "binding_unavailable");
  input.campaignCatalog.bindings.push({ ...input.campaignCatalog.bindings[0], unitId: "u" });
  assert.equal(resolver.resolveConfiguration(input).ok, true);
  input.campaignCatalog.developments[0].addressId = "other";
  assert.equal(resolver.resolveConfiguration(input).code, "invalid_catalog");
});

test("server rejects unknown scenes, unpublished modules, invalid options and invalid publication", () => {
  let input = fixture();
  input.campaignCatalog.collections[0].sceneVersion = 2;
  assert.equal(resolver.resolveConfiguration(input).code, "scene_unavailable");
  input = fixture();
  input.state.globalSelections.finishId = "private";
  assert.equal(resolver.resolveConfiguration(input).code, "selection_not_available");
  input = fixture();
  input.state.localSelections.finishByEntityId["module-01"] = input.state.globalSelections.finishId;
  assert.equal(resolver.resolveConfiguration(input).code, "selection_not_available");
  input = fixture();
  input.state.visibilityByEntity["module-04"] = false;
  input.state.visibilityByEntity["lighting-08"] = true;
  assert.equal(resolver.resolveConfiguration(input).code, "selection_requirements_unmet");
  input = fixture();
  for (const entity of scene.entities.filter(item => item.controllable)) input.state.visibilityByEntity[entity.id] = false;
  assert.equal(resolver.resolveConfiguration(input).code, "empty_configuration");
  input = fixture();
  input.state.visibilityByEntity["unknown"] = true;
  assert.equal(resolver.resolveConfiguration(input).code, "invalid_visibility");
  input = fixture();
  input.state.visibilityByEntity["approved-stone-02"] = false;
  assert.equal(resolver.resolveConfiguration(input).code, "invalid_visibility");
  input = fixture();
  input.published.schemaVersion = "old";
  assert.equal(resolver.resolveConfiguration(input).code, "published_configuration_invalid");
  input = fixture();
  input.campaignCatalog.collections[0].modules.pop();
  input.campaignCatalog.priceBooks[0].moduleRules = Object.fromEntries(
    Object.entries(input.campaignCatalog.priceBooks[0].moduleRules).filter(([id]) => id !== "module-07"));
  assert.equal(resolver.resolveConfiguration(input).code, "module_not_available");
});

test("missing campaign finish, handle, local or global prices cannot become a valid commercial estimate", () => {
  for (const remove of [
    input => { delete input.campaignCatalog.priceBooks[0].pricing.roles.frontFinishAdjustment[input.state.globalSelections.finishId]; },
    input => { delete input.campaignCatalog.priceBooks[0].pricing.roles.handleChoiceTotal.none; },
    input => {
      const module = catalog.modules.find(m => input.state.visibilityByEntity[m.entityId] && m.commercial.mandatoryLocalChargeIds.length);
      assert.ok(module);
      delete input.campaignCatalog.priceBooks[0].pricing.roles.localAdjustment[
        module.entityId + ":" + module.commercial.mandatoryLocalChargeIds[0]];
    },
    input => { delete input.campaignCatalog.priceBooks[0].pricing.roles.globalAdjustment["stone-existing"]; }
  ]) {
    const input = fixture();
    remove(input);
    assert.equal(resolver.resolveConfiguration(input).code, "price_unavailable");
  }
});

test("campaign adjustments reach the commercial discount and net commission", () => {
  const input = fixture();
  const roles = input.campaignCatalog.priceBooks[0].pricing.roles;
  const finish = input.state.globalSelections.finishId;
  roles.frontFinishAdjustment[finish] = { type: "amount", cents: 500 };
  roles.globalAdjustment["stone-existing"] = { type: "amount", cents: 300 };
  const localModule = catalog.modules.find(m => input.state.visibilityByEntity[m.entityId] && m.commercial.mandatoryLocalChargeIds.length);
  const localKey = localModule.entityId + ":" + localModule.commercial.mandatoryLocalChargeIds[0];
  roles.localAdjustment[localKey] = { type: "amount", cents: 400 };
  const result = resolver.resolveConfiguration(input);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.estimate.breakdown.globalCents >= 300, true);
  const entry = result.estimate.moduleEstimates.find(row => row.item.entityId === localModule.entityId);
  assert.ok(entry.estimate.localCents >= 400);
  assert.ok(entry.estimate.finishCents >= 500);
  const snapshot = commercial.captureConfiguration(result.context, result.state, result.estimate);
  const financial = commercial.calculateCommercial(snapshot, { id: "p", revision: 1, status: "approved",
    discount: { basis: "configuration-total", maxBps: 1000 }, cost: { basis: "configuration", cents: 0 },
    commission: { basis: "net-sale", bps: 500 }, bonus: { basis: "fixed", cents: 0 } }, 1000);
  assert.equal(financial.grossCents, snapshot.totalCents);
  assert.equal(financial.netCents, financial.grossCents - Math.round(financial.grossCents * 0.1));
  assert.equal(financial.commissionCents, Math.round(financial.netCents * 0.05));
});

test("CAM-10 campaign handle price reaches the commercial snapshot", () => {
  const input = fixture();
  const product = input.published.handleProducts.find(item => item.enabled !== false && item.id !== "none");
  assert.ok(product);
  input.state.globalSelections.handleId = product.id;
  const roles = input.campaignCatalog.priceBooks[0].pricing.roles;
  roles.handleChoiceTotal[product.id] = { type: "amount", cents: 12345 };
  const result = resolver.resolveConfiguration(input);
  assert.equal(result.ok, true, JSON.stringify(result));
  const baseline = structuredClone(input);
  baseline.campaignCatalog.priceBooks[0].pricing.roles.handleChoiceTotal[product.id] = { type: "amount", cents: 0 };
  const zero = resolver.resolveConfiguration(baseline);
  assert.equal(zero.ok, true, JSON.stringify(zero));
  assert.ok(result.estimate.breakdown.handlesCents > 0);
  assert.equal(result.estimate.totalCents - zero.estimate.totalCents, result.estimate.breakdown.handlesCents);
  const snapshot = commercial.captureConfiguration(result.context, result.state, result.estimate);
  assert.equal(snapshot.totalCents, result.estimate.totalCents);
  assert.equal(snapshot.state.globalSelections.handleId, product.id);
});

test("distinct published collections and revisions can use the same reviewed scene", () => {
  const input = fixture();
  const second = structuredClone(input.campaignCatalog.collections[0]);
  second.id = "laundry-furniture"; second.revision = 2;
  // Revisions are sequential for each collection.
  input.campaignCatalog.collections.push({ ...structuredClone(second), revision: 1 }, second);
  const book = structuredClone(input.campaignCatalog.priceBooks[0]);
  book.collectionId = second.id; book.collectionRevision = 2;
  input.campaignCatalog.priceBooks.push(book);
  Object.assign(input.campaignCatalog.bindings[0], { collectionId: second.id, collectionRevision: 2 });
  const result = resolver.resolveConfiguration(input);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.context.collectionId, second.id);
  assert.equal(result.context.collectionRevision, 2);
  assert.ok(result.estimate.totalCents > 0);
  input.campaignCatalog.collections.find(row => row.id === second.id && row.revision === 2).sceneVersion = 999;
  assert.equal(resolver.resolveConfiguration(input).code, "scene_unavailable");
});
