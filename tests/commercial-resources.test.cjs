const test = require("node:test");
const assert = require("node:assert/strict");
const resources = require("../app/core/commercial-resources.js");
const commercial = require("../app/core/commercial-contract.js");

const at = "2027-01-01T12:00:00.000Z";
const approval = { actorId: "admin", at };
function fixture() {
  return {
    clients: [{ id: "client", revision: 1, name: "Ana", active: true, campaignIds: ["alpha"] }],
    sellers: [{ id: "seller", revision: 1, name: "Seller", active: true, campaignIds: ["alpha"] }],
    policies: [{ id: "policy", revision: 1, campaignId: "alpha", collectionId: "kitchen", collectionRevision: 2,
      status: "approved", approval, discount: { basis: "configuration-total", maxBps: 1000 },
      cost: { basis: "module-and-global", moduleCents: { cabinet: 4000 }, globalCents: { service: { installation: 300 } } },
      commission: { basis: "net-sale", bps: 500 }, bonus: { basis: "fixed", cents: 100 } }],
    templates: [{ id: "template", revision: 1, campaignId: "alpha", status: "approved", approval,
      sections: [{ id: "terms", title: "Terms", clauses: [
        { id: "base", text: "{{clientName}} {{totalBRL}}" },
        { id: "install", text: "Installation", when: { kind: "service", id: "move-stone", present: true } }
      ] }] }]
  };
}
function config() {
  return commercial.captureConfiguration({
    ok: true, campaignId: "alpha", campaignRevision: 1, collectionId: "kitchen", collectionRevision: 2,
    sceneId: "scene", sceneVersion: 1, priceBookRevision: 1, roomId: "room", unitId: null,
    date: "2027-01-01", campaignStatus: "active", modules: [{ id: "cabinet", revision: 1, status: "available", priceKind: "base" }]
  }, {
    schemaVersion: "ViewerState2D 2.2", visibilityByEntity: { cabinet: true },
    globalSelections: { finishId: "base", handleId: "none", stonePackageId: "stone", serviceIds: ["installation"] },
    localSelections: { finishByEntityId: {} }
  }, {
    status: "estimate", totalCents: 10500,
    moduleEstimates: [{ item: { entityId: "cabinet" }, estimate: { status: "ready", baseCents: 10000,
      finishCents: 0, handleCents: 0, localCents: 0, totalCents: 10000 } }],
    global: { totalCents: 500, items: [{ id: "installation", scope: "service", cents: 500 }] }
  });
}
function memoryStore() {
  let value = null, etag = null, count = 0;
  return {
    async getWithMetadata(key) { assert.equal(key, "published"); return value ? { data: JSON.stringify(value), etag } : null; },
    async setJSON(key, candidate, condition) {
      assert.equal(key, "published");
      if (condition.onlyIfNew ? value !== null : condition.onlyIfMatch !== etag) return { modified: false };
      value = structuredClone(candidate); etag = String(++count); return { modified: true, etag };
    }
  };
}
// Minimal trusted publication projection for domain tests. Production obtains
// this object only from readCampaignPublication on the server.
const campaignCatalog = {
  bindings: [{ campaignId: "alpha", collectionId: "kitchen", collectionRevision: 2 },
    { campaignId: "beta", collectionId: "other", collectionRevision: 1 }],
  collections: [
    { id: "kitchen", revision: 2, sceneId: "kitchen-scene", sceneVersion: 1, modules: [{ id: "module-01" }] },
    { id: "other", revision: 1, sceneId: "kitchen-scene", sceneVersion: 1, modules: [{ id: "module-02" }] }
  ]
};
async function publishedCampaignStore() {
  const publication = require("../app/core/campaign-publication.js");
  const catalog = {
    schemaVersion: require("../app/core/campaign-contract.js").SCHEMA,
    campaigns: [{ id: "alpha", revision: 1, name: "Alpha", timeZone: "America/Sao_Paulo",
      addresses: [{ id: "address", street: "Rua", number: "1", city: "Cidade", region: "SP", postalCode: "01000-000" }],
      originalPeriod: { start: "2027-01-01", end: "2027-12-31" }, changes: [] }],
    developments: [{ id: "development", campaignId: "alpha", addressId: "address" }],
    towers: [{ id: "tower", developmentId: "development" }], floorPlans: [{ id: "floor", towerId: "tower" }],
    rooms: [{ id: "room", floorPlanId: "floor" }], units: [],
    collections: [{ id: "kitchen", revision: 2, sceneId: "kitchen-scene", sceneVersion: 1,
      modules: [{ id: "module-01", revision: 1, priceKey: "price-1" }] }],
    priceBooks: [{ campaignId: "alpha", collectionId: "kitchen", collectionRevision: 2, revision: 1,
      pricing: { schemaVersion: "CommercialPricingRules 1.0", roles: { itemBase: { "price-1": { type: "amount", cents: 100 } },
        handleChoiceTotal: {}, frontFinishAdjustment: {}, localAdjustment: {}, globalAdjustment: {} }, allocation: { handleFrontTotal: 1 } },
      moduleRules: { "module-01": { moduleRevision: 1 } } }],
    bindings: [{ campaignId: "alpha", roomId: "room", unitId: null, collectionId: "kitchen", collectionRevision: 2, priceBookRevision: 1 }]
  };
  const store = memoryStore();
  assert.equal((await publication.publishCampaignCatalog({ actorId: "test-admin", store, expectedRevision: 0, catalog })).ok, true);
  return store;
}
const save = (store, data, expectedRevision = 0, extra = {}) => resources.saveCommercialResources({
  store, resources: data, expectedRevision, actorId: "admin", at, campaignIds: ["alpha", "beta"], campaignCatalog, ...extra
});

