import test from "node:test";
import assert from "node:assert/strict";
import { createCommercialService } from "../netlify/access/commercial-service.mjs";
import assignments from "../app/core/commercial-assignments.js";

const at = "2027-01-01T12:00:00.000Z";
const seller = { id: "seller-1", roles: ["seller"] };
const other = { id: "seller-2", roles: ["seller"] };
const admin = { id: "admin-1", roles: ["admin"] };
const caps = ["commercial.negotiation.read", "commercial.negotiation.write", "commercial.sale.confirm"];

function memoryStore() {
  const values = new Map();
  let version = 0;
  return {
    async list({ prefix }) { return { blobs: [...values.keys()].filter(key => key.startsWith(prefix)).map(key => ({ key })) }; },
    async getWithMetadata(key) {
      const entry = values.get(key);
      return entry ? { data: JSON.stringify(entry.value), etag: entry.etag } : null;
    },
    async setJSON(key, value, condition) {
      const entry = values.get(key);
      if (condition.onlyIfNew ? Boolean(entry) : !entry || condition.onlyIfMatch !== entry.etag) return { modified: false };
      const etag = String(++version);
      values.set(key, { value: structuredClone(value), etag });
      return { modified: true, etag };
    }
  };
}

test("listing filters authorized records and never exposes private financial fields", async () => {
  const f = fixture(); await f.setup();
  const created = await f.create(); assert.equal(created.ok, true);
  const listed = await f.execute("list", seller, { campaignId: "campaign", clientId: "client" });
  assert.equal(listed.data.negotiations.length, 1);
  assert.equal(listed.data.negotiations[0].id, created.data.id);
  assert.equal(JSON.stringify(listed).includes("cost"), false);
  assert.equal((await f.execute("list", other, {})).status, 403);
  assert.equal((await f.execute("list", seller, { state: "unknown" })).status, 422);
  assert.equal((await f.execute("list", seller, { campaignId: "other" })).data.negotiations.length, 0);
  assert.equal((await f.execute("list", admin, {})).data.negotiations.length, 1);
});
function fixture(options = {}) {
  const negotiationStore = memoryStore(), assignmentStore = memoryStore(), calls = [];
  let sequence = 0;
  const assignment = { identityId: seller.id, campaignId: "campaign", active: true, expiresAt: null, capabilities: caps };
  const policy = { id: "policy", revision: 1, status: "approved",
    discount: { basis: "configuration-total", maxBps: 1000 },
    cost: { basis: "configuration", cents: 34567 }, commission: { basis: "net-sale", bps: 500 },
    bonus: { basis: "fixed", cents: 123 }, privateMargin: "SECRET_MARGIN" };
  const template = { id: "template", revision: 1, status: "approved",
    sections: [{ id: "terms", title: "Termos", clauses: [{ id: "price", text: "{{clientName}} {{totalBRL}}" }] }] };
  const service = createCommercialService({
    negotiationStore, assignmentStore, clock: () => at, makeId: kind => kind + "-" + (++sequence),
    async resolveSeller({ sellerId }) { calls.push("seller"); return { id: sellerId }; },
    async resolveClient({ clientId }) { calls.push("client"); return clientId === "client" ? { id: clientId, name: "Ana" } : null; },
    async resolvePolicy() { calls.push("policy"); return policy; },
    async resolveTemplate({ templateId }) { calls.push("template"); return templateId === template.id ? template : null; },
    async resolveConfiguration({ selection }) {
      calls.push("configuration");
      options.onSelection?.(selection);
      await options.onResolve?.({ assignmentStore, assignment });
      if (selection?.campaignId !== "campaign") return null;
      const resolved = {
        context: { ok: true, campaignId: "campaign", campaignRevision: 1, collectionId: "kitchen", collectionRevision: 1,
          sceneId: "scene", sceneVersion: 1, priceBookRevision: 1, roomId: "room", unitId: null,
          date: "2027-01-01", campaignStatus: "active", modules: [{ id: "module", revision: 1, status: "available", priceKind: "base" }] },
        state: { schemaVersion: "ViewerState2D 2.2", visibilityByEntity: { module: true },
          globalSelections: { finishId: "base", handleId: "none", stonePackageId: "stone", serviceIds: [] },
          localSelections: { finishByEntityId: {} } },
        estimate: { status: "estimate", totalCents: 100000,
          moduleEstimates: [{ item: { entityId: "module" }, estimate: { status: "ready", baseCents: 100000,
            finishCents: 0, handleCents: 0, localCents: 0, totalCents: 100000 } }],
          global: { totalCents: 0, items: [] } }
      };
      return options.transformResolution ? options.transformResolution(resolved) : resolved;
    }
  });
  const setup = () => assignments.saveAssignments({ store: assignmentStore, expectedRevision: 0,
    assignments: [assignment], actorId: admin.id, at });
  const execute = (action, user, input) => service.execute({ action, user, input });
  const create = (user = seller, extra = {}) => execute("create", user, {
    selection: { campaignId: "campaign" }, clientId: "client", ...extra
  });
  return { setup, execute, create, calls, assignmentStore, assignment, negotiationStore };
}

