import test from "node:test";
import assert from "node:assert/strict";
import { emptyCampaignCatalog, reconcileCampaignDraft, prepareCampaignDraft } from "../app/admin/campaign-admin.mjs";

const schema = "CampaignCatalog 1.0";
const initial = () => ({ ...emptyCampaignCatalog(schema),
  campaigns: [{ id: "a", revision: 1, name: "A", changes: [] }, { id: "b", revision: 1, name: "B", changes: [] }],
  collections: [{ id: "c", revision: 1, modules: [] }] });
const copy = value => structuredClone(value);

test("independent changes and remote additions are retained without mutating inputs", () => {
  const base = initial(), local = copy(base), remote = copy(base);
  local.campaigns[0].name = "Local";
  remote.campaigns[1] = { ...remote.campaigns[1], name: "Remote", revision: 2 };
  remote.collections.push({ id: "d", revision: 1, modules: [] });
  const before = [base, local, remote].map(copy);
  const result = reconcileCampaignDraft(base, local, remote, schema);
  assert.deepEqual(result.conflicts, []);
  assert.equal(result.catalog.campaigns[0].name, "Local");
  assert.equal(result.catalog.campaigns[1].name, "Remote");
  assert.equal(result.catalog.collections.length, 2);
  assert.equal(prepareCampaignDraft(result.catalog, remote).campaigns[0].revision, 2);
  assert.deepEqual([base, local, remote], before);
});

test("same record edits, including history, never overwrite the published record", () => {
  const base = initial(), local = copy(base), remote = copy(base);
  local.campaigns[0].name = "Local";
  remote.campaigns[0].revision = 2;
  remote.campaigns[0].changes.push({ kind: "extended" });
  const result = reconcileCampaignDraft(base, local, remote, schema);
  assert.equal(result.catalog, null);
  assert.deepEqual(result.conflicts, ["campaigns"]);
  assert.equal(remote.campaigns[0].changes.length, 1);
});

test("delete versus remote edit conflicts; identical changes and independent additions do not", () => {
  const base = initial(), local = copy(base), remote = copy(base);
  local.campaigns.splice(0, 1);
  remote.campaigns[0].name = "Remote";
  assert.equal(reconcileCampaignDraft(base, local, remote, schema).catalog, null);
  local.campaigns[0].name = remote.campaigns[1].name = "Same";
  remote.campaigns = remote.campaigns.slice(1);
  local.units.push({ id: "u", name: "U" });
  remote.rooms.push({ id: "r", name: "R" });
  const result = reconcileCampaignDraft(base, local, remote, schema);
  assert.ok(result.catalog);
  assert.equal(result.catalog.units.length, 1);
  assert.equal(result.catalog.rooms.length, 1);
});

test("new colliding versions and duplicate keys require review", () => {
  const base = initial(), local = copy(base), remote = copy(base);
  local.collections.push({ id: "c", revision: 2, modules: ["local"] });
  remote.collections.push({ id: "c", revision: 2, modules: ["remote"] });
  assert.deepEqual(reconcileCampaignDraft(base, local, remote, schema).conflicts, ["collections"]);
  local.collections.push(local.collections[0]);
  assert.equal(reconcileCampaignDraft(base, local, remote, schema).catalog, null);
});

test("first publication can be reconciled with independent additions", () => {
  const local = emptyCampaignCatalog(schema), remote = emptyCampaignCatalog(schema);
  local.campaigns.push({ id: "a", revision: 1 });
  remote.campaigns.push({ id: "b", revision: 1 });
  const result = reconcileCampaignDraft(null, local, remote, schema);
  assert.deepEqual(result.catalog.campaigns.map(c => c.id), ["b", "a"]);
});