test("scoped resolvers derive exact policy cost from captured facts and no default values", async () => {
  const store = memoryStore(), data = fixture();
  assert.equal((await save(store, data)).ok, true);
  const resolvers = resources.createCommercialResourceResolvers(store, await publishedCampaignStore());
  assert.deepEqual(await resolvers.resolveSeller({ sellerId: "seller", campaignId: "alpha" }), { id: "seller", name: "Seller" });
  assert.equal(await resolvers.resolveSeller({ sellerId: "seller", campaignId: "beta" }), null);
  assert.equal(await resolvers.resolveClient({ clientId: "client", resource: { campaignId: "beta" } }), null);
  assert.deepEqual(await resolvers.resolveClient({ clientId: "client", resource: { campaignId: "alpha" } }), { id: "client", name: "Ana" });
  const args = { resource: { campaignId: "alpha" }, negotiation: { configuration: config() } };
  const policy = await resolvers.resolvePolicy(args);
  assert.deepEqual(policy.cost, { basis: "configuration", cents: 4300 });
  assert.equal(commercial.calculateCommercial(args.negotiation.configuration, policy, 500).costCents, 4300);
  assert.equal(await resolvers.resolvePolicy({ ...args, resource: { campaignId: "beta" } }), null);
  assert.equal(await resolvers.resolveTemplate({ templateId: "template", resource: { campaignId: "beta" } }), null);
  assert.equal((await resolvers.resolveTemplate({ templateId: "template", resource: { campaignId: "alpha" } })).revision, 1);
  data.policies[0].cost.globalCents.service = {};
  assert.equal(resources.resolvePolicy(data, args), null);
  delete data.policies[0].cost.moduleCents.cabinet;
  assert.equal(resources.resolvePolicy(data, args), null);
});

test("strict validation rejects forged approval, unknown fields, invalid refs and ambiguous policies", async () => {
  const store = memoryStore();
  for (const mutate of [
    data => { data.policies[0].cost.moduleCents.cabinet = -1; },
    data => { data.policies[0].secret = "unexpected"; },
    data => { data.templates[0].sections[0].clauses[0].text = "{{cost}}"; },
    data => { data.clients[0].revision = 2; },
    data => { data.sellers[0].campaignIds = ["alpha", "alpha"]; },
    data => { data.policies.push({ ...structuredClone(data.policies[0]), id: "another" }); }
  ]) {
    const data = fixture(); mutate(data);
    assert.equal((await save(store, data)).ok, false);
  }
  const forged = fixture(); forged.policies[0].approval = { actorId: "other", at };
  assert.equal((await save(store, forged)).code, "approval_actor_mismatch");
  const unknown = fixture(); unknown.clients[0].campaignIds = ["unknown"];
  assert.equal((await save(store, unknown)).code, "unknown_campaign");
});