test("anonymous, staff and unassigned seller fail before resolving data", async () => {
  const f = fixture(); await f.setup();
  assert.equal((await f.create(null)).status, 401);
  assert.equal((await f.create({ id: "staff", roles: ["staff"] })).status, 403);
  assert.equal((await f.create(other, { ownerSellerId: seller.id, sellerAssignments: [f.assignment] })).status, 403);
  assert.deepEqual(f.calls, []);
});

test("seller creation derives ownership; persisted scope governs read and mutation", async () => {
  const f = fixture(); await f.setup();
  const created = await f.create(seller, { ownerSellerId: other.id, totalCents: 1, policy: { cost: 1 } });
  assert.equal(created.data.ownerSellerId, seller.id);
  assert.equal(created.data.configuration.totalCents, 100000);
  const negotiationId = created.data.id;
  for (const action of ["read", "revise", "issue", "reopen", "confirm"]) {
    const result = await f.execute(action, other, { negotiationId, ownerSellerId: other.id,
      campaignId: "campaign", sellerAssignments: [{ ...f.assignment, identityId: other.id }] });
    assert.equal(result.status, 404, action);
  }
  assert.equal((await f.execute("read", seller, { negotiationId })).status, 200);
  const revoked = await assignments.saveAssignments({ store: f.assignmentStore, expectedRevision: 1,
    assignments: [{ ...f.assignment, active: false }], actorId: admin.id, at });
  assert.equal(revoked.ok, true);
  assert.equal((await f.execute("read", seller, { negotiationId })).status, 404);
});

test("trusted policy and template resolve on server; seller projection excludes private financial data", async () => {
  const f = fixture(); await f.setup();
  const created = await f.create();
  const negotiationId = created.data.id;
  const issued = await f.execute("issue", seller, { negotiationId, expectedRevision: 1, templateId: "template",
    discountBps: 500, policy: { cost: { cents: 1 }, privateMargin: "ATTACK" }, template: { id: "fake" } });
  assert.equal(issued.status, 200);
  const financial = issued.data.contracts[0].financial;
  assert.equal(financial.netCents, 95000);
  assert.deepEqual(Object.keys(financial).sort(), ["discountBps", "discountCents", "grossCents", "netCents"]);
  const serialized = JSON.stringify(issued);
  for (const secret of ["costCents", "commissionCents", "bonusCents", "privateMargin", "SECRET_MARGIN", "ATTACK"]) {
    assert.ok(!serialized.includes(secret), secret);
  }
  const adminRead = await f.execute("read", admin, { negotiationId });
  assert.equal(adminRead.data.contracts[0].financial.costCents, 34567);
  assert.equal(adminRead.data.contracts[0].financial.commissionCents, 4750);
  assert.ok(!JSON.stringify(adminRead).includes("SECRET_MARGIN"));
  assert.equal((await f.execute("issue", seller, { negotiationId, expectedRevision: 1,
    templateId: "template", discountBps: 1001 })).status, 409);
});

test("create, revise, issue, reopen and confirm use versioned CAS and idempotent sale", async () => {
  const f = fixture(); await f.setup();
  const created = await f.create();
  const negotiationId = created.data.id;
  const revised = await f.execute("revise", seller, { negotiationId, expectedRevision: 1,
    selection: { campaignId: "campaign" }, clientId: "client" });
  assert.equal(revised.data.revision, 2);
  const issue = await f.execute("issue", seller, { negotiationId, expectedRevision: 2, templateId: "template", discountBps: 0 });
  assert.equal(issue.data.revision, 3);
  const oldContractId = issue.data.currentContractId;
  const reopened = await f.execute("reopen", seller, { negotiationId, expectedRevision: 3 });
  assert.equal(reopened.data.state, "draft");
  assert.equal((await f.execute("confirm", seller, { negotiationId, expectedRevision: 4, contractId: oldContractId,
    idempotencyKey: "request" })).status, 409);
  const reissued = await f.execute("issue", seller, { negotiationId, expectedRevision: 4, templateId: "template", discountBps: 0 });
  const request = { negotiationId, expectedRevision: 5, contractId: reissued.data.currentContractId, idempotencyKey: "request" };
  const results = await Promise.all([f.execute("confirm", seller, request), f.execute("confirm", seller, request)]);
  assert.ok(results.every(result => result.status === 200));
  assert.equal(results[0].data.sale.id, results[1].data.sale.id);
  assert.equal(results[0].data.contracts.length, 2);
  assert.equal((await f.execute("confirm", seller, { ...request, idempotencyKey: "different" })).status, 409);
});

