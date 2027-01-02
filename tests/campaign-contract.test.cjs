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
    moduleRules: { cabinet: { moduleRevision: 2, postCampaign: { enabled: true, cents: post, startsOn: null } } }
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
      modules: [{ id: "cabinet", revision: 2, priceKey: "cabinet-v1" }] }],
    priceBooks: [priceBook("alpha", 10000, 15000), priceBook("beta", 20000, 25000)],
    bindings: [binding("alpha", "r1"), binding("beta", "r2")]
  };
}

const at = "2027-01-15T12:00:00.000Z";
const select = (catalog, campaignId = "alpha", roomId = "r1", unitId = null, time = at) =>
  campaign.resolveCampaignContext(catalog, { campaignId, roomId, unitId }, time);
const amount = result => result.pricing.roles.itemBase["cabinet-v1"]?.cents;

test("a disclosed collection cannot publish an unbound scene or its prices", () => {
  for (const change of [{ sceneId: "laundry-scene" }, { sceneVersion: 2 }]) {
    const catalog = fixture();
    catalog.disclosures = [{ campaignId: "alpha", collectionId: "kitchen", collectionRevision: 1,
      enabled: true, approved: true, showPrices: true }];
    assert.equal(publicCampaign.projectPublicCampaigns(catalog).campaigns.length, 1);
    Object.assign(catalog.collections[0], change);
    assert.equal(select(catalog).ok, true, "domain data remains readable for administration");
    assert.deepEqual(publicCampaign.projectPublicCampaigns(catalog).campaigns, []);
    assert.equal(publicCampaign.publicCampaignContext(catalog, { campaignId: "alpha", roomId: "r1" }, at).code,
      "context_not_disclosed");
  }
});

test("same module resolves distinct campaign prices using typed V5 rules without mutation", () => {
  const catalog = fixture(), original = structuredClone(catalog);
  assert.deepEqual(campaign.validateCatalog(catalog), []);
  const alpha = select(catalog), beta = select(catalog, "beta", "r2");
  assert.equal(alpha.ok, true);
  assert.equal(amount(alpha), 10000);
  assert.equal(amount(beta), 20000);
  assert.deepEqual(pricing.validate(alpha.pricing), []);
  assert.deepEqual(catalog, original);
  assert.equal(select(catalog, "alpha", "r2").code, "binding_unavailable");
  assert.equal(select(catalog, "alpha", "r1", "u2").code, "invalid_context");
});

test("each development must explicitly reference an address in its own campaign", () => {
  const catalog = fixture();
  catalog.campaigns[0].addresses.push({ id: "second", street: "Rua B", number: "2", city: "São Paulo", region: "SP", postalCode: "01002000" });
  catalog.campaigns[1].addresses[0] = { ...catalog.campaigns[1].addresses[0], id: "beta-address" };
  catalog.developments[1].addressId = "beta-address";
  catalog.developments.push({ id: "d3", campaignId: "alpha", addressId: "second" });
  assert.deepEqual(campaign.validateCatalog(catalog), []);
  for (const addressId of [undefined, "beta-address", "missing"]) {
    catalog.developments[2].addressId = addressId;
    assert.ok(campaign.validateCatalog(catalog).includes("invalid:development"));
    assert.equal(select(catalog).code, "invalid_catalog");
  }
});

test("a room binding never enrolls an unbound unit on the same floor plan", () => {
  const catalog = fixture();
  assert.equal(select(catalog).ok, true);
  assert.equal(select(catalog, "alpha", "r1", "u1").code, "binding_unavailable");
  catalog.bindings.push({ campaignId: "alpha", roomId: "r1", unitId: "u1",
    collectionId: "kitchen", collectionRevision: 1, priceBookRevision: 1 });
  assert.equal(select(catalog, "alpha", "r1", "u1").ok, true);
  catalog.units.push({ id: "u3", floorPlanId: "f1" });
  assert.equal(select(catalog, "alpha", "r1", "u3").code, "binding_unavailable");
});

