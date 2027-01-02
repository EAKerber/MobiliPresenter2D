import test from "node:test";
import assert from "node:assert/strict";
import publication from "../app/core/campaign-publication.js";
import { campaignCatalogHandler } from "../netlify/access/campaign-catalog-handler.mjs";

const catalog = () => ({ schemaVersion: "CampaignCatalog 1.0", campaigns: [], developments: [],
  towers: [], floorPlans: [], rooms: [], units: [], collections: [], priceBooks: [], bindings: [], disclosures: [] });
const admin = { id: "verified-admin", roles: ["admin"] };
const at = "2027-01-15T12:00:00.000Z";
function fixture(initial = null) {
  let value = structuredClone(initial), version = 0, opens = 0;
  const store = {
    async getWithMetadata() { return value ? { data: JSON.stringify(value), etag: String(version) } : null; },
    async setJSON(_key, candidate, condition) {
      if (condition.onlyIfNew ? value !== null : condition.onlyIfMatch !== String(version)) return { modified: false };
      value = structuredClone(candidate); return { modified: true, etag: String(++version) };
    }
  };
  const request = (user, method, query = "", body) => campaignCatalogHandler({
    getUser: async () => user, campaignStore: () => { opens++; return store; }, clock: () => at
  })(new Request("https://example.test/api/campaign-catalog" + query, {
    method, headers: { origin: "https://example.test" }, ...(body ? { body: JSON.stringify(body) } : {})
  }));
  return { request, store, value: () => structuredClone(value), opens: () => opens };
}

test("publication records only verified identity and server time in the same CAS", async () => {
  const f = fixture();
  const response = await f.request(admin, "PUT", "", { expectedRevision: 0, catalog: catalog(),
    actorId: "forged", at: "2000-01-01T00:00:00.000Z", auditEvents: [{ actorId: "forged" }] });
  assert.equal(response.status, 200);
  assert.deepEqual(Object.keys(await response.json()).sort(), ["catalog", "revision"]);
  const stored = f.value();
  assert.equal(stored.schemaVersion, publication.AUDITED_SCHEMA);
  assert.deepEqual(stored.auditEvents.map(({ revision, actorId, at }) => ({ revision, actorId, at })),
    [{ revision: 1, actorId: admin.id, at }]);
  assert.equal(stored.auditEvents[0].entityId, "campaign-catalog:published");
  assert.equal(stored.auditEvents[0].type, "campaign.catalog.published");
  assert.equal(publication.validEnvelope(stored), true);
  for (const change of [
    x => { x.auditEvents[0].catalogDigest = "0".repeat(64); },
    x => { x.auditEvents[0].actorId = ""; },
    x => { x.auditEvents[0].entityId = "other"; },
    x => { x.auditEvents[0].at = "yesterday"; },
    x => { x.auditEvents[0].revision = 2; },
    x => { x.auditEvents = []; },
    x => { delete x.auditEvents; }
  ]) {
    const tampered = structuredClone(stored); change(tampered);
    assert.equal(publication.validEnvelope(tampered), false);
  }
  assert.equal((await f.request(admin, "PUT", "", { expectedRevision: 0, catalog: catalog() })).status, 409);
  assert.deepEqual(f.value(), stored, "a stale writer cannot modify the audit");
});

test("legacy revisions remain unattributed and new events preserve the legacy boundary", async () => {
  const legacy = { schemaVersion: publication.SCHEMA, revision: 2,
    history: [{ revision: 1, catalog: catalog() }], catalog: catalog() };
  const f = fixture(legacy);
  const before = await (await f.request(admin, "GET", "?audit=1")).json();
  assert.deepEqual(before, { revision: 2, legacyThroughRevision: 2, events: [], nextBefore: null });
  assert.equal((await f.request(admin, "PUT", "", { expectedRevision: 2, catalog: catalog() })).status, 200);
  assert.equal((await f.request({ id: "second-admin", roles: ["admin"] }, "PUT", "",
    { expectedRevision: 3, catalog: catalog() })).status, 200);
  const audit = await (await f.request(admin, "GET", "?audit=1")).json();
  assert.equal(audit.legacyThroughRevision, 2);
  assert.deepEqual(audit.events.map(x => [x.revision, x.actorId]), [[4, "second-admin"], [3, "verified-admin"]]);
  const truncated = f.value(); truncated.auditEvents.shift();
  assert.equal(publication.validEnvelope(truncated), false, "audit prefix cannot be silently removed");
  assert.deepEqual(f.value().history.slice(0, 1), legacy.history);
  assert.deepEqual((await (await f.request(admin, "GET", "?revision=1")).json()).catalog, catalog());
});

test("audit is authorized, bounded and rejects ambiguous queries", async () => {
  const f = fixture();
  for (const [user, status] of [[null, 401], [{ id: "staff", roles: ["staff"] }, 403]]) {
    assert.equal((await f.request(user, "GET", "?audit=1")).status, status);
    assert.equal((await f.request(user, "PUT", "", { expectedRevision: 0, catalog: catalog() })).status, status);
  }
  assert.equal(f.opens(), 0);
  for (let revision = 0; revision < 52; revision++) {
    assert.equal((await f.request(admin, "PUT", "", { expectedRevision: revision, catalog: catalog() })).status, 200);
  }
  const first = await (await f.request(admin, "GET", "?audit=1")).json();
  assert.equal(first.events.length, 50); assert.equal(first.nextBefore, 3);
  const last = await (await f.request(admin, "GET", "?audit=1&before=3")).json();
  assert.deepEqual(last.events.map(x => x.revision), [2, 1]); assert.equal(last.nextBefore, null);
  for (const query of ["?audit=0", "?before=2", "?audit=1&before=0", "?audit=1&revision=1",
    "?audit=1&audit=1", "?audit=1&before=01"]) {
    assert.equal((await f.request(admin, "GET", query)).status, 400, query);
  }
  assert.equal((await publication.publishCampaignCatalog({ store: f.store, expectedRevision: 52,
    catalog: catalog() })).code, "publication_actor_required");
  assert.equal((await publication.publishCampaignCatalog({ store: f.store, expectedRevision: 52,
    catalog: catalog(), actorId: admin.id, clock: () => "invalid" })).code, "publication_clock_unavailable");
});