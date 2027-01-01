import test from "node:test";
import assert from "node:assert/strict";
import { campaignCatalogHandler } from "../netlify/access/campaign-catalog-handler.mjs";

const catalog = () => ({ schemaVersion: "CampaignCatalog 1.0", campaigns: [], developments: [],
  towers: [], floorPlans: [], rooms: [], units: [], collections: [], priceBooks: [], bindings: [], disclosures: [] });

function fixture() {
  let value = null, version = 0, opens = 0;
  const store = {
    async getWithMetadata() { return value === null ? null : { data: JSON.stringify(value), etag: String(version) }; },
    async setJSON(key, next, condition) {
      assert.equal(key, "published");
      if (condition.onlyIfNew ? value !== null : condition.onlyIfMatch !== String(version)) return { modified: false };
      value = structuredClone(next); version++;
      return { modified: true, etag: String(version) };
    }
  };
  const handler = user => campaignCatalogHandler({ getUser: async () => user,
    campaignStore: () => { opens++; return store; } });
  const get = (user, query = "") => handler(user)(new Request("https://example.test/api/campaign-catalog" + query));
  const put = (user, revision) => handler(user)(new Request("https://example.test/api/campaign-catalog", {
    method: "PUT", headers: { origin: "https://example.test", "content-type": "application/json" },
    body: JSON.stringify({ expectedRevision: revision, catalog: catalog() })
  }));
  return { get, put, store, value: () => value, opens: () => opens };
}
const admin = { id: "admin-id", app_metadata: { roles: ["admin"] } };

test("current and historical responses contain exactly one catalog; internal CAS history remains", async () => {
  const f = fixture();
  assert.deepEqual(await (await f.get(admin)).json(), { revision: 0, catalog: null });
  for (let revision = 0; revision < 3; revision++) {
    const response = await f.put(admin, revision);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(Object.keys(body).sort(), ["catalog", "revision"]);
    assert.equal(body.revision, revision + 1);
  }
  assert.equal(f.value().history.length, 2);
  const current = await (await f.get(admin)).json();
  assert.deepEqual(Object.keys(current).sort(), ["catalog", "revision"]);
  for (const revision of [1, 2, 3]) {
    const body = await (await f.get(admin, "?revision=" + revision)).json();
    assert.deepEqual(body, { revision, catalog: catalog() });
  }
  assert.equal((await f.put(admin, 1)).status, 409);
  assert.equal(f.value().revision, 3);
});

test("invalid and missing revisions fail without exposing history", async () => {
  const f = fixture();
  for (const query of ["?revision=", "?revision=0", "?revision=-1", "?revision=01",
    "?revision=1.5", "?revision=9007199254740992", "?revision=1&revision=2", "?other=1"]) {
    assert.equal((await f.get(admin, query)).status, 400, query);
  }
  assert.equal((await f.get(admin, "?revision=1")).status, 404);
  await f.put(admin, 0);
  assert.equal((await f.get(admin, "?revision=2")).status, 404);
});

test("anonymous, staff and invalid identity never open the store, including historical reads", async () => {
  const f = fixture();
  for (const [user, status] of [[null, 401], [{ id: "staff", roles: ["staff"] }, 403],
    [{ roles: ["admin"] }, 403]]) {
    assert.equal((await f.get(user, "?revision=1")).status, status);
    assert.equal((await f.put(user, 0)).status, status);
  }
  assert.equal(f.opens(), 0);
});

test("cross-origin cookie writes are rejected before opening storage", async () => {
  const f = fixture();
  const handler = campaignCatalogHandler({ getUser: async () => admin, campaignStore: () => f.store });
  const response = await handler(new Request("https://example.test/api/campaign-catalog", {
    method: "PUT", headers: { origin: "https://other.test" }, body: "{}"
  }));
  assert.equal(response.status, 403);
});