test("inclusive local dates, post price and unavailable before campaign", () => {
  const catalog = fixture();
  assert.equal(select(catalog, "alpha", "r1", null, "2027-01-01T02:59:59.999Z").campaignStatus, "upcoming");
  assert.equal(amount(select(catalog, "alpha", "r1", null, "2027-01-01T02:59:59.999Z")), undefined);
  assert.equal(amount(select(catalog, "alpha", "r1", null, "2027-02-01T02:59:59.999Z")), 10000);
  const after = select(catalog, "alpha", "r1", null, "2027-02-01T03:00:00.000Z");
  assert.equal(after.campaignStatus, "ended");
  assert.equal(after.modules[0].priceKind, "post_campaign");
  assert.equal(amount(after), 15000);
  assert.equal(select(catalog, "alpha", "r1", null, "bad").code, "invalid_time");
});

test("period changes preserve original dates and move default post start", () => {
  const catalog = fixture();
  catalog.campaigns[0].changes = [
    { kind: "extended", recordedAt: "2027-01-10T12:00:00.000Z", reason: "Extension",
      period: { start: "2027-01-01", end: "2027-02-10" } },
    { kind: "reduced", recordedAt: "2027-01-11T12:00:00.000Z", reason: "Reduction",
      period: { start: "2027-01-01", end: "2027-02-05" } }
  ];
  assert.deepEqual(campaign.validateCatalog(catalog), []);
  assert.equal(catalog.campaigns[0].originalPeriod.end, "2027-01-31");
  assert.equal(amount(select(catalog, "alpha", "r1", null, "2027-02-04T12:00:00.000Z")), 10000);
  assert.equal(amount(select(catalog, "alpha", "r1", null, "2027-02-06T12:00:00.000Z")), 15000);
  catalog.campaigns[0].changes[0].kind = "reduced";
  assert.ok(campaign.validateCatalog(catalog).includes("invalid:campaign"));
});

test("post toggle, override and explicit start fail closed on unavailable periods", () => {
  const catalog = fixture(), rule = catalog.priceBooks[0].moduleRules.cabinet;
  rule.postCampaign.enabled = false;
  const after = select(catalog, "alpha", "r1", null, "2027-02-02T12:00:00.000Z");
  assert.equal(amount(after), undefined);
  assert.equal(after.modules[0].status, "unavailable");
  rule.postCampaign = { enabled: true, cents: 12000, startsOn: "2027-01-20" };
  assert.equal(amount(select(catalog, "alpha", "r1", null, "2027-01-20T12:00:00.000Z")), 12000);
  rule.availability = { mode: "override", active: false, period: { start: "2027-01-01", end: "2027-03-01" } };
  assert.equal(select(catalog).modules[0].reason, "module_inactive");
  rule.availability.active = true;
  assert.equal(amount(select(catalog, "alpha", "r1", null, "2027-02-02T12:00:00.000Z")), 12000);
  assert.equal(amount(select(catalog, "alpha", "r1", null, "2027-03-02T12:00:00.000Z")), undefined);
});

test("unit override pins collection and price revisions; missing links never fall back", () => {
  const catalog = fixture();
  const collection = structuredClone(catalog.collections[0]);
  collection.revision = 2;
  catalog.collections.push(collection);
  const book = priceBook("alpha", 30000, 35000);
  book.collectionRevision = 2;
  catalog.priceBooks.push(book);
  catalog.bindings.push({ campaignId: "alpha", roomId: "r1", unitId: "u1",
    collectionId: "kitchen", collectionRevision: 2, priceBookRevision: 1 });
  assert.equal(amount(select(catalog, "alpha", "r1", "u1")), 30000);
  assert.equal(amount(select(catalog)), 10000);
  catalog.bindings.at(-1).priceBookRevision = 99;
  assert.equal(select(catalog).code, "invalid_catalog");
});

