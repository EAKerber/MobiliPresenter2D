const test = require("node:test");
const assert = require("node:assert/strict");
const campaign = require("../app/core/campaign-contract.js");
const pricing = require("../app/core/pricing-contract.js");
const publicCampaign = require("../app/core/campaign-public.js");

function priceBook(campaignId, base, post) {
  return {
    campaignId, collectionId: "kitchen", collectionRevision: 1, revision: 1,
    pricing: {
      schemaVersion: pricing.SCHEMA,
      roles: {
        itemBase: { "cabinet-v1": { type: "amount", cents: base } },
        handleChoiceTotal: {}, frontFinishAdjustment: {}, localAdjustment: {}, globalAdjustment: {}
      },
      allocation: { handleFrontTotal: 1 }
    },
    moduleRules: { "module-01": { moduleRevision: 2, postCampaign: { enabled: true, cents: post, startsOn: null } } }
  };
}

function fixture() {
  const address = { id: "address", street: "Rua A", number: "1", city: "São Paulo", region: "SP", postalCode: "01001000" };
  const makeCampaign = id => ({
    id, revision: 1, name: id, timeZone: "America/Sao_Paulo", addresses: [address],
    originalPeriod: { start: "2027-01-01", end: "2027-01-31" }, changes: []
  });
  const binding = (campaignId, roomId, unitId = null) => ({
    campaignId, roomId, unitId, collectionId: "kitchen", collectionRevision: 1, priceBookRevision: 1
  });
  return {
    schemaVersion: campaign.SCHEMA,
    campaigns: [makeCampaign("alpha"), makeCampaign("beta")],
    developments: [{ id: "d1", campaignId: "alpha", addressId: "address" }, { id: "d2", campaignId: "beta", addressId: "address" }],
    towers: [{ id: "t1", developmentId: "d1" }, { id: "t2", developmentId: "d2" }],
    floorPlans: [{ id: "f1", towerId: "t1" }, { id: "f2", towerId: "t2" }],
    rooms: [{ id: "r1", floorPlanId: "f1" }, { id: "r2", floorPlanId: "f2" }],
    units: [{ id: "u1", floorPlanId: "f1" }, { id: "u2", floorPlanId: "f2" }],
    collections: [{ id: "kitchen", revision: 1, sceneId: "kitchen-scene", sceneVersion: 1,
      modules: [{ id: "module-01", revision: 2, priceKey: "cabinet-v1" }] }],
    priceBooks: [priceBook("alpha", 10000, 15000), priceBook("beta", 20000, 25000)],
    bindings: [binding("alpha", "r1"), binding("beta", "r2")]
  };
}


const context = require("../app/core/public-campaign-context.js");
const scene = require("../app/data/scene-data.js");
const at = "2027-01-15T12:00:00.000Z";

test("same room can select an exact disclosed collection without ambiguous fallback", () => {
  const catalog = fixture();
  catalog.collections.push({ ...structuredClone(catalog.collections[0]), id: "other" });
  catalog.priceBooks.push({ ...structuredClone(catalog.priceBooks[0]), collectionId: "other" });
  catalog.bindings.push({ ...catalog.bindings[0], collectionId: "other" });
  catalog.disclosures = ["kitchen", "other"].map(collectionId => ({
    campaignId: "alpha", collectionId, collectionRevision: 1, enabled: true, approved: true, showPrices: true
  }));
  assert.deepEqual(campaign.validateCatalog(catalog), []);
  const legacy = { campaignId: "alpha", roomId: "r1", unitId: null };
  assert.equal(campaign.resolveCampaignContext(catalog, legacy, at).code, "ambiguous_binding");
  const selection = { ...legacy, collectionId: "other", collectionRevision: 1 };
  assert.deepEqual(context.selection(context.query(selection)), selection);
  assert.equal(campaign.resolveCampaignContext(catalog, selection, at).collectionId, "other");
  const projected = publicCampaign.publicCampaignContext(catalog, selection, at);
  assert.equal(projected.collectionId, "other");
  assert.equal(context.validate(projected, selection, scene).collectionId, "other");
  assert.throws(() => context.validate(projected, { ...selection, collectionId: "kitchen" }, scene));
  catalog.disclosures[1].approved = false;
  assert.equal(publicCampaign.publicCampaignContext(catalog, selection, at).code, "context_not_disclosed");
  assert.equal(campaign.resolveCampaignContext(catalog, { ...selection, collectionRevision: 2 }, at).code, "binding_unavailable");
  assert.equal(campaign.resolveCampaignContext(catalog, { ...legacy, collectionId: "other" }, at).code, "invalid_context");
  for (const query of ["campaignId=alpha&roomId=r1&collectionId=other",
    "campaignId=alpha&roomId=r1&collectionId=other&collectionRevision=0",
    "campaignId=alpha&roomId=r1&collectionId=other&collectionRevision=1&collectionRevision=2"]) {
    assert.throws(() => context.selection(query));
  }
});