test("immutable version history, retirement and concurrent CAS", async () => {
  const store = memoryStore(), data = fixture();
  const first = await save(store, data);
  assert.equal(first.value.events[0].actorId, "admin");
  const edited = structuredClone(data);
  edited.clients[0].name = "Changed in place";
  assert.equal((await save(store, edited, 1)).code, "history_conflict");
  const next = structuredClone(data);
  next.clients.push({ ...next.clients[0], revision: 2, active: false });
  next.templates.push({ ...structuredClone(next.templates[0]), revision: 2, status: "retired", approval: null });
  const results = await Promise.all([save(store, next, 1), save(store, next, 1)]);
  assert.equal(results.filter(result => result.ok).length, 1);
  assert.equal(results.filter(result => result.code === "source_etag_conflict").length, 1);
  const read = await resources.readCommercialResources(store);
  assert.equal(read.value.events.length, 2);
  assert.equal(read.value.resources.clients.length, 2);
  const resolvers = resources.createCommercialResourceResolvers(store);
  assert.equal(await resolvers.resolveClient({ clientId: "client", resource: { campaignId: "alpha" } }), null);
  assert.equal(await resolvers.resolveTemplate({ templateId: "template", resource: { campaignId: "alpha" } }), null);
  assert.equal((await save(store, next, 1)).code, "revision_conflict");
});

test("no retry after ambiguous storage failure and corrupt records fail closed", async () => {
  let writes = 0;
  const store = { async getWithMetadata() { return null; }, async setJSON() { writes++; throw Error("lost"); } };
  assert.equal((await save(store, fixture())).code, "resources_outcome_unknown");
  assert.equal(writes, 1);
  const corrupt = { async getWithMetadata() { return { data: '{"schemaVersion":"bad"}', etag: "x" }; } };
  assert.equal((await resources.readCommercialResources(corrupt)).kind, "invalid");
  assert.equal(await resources.createCommercialResourceResolvers(corrupt).resolveSeller({ sellerId: "seller", campaignId: "alpha" }), null);
});

test("a single change cannot invent multiple historical revisions", async () => {
  const data = fixture();
  data.clients.push({ ...data.clients[0], revision: 2, name: "Second" });
  assert.equal((await save(memoryStore(), data)).code, "multiple_versions_in_one_change");
});

test("new policies require net commission; legacy gross policies cannot resolve for new sales", async () => {
  const data = fixture();
  data.policies[0].commission.basis = "gross-sale";
  assert.equal((await save(memoryStore(), data)).code, "commission_basis_not_allowed");
  assert.equal(resources.validResources(data), true);
  assert.equal(resources.resolvePolicy(data, { resource: { campaignId: "alpha" },
    negotiation: { configuration: config() } }), null);
});
test("draft policy revisions preserve approved scope until approval or retirement",()=>{
  const data=fixture(), args={resource:{campaignId:"alpha"},negotiation:{configuration:config()}};
  const draft=structuredClone(data.policies[0]);
  draft.revision=2;draft.status="draft";draft.approval=null;draft.commission.bps=700;
  data.policies.push(draft);
  assert.equal(resources.validResources(data),true);
  assert.equal(resources.resolvePolicy(data,args).commission.bps,500);
  const approved=structuredClone(draft);approved.revision=3;approved.status="approved";approved.approval=approval;
  data.policies.push(approved);
  const policy=resources.resolvePolicy(data,args);
  assert.equal(policy.revision,3);
  const result=commercial.calculateCommercial(args.negotiation.configuration,policy,500);
  assert.equal(result.commissionCents,Math.round(result.netCents*0.07));
  const retired=structuredClone(approved);retired.revision=4;retired.status="retired";retired.approval=null;
  data.policies.push(retired);
  assert.equal(resources.resolvePolicy(data,args),null);
  assert.equal(resources.resolvePolicy(data,{...args,resource:{campaignId:"beta"}}),null);
});