test("reject duplicate bindings, bad dates, stale module revision and ambiguous references", () => {
  for (const corrupt of [
    c => c.bindings.push(structuredClone(c.bindings[0])),
    c => { c.campaigns[0].originalPeriod.start = "2027-02-30"; },
    c => { c.campaigns[0].timeZone = "Invalid/Zone"; },
    c => { c.priceBooks[0].moduleRules.cabinet.moduleRevision = 1; },
    c => { c.collections[0].modules.push(structuredClone(c.collections[0].modules[0])); },
    c => { c.bindings[0].unitId = "u2"; },
    c => { c.priceBooks[0].moduleRules.cabinet.postCampaign.cents = -1; }
  ]) {
    const catalog = fixture();
    corrupt(catalog);
    assert.equal(select(catalog).code, "invalid_catalog");
  }
});

test("missing module price is unavailable rather than zero or another campaign's price", () => {
  const catalog = fixture();
  delete catalog.priceBooks[0].moduleRules.cabinet;
  const result = select(catalog);
  assert.equal(result.modules[0].reason, "price_unavailable");
  assert.equal(amount(result), undefined);
  assert.equal(amount(select(catalog, "beta", "r2")), 20000);
});

test("resolved campaign prices reach the actual V5 estimate engine with scoped item mapping", () => {
  const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
  const browser = { CasaModulesPricingContract: pricing };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../app/core/pricing.js"), "utf8"), { window: browser });
  const catalog = fixture();
  for (const book of catalog.priceBooks) book.pricing.roles.globalAdjustment["stone-existing"] = { type: "amount", cents: 0 };
  const scene = { id: "cozinha-01", manifestVersion: "cozinha-01@r6-stone-color", entities: [{ id: "cabinet" }] };
  const items = { modules: [{ entityId: "cabinet", commercial: { finishEligible: false, handleEligible: false, handleFrontCount: 0 } }] };
  const visible = { cabinet: { visible: true } };
  const state = { globalSelections: {}, localSelections: {} };
  const estimate = (context, itemCatalog = items) => campaign.calculateCampaignEstimate(
    context, scene, state, itemCatalog, visible, browser.CasaModulesPricing
  );
  assert.equal(estimate(select(catalog)).totalCents, 10000);
  assert.equal(estimate(select(catalog, "beta", "r2")).totalCents, 20000);
  catalog.priceBooks[0].moduleRules.cabinet.postCampaign.enabled = false;
  assert.equal(estimate(select(catalog, "alpha", "r1", null, "2027-02-03T12:00:00.000Z")).status, "unavailable");
  const other = { modules: [...items.modules, { entityId: "other" }] };
  const mismatch = campaign.calculateCampaignEstimate(select(catalog), { entities: [{ id: "other" }] },
    state, other, { other: { visible: true } }, browser.CasaModulesPricing);
  assert.equal(mismatch.code, "collection_scene_mismatch");
  assert.equal(campaign.calculateCampaignEstimate(select(catalog), { ...scene, manifestVersion: "old" },
    state, items, visible, browser.CasaModulesPricing).code, "collection_scene_mismatch");
});

test("module price keys cannot reuse the lighting charge", () => {
  const catalog = fixture();
  catalog.collections[0].modules[0].priceKey = "lighting-08";
  assert.ok(campaign.validateCatalog(catalog).includes("invalid:collection"));
  for (const reserved of ["constructor", "toString"]) {
    const invalid = fixture();
    invalid.collections[0].modules[0].id = reserved;
    assert.ok(campaign.validateCatalog(invalid).includes("invalid:collection"));
  }
});

