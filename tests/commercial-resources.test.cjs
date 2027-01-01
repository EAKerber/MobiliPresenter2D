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
        { id: "install", text: "Installation", when: { kind: "service", id: "installation", present: true } }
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
const save = (store, data, expectedRevision = 0, extra = {}) => resources.saveCommercialResources({
  store, resources: data, expectedRevision, actorId: "admin", at, campaignIds: ["alpha", "beta"], ...extra
});

test("scoped resolvers derive exact policy cost from captured facts and no default values", async () => {
  const store = memoryStore(), data = fixture();
  assert.equal((await save(store, data)).ok, true);
  const resolvers = resources.createCommercialResourceResolvers(store);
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