test("draft template revisions preserve approved text until approval or retirement", () => {
  const data = fixture(), args = { templateId: "template", resource: { campaignId: "alpha" } };
  const draft = structuredClone(data.templates[0]);
  draft.revision = 2; draft.status = "draft"; draft.approval = null;
  draft.sections[0].clauses[0].text = "Novo texto {{clientName}}";
  data.templates.push(draft);
  assert.equal(resources.validResources(data), true);
  assert.equal(resources.resolveTemplate(data, args).revision, 1);
  const configuration = config();
  const negotiation = commercial.createNegotiation({ id: "neg", sellerId: "seller", client: { id: "client", name: "Ana" },
    configuration, actorId: "seller", at });
  const issued = commercial.issueContract(negotiation, { expectedRevision: 1, actorId: "seller", at,
    contractId: "contract", policy: resources.resolvePolicy(data, { resource: args.resource, negotiation }),
    discountBps: 0, template: resources.resolveTemplate(data, args) });
  assert.equal(issued.contracts[0].document.revision, 1);
  assert.ok(issued.contracts[0].document.sections[0].clauses[0].text.startsWith("Ana "));
  assert.notEqual(resources.resolveTemplate(data, args).sections[0].clauses[0].text, draft.sections[0].clauses[0].text);
  assert.equal(resources.resolveTemplate(data, { ...args, resource: { campaignId: "beta" } }), null);
  const approved = { ...structuredClone(draft), revision: 3, status: "approved", approval };
  data.templates.push(approved);
  assert.equal(resources.resolveTemplate(data, args).revision, 3);
  data.templates.push({ ...structuredClone(approved), revision: 4, status: "retired", approval: null });
  data.templates.push({ ...structuredClone(draft), revision: 5 });
  assert.equal(resources.validResources(data), true);
  assert.equal(resources.resolveTemplate(data, args), null);
});
test("new template approval checks references against the bound server catalog", async () => {
  const make = (kind, id, present = true) => {
    const data = fixture();
    data.templates[0].sections[0].clauses[1].when = { kind, id, present };
    return data;
  };
  for (const [kind, id] of [["module", "module-01"], ["service", "move-stone"],
    ["service", "stone-skirting"], ["service", "lighting-08"]]) {
    assert.equal((await save(memoryStore(), make(kind, id))).ok, true, id);
  }
  for (const [kind, id] of [["module", "module-02"], ["module", "missing"],
    ["service", "module-01"], ["module", "move-stone"], ["service", "missing"]]) {
    for (const present of [true, false]) {
      assert.equal((await save(memoryStore(), make(kind, id, present))).code, "unknown_template_condition", id);
    }
  }
  assert.equal((await save(memoryStore(), make("module", "module-01"), 0, { campaignCatalog: null })).code,
    "unknown_template_condition");
  const unmapped = structuredClone(campaignCatalog);
  unmapped.collections[0].sceneVersion = 999;
  assert.equal((await save(memoryStore(), make("module", "module-01"), 0, { campaignCatalog: unmapped })).code,
    "unknown_template_condition");
  const unbound = structuredClone(campaignCatalog);
  unbound.bindings.shift();
  assert.equal((await save(memoryStore(), make("service", "move-stone"), 0, { campaignCatalog: unbound })).code,
    "unknown_template_condition");
});

test("unresolved draft and historical reads remain available without permitting new approval", async () => {
  const store = memoryStore(), legacy = fixture();
  legacy.templates[0].sections[0].clauses[1].when = { kind: "module", id: "legacy-missing", present: false };
  const envelope = { schemaVersion: resources.SCHEMA, revision: 1, resources: legacy,
    events: [{ revision: 1, actorId: "admin", at, added: [
      ...["clients", "sellers", "policies", "templates"].flatMap(kind =>
        legacy[kind].map(({ id, revision }) => ({ kind, id, revision })))
    ] }] };
  await store.setJSON("published", envelope, { onlyIfNew: true });
  assert.equal((await resources.readCommercialResources(store)).kind, "valid");
  assert.equal(resources.resolveTemplate(legacy, { templateId: "template", resource: { campaignId: "alpha" } }).revision, 1);
  const next = structuredClone(legacy);
  next.templates.push({ ...structuredClone(next.templates[0]), revision: 2, status: "draft", approval: null });
  assert.equal((await save(store, next, 1, { campaignCatalog: null })).ok, true);
  next.templates.push({ ...structuredClone(next.templates[1]), revision: 3, status: "approved", approval });
  assert.equal((await save(store, next, 2)).code, "unknown_template_condition");
  next.templates[2].sections[0].clauses[1].when.id = "module-01";
  assert.equal((await save(store, next, 2)).ok, true);
});