test("publication uses conditional writes, immutable revisions and readback", async () => {
  const publication = require("../app/core/campaign-publication.js");
  let value = null, etag = null, counter = 0, writes = 0;
  const store = {
    async getWithMetadata(key) {
      assert.equal(key, "published");
      return value === null ? null : { data: JSON.stringify(value), etag };
    },
    async setJSON(key, candidate, condition) {
      assert.equal(key, "published");
      writes++;
      const matches = condition.onlyIfNew === true ? value === null
        : typeof condition.onlyIfMatch === "string" && condition.onlyIfMatch === etag;
      if (!matches) return { modified: false };
      value = structuredClone(candidate);
      etag = "etag-" + (++counter);
      return { modified: true, etag };
    }
  };
  const catalog = fixture();
  const first = await publication.publishCampaignCatalog({ actorId: "test-admin", store, expectedRevision: 0, catalog });
  assert.equal(first.code, "published_verified");
  assert.equal(first.value.revision, 1);
  assert.equal((await publication.publishCampaignCatalog({ actorId: "test-admin", store, expectedRevision: 0, catalog })).code, "revision_conflict");
  const changed = structuredClone(catalog);
  changed.campaigns[0].changes.push({ kind: "extended", recordedAt: "2027-01-12T12:00:00.000Z",
    reason: "Extension", period: { start: "2027-01-01", end: "2027-02-10" } });
  changed.campaigns[0].revision++;
  const second = await publication.publishCampaignCatalog({ actorId: "test-admin", store, expectedRevision: 1, catalog: changed });
  assert.equal(second.value.revision, 2);
  assert.deepEqual(second.value.history[0].catalog, catalog);
  const tampered = structuredClone(changed);
  tampered.priceBooks[0].pricing.roles.itemBase["cabinet-v1"].cents++;
  assert.equal((await publication.publishCampaignCatalog({ actorId: "test-admin", store, expectedRevision: 2, catalog: tampered })).code, "history_conflict");
  const erased = structuredClone(changed);
  erased.campaigns[0].changes = [];
  erased.campaigns[0].revision++;
  assert.equal((await publication.publishCampaignCatalog({ actorId: "test-admin", store, expectedRevision: 2, catalog: erased })).code, "history_conflict");
  assert.equal(writes, 2);
  const concurrent = structuredClone(changed);
  concurrent.campaigns[1].name = "Beta updated";
  concurrent.campaigns[1].revision++;
  const results = await Promise.all([1, 2].map(() => publication.publishCampaignCatalog({ actorId: "test-admin", store, expectedRevision: 2, catalog: concurrent })));
  assert.equal(results.filter(result => result.ok).length, 1);
  assert.equal(results.filter(result => result.code === "source_etag_conflict").length, 1);
  assert.equal((await publication.readCampaignPublication(store)).value.revision, 3);
});

test("publication does not retry uncertain writes or accept invalid readback", async () => {
  const publication = require("../app/core/campaign-publication.js");
  let writes = 0;
  const store = {
    async getWithMetadata() { return null; },
    async setJSON() { writes++; throw new Error("connection lost after write"); }
  };
  assert.equal((await publication.publishCampaignCatalog({ actorId: "test-admin", store, expectedRevision: 0, catalog: fixture() })).code,
    "publication_outcome_unknown");
  assert.equal(writes, 1);
  const lost = { ...store, async setJSON() { return { modified: true, etag: "new" }; } };
  assert.equal((await publication.publishCampaignCatalog({ actorId: "test-admin", store: lost, expectedRevision: 0, catalog: fixture() })).code,
    "readback_invalid");
  assert.equal(publication.validEnvelope({ schemaVersion: publication.SCHEMA, revision: 2, history: [], catalog: fixture() }), false);
});