test("issue re-resolves persisted selectors and rejects changed prices without writing", async () => {
  const options = {};
  const f = fixture(options); await f.setup();
  const created = await f.create();
  const negotiationId = created.data.id;
  let observed;
  options.onSelection = selection => { observed = selection; };
  options.transformResolution = resolved => {
    resolved.context.priceBookRevision = 2;
    resolved.estimate.totalCents = 120000;
    Object.assign(resolved.estimate.moduleEstimates[0].estimate, { baseCents: 120000, totalCents: 120000 });
    return resolved;
  };
  const result = await f.execute("issue", seller, { negotiationId, expectedRevision: 1,
    templateId: "template", discountBps: 0, selection: { campaignId: "attacker", roomId: "other" } });
  assert.equal(result.status, 409);
  assert.equal(result.code, "configuration_stale");
  assert.deepEqual(observed, { campaignId: "campaign", roomId: "room", unitId: null, collectionId: "kitchen",
    collectionRevision: 1, state: created.data.configuration.state });
  const read = await f.execute("read", seller, { negotiationId });
  assert.equal(read.data.revision, 1);
  assert.equal(read.data.contracts.length, 0);
});

test("creation rejects a selected service without a priced row", async () => {
  const f = fixture({ transformResolution(resolved) {
    resolved.state.globalSelections.serviceIds = ["installation"];
    return resolved;
  } });
  await f.setup();
  const result = await f.create();
  assert.equal(result.status, 422);
  assert.equal(result.code, "estimate_mismatch");
  const listed = await f.execute("list", seller, {});
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.data.negotiations, []);
});

test("issue rejects unavailable or invalid current configuration; unchanged next-day quote remains issuable", async () => {
  const options = {};
  const f = fixture(options); await f.setup();
  const created = await f.create();
  const request = { negotiationId: created.data.id, expectedRevision: 1, templateId: "template", discountBps: 0 };
  options.transformResolution = () => null;
  assert.equal((await f.execute("issue", seller, request)).code, "configuration_stale");
  options.transformResolution = resolved => ({ ...resolved, estimate: { status: "unavailable" } });
  assert.equal((await f.execute("issue", seller, request)).code, "configuration_stale");
  options.transformResolution = resolved => { resolved.context.date = "2027-01-02"; return resolved; };
  const issued = await f.execute("issue", seller, request);
  assert.equal(issued.status, 200);
  options.transformResolution = () => null;
  const confirmed = await f.execute("confirm", seller, { negotiationId: created.data.id, expectedRevision: 2,
    contractId: issued.data.currentContractId, idempotencyKey: "confirm-1" });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.contracts[0].id, issued.data.currentContractId);
});

test("admin explicitly specifies seller; seller cannot switch campaigns or supply trusted data", async () => {
  const f = fixture(); await f.setup();
  assert.equal((await f.create(admin)).status, 403);
  const created = await f.create(admin, { ownerSellerId: seller.id });
  assert.equal(created.data.ownerSellerId, seller.id);
  const changed = await f.execute("revise", seller, { negotiationId: created.data.id, expectedRevision: 1,
    selection: { campaignId: "other" }, clientId: "client" });
  assert.equal(changed.code, "configuration_unavailable");
});

test("assignment store outage fails closed", async () => {
  const f = fixture();
  f.assignmentStore.getWithMetadata = async () => { throw new Error("offline"); };
  assert.equal((await f.create()).code, "assignments_unavailable");
  assert.deepEqual(f.calls, []);
});

test("revocation during resolution prevents the write and expired grants cannot create", async () => {
  const f = fixture({ async onResolve({ assignmentStore, assignment }) {
    await assignments.saveAssignments({ store: assignmentStore, expectedRevision: 1,
      assignments: [{ ...assignment, active: false }], actorId: admin.id, at });
  } });
  await f.setup();
  assert.equal((await f.create()).status, 404);
  const g = fixture();
  await assignments.saveAssignments({ store: g.assignmentStore, expectedRevision: 0,
    assignments: [{ ...g.assignment, expiresAt: at }], actorId: admin.id, at });
  assert.equal((await g.create()).status, 403);
});

test("write-only assignments receive a receipt without negotiation or financial details", async () => {
  const f = fixture();
  await assignments.saveAssignments({ store: f.assignmentStore, expectedRevision: 0,
    assignments: [{ ...f.assignment, capabilities: ["commercial.negotiation.write"] }], actorId: admin.id, at });
  const created = await f.create();
  assert.equal(created.status, 200);
  assert.deepEqual(Object.keys(created.data).sort(), ["currentContractId", "id", "revision", "saleId", "state"]);
  assert.equal((await f.execute("read", seller, { negotiationId: created.data.id })).status, 404);
});