test("issuance resolver rechecks legacy approvals against the current server publication", async () => {
  const store = memoryStore(), legacy = fixture(), campaignStore = await publishedCampaignStore();
  const args = { templateId: "template", resource: { campaignId: "alpha" } };
  legacy.templates[0].sections[0].clauses[1].when = { kind: "module", id: "unknown", present: false };
  const envelope = { schemaVersion: resources.SCHEMA, revision: 1, resources: legacy,
    events: [{ revision: 1, actorId: "admin", at, added: ["clients", "sellers", "policies", "templates"]
      .flatMap(kind => legacy[kind].map(({ id, revision }) => ({ kind, id, revision }))) }] };
  await store.setJSON("published", envelope, { onlyIfNew: true });
  assert.equal((await resources.readCommercialResources(store)).kind, "valid");
  assert.equal(resources.resolveTemplate(legacy, args).revision, 1, "historical data remains readable");
  assert.equal(await resources.createCommercialResourceResolvers(store, campaignStore).resolveTemplate(args), null);
  assert.equal(await resources.createCommercialResourceResolvers(store).resolveTemplate(args), null);

  const validStore = memoryStore(), valid = fixture();
  valid.templates[0].sections[0].clauses[1].when = { kind: "module", id: "module-01", present: false };
  assert.equal((await save(validStore, valid)).ok, true);
  assert.equal((await resources.createCommercialResourceResolvers(validStore, campaignStore).resolveTemplate(args)).revision, 1);
  assert.equal(await resources.createCommercialResourceResolvers(validStore, memoryStore()).resolveTemplate(args), null);
  const broken = { async getWithMetadata() { throw Error("unavailable"); } };
  await assert.rejects(resources.createCommercialResourceResolvers(validStore, broken).resolveTemplate(args));
});

test("issued contract snapshots remain valid after a legacy template becomes unresolvable", async () => {
  const data = fixture(), args = { templateId: "template", resource: { campaignId: "alpha" } };
  data.templates[0].sections[0].clauses[1].when = { kind: "module", id: "legacy-missing", present: false };
  const negotiation = commercial.createNegotiation({ id: "neg", sellerId: "seller", client: { id: "client", name: "Ana" },
    configuration: config(), actorId: "seller", at });
  const issued = commercial.issueContract(negotiation, { expectedRevision: 1, actorId: "seller", at,
    contractId: "contract", policy: resources.resolvePolicy(data, { resource: args.resource, negotiation }),
    discountBps: 0, template: resources.resolveTemplate(data, args) });
  const snapshot = structuredClone(issued.contracts[0]);
  const store = memoryStore();
  await store.setJSON("published", { schemaVersion: resources.SCHEMA, revision: 1, resources: data,
    events: [{ revision: 1, actorId: "admin", at, added: ["clients", "sellers", "policies", "templates"]
      .flatMap(kind => data[kind].map(({ id, revision }) => ({ kind, id, revision }))) }] }, { onlyIfNew: true });
  assert.equal(await resources.createCommercialResourceResolvers(store, await publishedCampaignStore()).resolveTemplate(args), null);
  const persistence = require("../app/core/commercial-store.js");
  const negotiationStore = { async getWithMetadata(key) {
    assert.equal(key, "negotiations/neg");
    return { data: JSON.stringify(issued), etag: "legacy" };
  } };
  const readback = await persistence.readNegotiation(negotiationStore, "neg");
  assert.equal(readback.kind, "valid");
  assert.deepEqual(readback.value.contracts[0], snapshot);
  assert.doesNotThrow(() => commercial.validateNegotiation(issued));
  assert.equal(commercial.verifyDigest(issued.contracts[0]), true);
  assert.deepEqual(issued.contracts[0], snapshot);
});