test("publication rejects missing bound module prices or rules without changing historical reads", async () => {
  const publication = require("../app/core/campaign-publication.js");
  for (const remove of [
    catalog => { delete catalog.priceBooks[0].moduleRules.cabinet; },
    catalog => { delete catalog.priceBooks[0].pricing.roles.itemBase["cabinet-v1"]; }
  ]) {
    const catalog = fixture(); remove(catalog);
    assert.deepEqual(campaign.validateCatalog(catalog), [], "legacy catalog remains readable");
    assert.equal(publication.validEnvelope({ schemaVersion: publication.SCHEMA, revision: 1, history: [], catalog }), true);
    let reads = 0, writes = 0;
    const store = { async getWithMetadata() { reads++; return null; }, async setJSON() { writes++; } };
    const result = await publication.publishCampaignCatalog({ actorId: "test-admin", store, expectedRevision: 0, catalog });
    assert.equal(result.code, "campaign_price_coverage_missing");
    assert.equal(result.status, 422);
    assert.equal(reads + writes, 0, "incomplete publication does not touch storage");
  }
  const catalog = fixture();
  catalog.priceBooks[0].pricing.roles.itemBase["cabinet-v1"].cents = 0;
  const store = { async getWithMetadata() { return null; }, async setJSON() { throw Error("write reached"); } };
  assert.equal((await publication.publishCampaignCatalog({ actorId: "test-admin", store, expectedRevision: 0, catalog })).code,
    "publication_outcome_unknown", "an explicit zero amount has coverage");
});

test("public campaign projection requires explicit disclosure and never exposes financial data", () => {
  const projection = require("../app/core/campaign-public.js");
  const catalog = fixture();
  assert.deepEqual(projection.projectPublicCampaigns(catalog).campaigns, []);
  assert.equal(projection.publicCampaignContext(catalog, { campaignId: "alpha", roomId: "r1" }, at).code, "context_not_disclosed");
  catalog.disclosures = [{ campaignId: "alpha", collectionId: "kitchen", collectionRevision: 1, enabled: true, approved: true }];
  catalog.bindings.push({ ...catalog.bindings[0], unitId: "u1" });
  const listing = projection.projectPublicCampaigns(catalog, "01001");
  assert.equal(listing.campaigns.length, 1);
  assert.equal(listing.campaigns[0].id, "alpha");
  const context = projection.publicCampaignContext(catalog, { campaignId: "alpha", roomId: "r1", unitId: "u1" }, at);
  assert.equal(context.ok, true);
  assert.equal(context.unitId, "u1");
  for (const value of [listing, context]) {
    const json = JSON.stringify(value);
    for (const privateKey of ["pricing", "cents", "cost", "margin", "priceBookRevision", "postCampaign"]) {
      assert.equal(json.includes(privateKey), false);
    }
  }
  catalog.disclosures[0].approved = false;
  assert.deepEqual(projection.projectPublicCampaigns(catalog).campaigns, []);
  catalog.disclosures.push({ ...catalog.disclosures[0] });
  assert.ok(campaign.validateCatalog(catalog).includes("invalid:disclosure"));
});

test("unit override must be disclosed independently of its room", () => {
  const projection = require("../app/core/campaign-public.js");
  const catalog = fixture();
  catalog.collections.push({ ...structuredClone(catalog.collections[0]), id: "other" });
  catalog.priceBooks.push({ ...structuredClone(catalog.priceBooks[0]), collectionId: "other" });
  catalog.bindings.push({ campaignId: "alpha", roomId: "r1", unitId: "u1",
    collectionId: "other", collectionRevision: 1, priceBookRevision: 1 });
  catalog.disclosures = [{ campaignId: "alpha", collectionId: "kitchen", collectionRevision: 1, enabled: true, approved: true }];
  assert.equal(projection.publicCampaignContext(catalog, { campaignId: "alpha", roomId: "r1", unitId: "u1" }, at).code,
    "context_not_disclosed");
});

test("price disclosure is opt-in per campaign and collection, with no rule leakage", () => {
  const projection = require("../app/core/campaign-public.js"), catalog = fixture();
  catalog.disclosures = [{ campaignId: "alpha", collectionId: "kitchen", collectionRevision: 1,
    enabled: true, approved: true, showPrices: true },
  { campaignId: "beta", collectionId: "kitchen", collectionRevision: 1, enabled: true, approved: true }];
  const alpha = projection.publicCampaignContext(catalog, { campaignId: "alpha", roomId: "r1" }, at);
  const beta = projection.publicCampaignContext(catalog, { campaignId: "beta", roomId: "r2" }, at);
  assert.deepEqual(alpha.modules, [{ id: "cabinet", status: "available", priceCents: 10000, priceKind: "base" }]);
  assert.deepEqual(beta.modules, [{ id: "cabinet", status: "available" }]);
  assert.equal(JSON.stringify(alpha).includes("pricing"), false);
  catalog.disclosures[0].approved = false;
  assert.equal(projection.publicCampaignContext(catalog, { campaignId: "alpha", roomId: "r1" }, at).ok, false);
});