test("creation key deduplicates concurrent requests and rejects changed payloads", async () => {
  const f = fixture(); await f.setup();
  const input = { creationKey: "request-1" };
  const results = await Promise.all([f.create(seller, input), f.create(seller, input)]);
  assert.ok(results.every(r => r.ok));
  assert.equal(results[0].data.id, results[1].data.id);
  const listing = await f.execute("list", seller, {});
  assert.equal(listing.data.negotiations.length, 1);
  assert.equal((await f.create(seller, { creationKey: "bad key" })).status, 422);
  const changed = await f.create(admin, { creationKey: "request-1", ownerSellerId: seller.id });
  assert.notEqual(changed.data.id, results[0].data.id); // Keys are actor-scoped.
});

test("a creation key cannot be reused for a different owner", async () => {
  const f = fixture(); await f.setup();
  const first = await f.create(admin, { creationKey: "admin-request", ownerSellerId: seller.id });
  assert.equal(first.ok, true);
  const changed = await f.create(admin, { creationKey: "admin-request", ownerSellerId: other.id });
  assert.equal(changed.ok, false);
  assert.equal(changed.code, "revision_conflict");
  assert.equal((await f.execute("list", admin, {})).data.negotiations.length, 1);
});

test("contract and sale reference filters respect authorization",async()=>{
  const f=fixture();await f.setup();
  const created=await f.create(), negotiationId=created.data.id;
  const issued=await f.execute("issue",seller,{negotiationId,expectedRevision:1,templateId:"template",discountBps:0});
  const contractId=issued.data.currentContractId;
  const sold=await f.execute("confirm",seller,{negotiationId,expectedRevision:2,contractId,idempotencyKey:"key-1"});
  const saleId=sold.data.sale.id;
  assert.equal((await f.execute("list",seller,{contractId,saleId})).data.negotiations.length,1);
  assert.equal((await f.execute("list",seller,{saleId:"other"})).data.negotiations.length,0);
  assert.equal((await f.execute("list",other,{saleId})).status,403);
  assert.equal((await f.execute("list",seller,{contractId:"../invalid"})).status,422);
});

test("event actors are available to admins but never seller projections",async()=>{
  const f=fixture();await f.setup();const created=await f.create();
  const sellerView=await f.execute("read",seller,{negotiationId:created.data.id});
  const adminView=await f.execute("read",admin,{negotiationId:created.data.id});
  assert.equal(Object.hasOwn(sellerView.data.events[0],"actorId"),false);
  assert.equal(adminView.data.events[0].actorId,seller.id);
  assert.equal(adminView.data.events[0].revision,1);
  assert.equal(adminView.data.events[0].type,"created");
});

test("authorized pages remain available beyond 500 global negotiations", async () => {
  const f = fixture(); await f.setup();
  const created = await f.create();
  const raw = await f.negotiationStore.getWithMetadata("negotiations/" + created.data.id);
  const base = JSON.parse(raw.data);
  for (let i = 0; i < 510; i++) {
    const id = "a-" + String(i).padStart(3, "0");
    await f.negotiationStore.setJSON("negotiations/" + id, { ...base, id, ownerSellerId: "seller-2" }, { onlyIfNew: true });
  }
  for (let i = 0; i < 54; i++) {
    const id = "z-" + String(i).padStart(3, "0");
    await f.negotiationStore.setJSON("negotiations/" + id, { ...base, id }, { onlyIfNew: true });
  }
  const first = await f.execute("list", seller, { campaignId: "campaign" });
  assert.equal(first.status, 200);
  assert.equal(first.data.negotiations.length, 50);
  assert.equal(first.data.nextAfter, first.data.negotiations.at(-1).id);
  const second = await f.execute("list", seller, { campaignId: "campaign", after: first.data.nextAfter });
  assert.equal(second.data.negotiations.length, 5);
  assert.equal(second.data.nextAfter, null);
  const ids = [...first.data.negotiations, ...second.data.negotiations].map(row => row.id);
  assert.equal(new Set(ids).size, 55);
  assert.ok(ids.every(id => !id.startsWith("a-")));
  assert.equal((await f.execute("list", seller, { after: "../invalid" })).status, 422);
  assert.equal((await f.execute("list", { id: "unknown", roles: ["staff"] }, { after: "z-001" })).status, 403);
  const filtered = await f.execute("list", seller, { campaignId: "other", after: first.data.nextAfter });
  assert.deepEqual(filtered.data, { nextAfter: null, negotiations: [] });
});