test("public address search returns only explicitly bound developments and their addresses", () => {
  const projection = require("../app/core/campaign-public.js"), catalog = fixture();
  catalog.campaigns[0].addresses.push({ id: "second", street: "Rua B", number: "2", city: "Campinas", region: "SP", postalCode: "13000000" });
  catalog.developments.push({ id: "d3", campaignId: "alpha", addressId: "second", name: "Segundo" });
  catalog.towers.push({ id: "t3", developmentId: "d3" });
  catalog.floorPlans.push({ id: "f3", towerId: "t3" });
  catalog.rooms.push({ id: "r3", floorPlanId: "f3" });
  catalog.bindings.push({ campaignId: "alpha", roomId: "r3", unitId: null,
    collectionId: "kitchen", collectionRevision: 1, priceBookRevision: 1 });
  catalog.disclosures = [{ campaignId: "alpha", collectionId: "kitchen", collectionRevision: 1, enabled: true, approved: true }];
  const all = projection.projectPublicCampaigns(catalog, "alpha").campaigns[0];
  assert.equal(all.addresses.length, 2);
  assert.equal(all.contexts.length, 2);
  const found = projection.projectPublicCampaigns(catalog, "13000").campaigns[0];
  assert.deepEqual(found.addresses.map(a => a.id), ["second"]);
  assert.deepEqual(projection.projectPublicCampaigns(catalog, "13000-000").campaigns[0].addresses.map(a => a.id), ["second"]);
  assert.deepEqual(found.contexts.map(c => [c.roomId, c.developmentId, c.addressId]), [["r3", "d3", "second"]]);
  assert.equal(projection.publicCampaignContext(catalog, { campaignId: "alpha", roomId: "r1", unitId: "u1" }, at).code,
    "binding_unavailable");
});

test("legacy address links remain readable in history but require explicit repair before publication or resolution", async () => {
  const publication = require("../app/core/campaign-publication.js");
  const corrected = fixture(), legacy = structuredClone(corrected);
  legacy.developments.forEach(row => { delete row.addressId; });
  assert.ok(campaign.validateCatalog(legacy).includes("invalid:development"));
  assert.deepEqual(campaign.validateCatalog(legacy, { allowLegacyDevelopmentAddress: true }), []);
  assert.equal(select(legacy).code, "invalid_catalog");
  const invalid = structuredClone(legacy);
  invalid.developments[0].addressId = "wrong";
  assert.ok(campaign.validateCatalog(invalid, { allowLegacyDevelopmentAddress: true }).includes("invalid:development"));
  let value = { schemaVersion: publication.SCHEMA, revision: 2, catalog: structuredClone(legacy),
    history: [{ revision: 1, catalog: structuredClone(legacy) }] };
  let etag = "old";
  const store = {
    async getWithMetadata() { return { data: JSON.stringify(value), etag }; },
    async setJSON(key, next, condition) {
      assert.equal(key, "published");
      if (condition.onlyIfMatch !== etag) return { modified: false };
      value = structuredClone(next); etag = "new"; return { modified: true, etag };
    }
  };
  assert.equal((await publication.readCampaignPublication(store)).kind, "valid");
  assert.equal((await publication.publishCampaignCatalog({ actorId: "test-admin", store, expectedRevision: 2, catalog: legacy })).code,
    "invalid_campaign_catalog");
  const repaired = await publication.publishCampaignCatalog({ actorId: "test-admin", store, expectedRevision: 2, catalog: corrected });
  assert.equal(repaired.code, "published_verified");
  assert.deepEqual(repaired.value.history[0].catalog, legacy);
  assert.deepEqual(repaired.value.history[1].catalog, legacy);
  assert.deepEqual(repaired.value.catalog, corrected);
});

test("public search matches development and address names without accents and stays disclosure scoped", () => {
  const projection = require("../app/core/campaign-public.js");
  const catalog = fixture();
  catalog.developments[0].name = "Residencial São João";
  catalog.developments[1].name = "Condomínio Privado";
  catalog.campaigns[0].addresses[0].city = "São Paulo";
  catalog.disclosures = [{ campaignId: "alpha", collectionId: "kitchen", collectionRevision: 1, enabled: true, approved: true }];
  const find = q => projection.projectPublicCampaigns(catalog, q).campaigns;
  assert.deepEqual(find("sao joao").map(c => c.id), ["alpha"]);
  assert.deepEqual(find("  SAO   PAULO ").map(c => c.id), ["alpha"]);
  assert.deepEqual(find("condominio privado"), []);
  assert.deepEqual(find("01001").map(c => c.id), ["alpha"]);
});

test("public disclosure expires at the effective local campaign end, including extensions", () => {
  const catalog = fixture();
  catalog.disclosures = [{ campaignId: "alpha", collectionId: "kitchen", collectionRevision: 1,
    enabled: true, approved: true, showPrices: true }];
  const before = "2027-02-01T02:59:59.999Z";
  const after = "2027-02-01T03:00:00.000Z";
  const selection = { campaignId: "alpha", roomId: "r1" };
  assert.equal(publicCampaign.projectPublicCampaigns(catalog, "", before).campaigns.length, 1);
  assert.deepEqual(publicCampaign.projectPublicCampaigns(catalog, "", after).campaigns, []);
  assert.equal(publicCampaign.publicCampaignContext(catalog, selection, after).code, "context_not_disclosed");
  catalog.campaigns[0].changes = [{ kind: "extended", recordedAt: "2027-01-10T12:00:00.000Z", reason: "Extension", period: { start: "2027-01-01", end: "2027-02-05" } }];
  assert.equal(publicCampaign.projectPublicCampaigns(catalog, "", after).campaigns.length, 1);
  assert.deepEqual(publicCampaign.projectPublicCampaigns(catalog, "", "2027-02-06T03:00:00.000Z").campaigns, []);
});

test("first publication cannot invent a campaign revision history",async()=>{
  const publication=require("../app/core/campaign-publication.js");
  const catalog=fixture();catalog.campaigns[0].revision=2;
  let writes=0;
  const store={async getWithMetadata(){return null;},async setJSON(){writes++;return {modified:true,etag:"x"};}};
  const result=await publication.publishCampaignCatalog({ actorId: "test-admin",store,expectedRevision:0,catalog});
  assert.equal(result.code,"history_conflict");assert.equal(writes,0);
});

test("authorized publication requires explicit disclosure review and re-review of changed scope", async () => {
  const { campaignCatalogHandler } = await import("../netlify/access/campaign-catalog-handler.mjs");
  let value = null, etag = "0", writes = 0;
  const store = {
    async getWithMetadata() { return value && { data: JSON.stringify(value), etag }; },
    async setJSON(key, next, condition) {
      assert.equal(key, "published");
      if (condition.onlyIfNew ? value !== null : condition.onlyIfMatch !== etag) return { modified: false };
      value = structuredClone(next); etag = String(++writes);
      return { modified: true, etag };
    }
  };
  const handler = campaignCatalogHandler({ getUser: async () => ({ id: "admin", app_metadata: { roles: ["admin"] } }),
    campaignStore: () => store });
  const put = (catalog, expectedRevision, disclosureApproved) => handler(new Request("https://example.test/api/campaign-catalog", {
    method: "PUT", headers: { origin: "https://example.test", "content-type": "application/json" },
    body: JSON.stringify({ catalog, expectedRevision, disclosureApproved })
  }));
  const catalog = fixture();
  catalog.disclosures = [{ campaignId: "alpha", collectionId: "kitchen", collectionRevision: 1,
    enabled: true, approved: true, showPrices: false }];
  for (const flag of [undefined, false, "true"]) {
    const response = await put(catalog, 0, flag);
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, "disclosure_review_required");
  }
  assert.equal(writes, 0);
  assert.equal((await put(catalog, 0, true)).status, 200);
  const changed = structuredClone(catalog);
  changed.campaigns[0].addresses = [{ ...changed.campaigns[0].addresses[0], number: "2" }];
  changed.campaigns[0].revision++;
  assert.equal((await put(changed, 1)).status, 409);
  assert.equal(writes, 1);
  assert.equal((await put(changed, 1, true)).status, 200);
  const withdrawn = structuredClone(changed);
  withdrawn.disclosures[0].enabled = false;
  assert.equal((await put(withdrawn, 2)).status, 200);
  assert.equal(value.history.length, 2);
});

test("public disclosure remains scoped for a separately named collection using a reviewed scene", () => {
  const catalog = fixture();
  const collection = structuredClone(catalog.collections[0]);
  collection.id = "other-furniture";
  catalog.collections.push(collection);
  const book = structuredClone(catalog.priceBooks[0]);
  book.collectionId = collection.id;
  catalog.priceBooks.push(book);
  catalog.bindings[0].collectionId = collection.id;
  catalog.disclosures = [{ campaignId: "alpha", collectionId: collection.id, collectionRevision: 1,
    enabled: true, approved: false, showPrices: true }];
  const selection = { campaignId: "alpha", roomId: "r1" };
  assert.equal(publicCampaign.publicCampaignContext(catalog, selection, at).code, "context_not_disclosed");
  catalog.disclosures[0].approved = true;
  const result = publicCampaign.publicCampaignContext(catalog, selection, at);
  assert.equal(result.ok, true);
  assert.equal(result.collectionId, collection.id);
  assert.equal(result.modules[0].priceCents, 10000);
  collection.sceneVersion = 2;
  assert.equal(publicCampaign.publicCampaignContext(catalog, selection, at).code, "context_not_disclosed");
});


test("public disclosure fails closed when the physical scene revision no longer matches its binding", () => {
  const { readFileSync } = require("node:fs");
  const { runInNewContext } = require("node:vm");
  const physical = require("../app/data/scene-data.js");
  const source = readFileSync(require.resolve("../app/core/campaign-public.js"), "utf8");
  const catalog = fixture();
  catalog.disclosures = [{ campaignId: "alpha", collectionId: "kitchen", collectionRevision: 1,
    enabled: true, approved: true, showPrices: true }];
  for (const changed of [{ ...physical, manifestVersion: "unreviewed-revision" }, { ...physical, id: "other-scene" }]) {
    const module = { exports: {} };
    runInNewContext(source, { module, require: path => path === "../data/scene-data.js" ? changed : require("../app/core/" + path.slice(2)) });
    const api = module.exports;
    assert.equal(api.projectPublicCampaigns(catalog, "", at).campaigns.length, 0);
    assert.equal(api.publicCampaignContext(catalog, { campaignId: "alpha", roomId: "r1" }, at).code, "context_not_disclosed");
  }
});

test("the actual local laundry study cannot be disclosed as a commercial scene", () => {
  require("../app/data/laundry-study.js");
  const study = globalThis.CASA_LAUNDRY_STUDY;
  const catalog = fixture();
  catalog.disclosures = [{ campaignId: "alpha", collectionId: "kitchen", collectionRevision: 1,
    enabled: true, approved: true, showPrices: true }];
  catalog.collections[0].sceneId = study.scene.id;
  catalog.collections[0].sceneVersion = 1;
  assert.equal(publicCampaign.projectPublicCampaigns(catalog, "", at).campaigns.length, 0);
  assert.equal(publicCampaign.publicCampaignContext(catalog, { campaignId: "alpha", roomId: "r1" }, at).code, "context_not_disclosed");
  assert.equal(study.capabilities.public, false);
});
