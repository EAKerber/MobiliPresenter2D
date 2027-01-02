import test from "node:test";
import assert from "node:assert/strict";
import campaign from "../app/core/campaign-contract.js";
import pricing from "../app/core/pricing-contract.js";
import { resolveWorkspaceContext, listWorkspaceBindings } from "../netlify/access/campaign-workspace-context.mjs";
import { hasCapability } from "../netlify/access/identity-policy.mjs";

function fixture() {
  return {
    schemaVersion: campaign.SCHEMA,
    campaigns: [{ id: "alpha", revision: 1, name: "Privada", timeZone: "America/Sao_Paulo",
      addresses: [{ id: "addr", street: "Rua A", number: "1", city: "São Paulo", region: "SP", postalCode: "01001000" }],
      originalPeriod: { start: "2027-01-01", end: "2027-01-31" }, changes: [] }],
    developments: [{ id: "d", campaignId: "alpha", addressId: "addr" }],
    towers: [{ id: "t", developmentId: "d" }], floorPlans: [{ id: "f", towerId: "t" }],
    rooms: [{ id: "r", floorPlanId: "f" }], units: [{ id: "u", floorPlanId: "f" }],
    collections: [{ id: "kitchen", revision: 1, sceneId: "kitchen-scene", sceneVersion: 1,
      modules: [{ id: "module-01", revision: 2, priceKey: "cabinet-v1" }] }],
    priceBooks: [{ campaignId: "alpha", collectionId: "kitchen", collectionRevision: 1, revision: 1,
      pricing: { schemaVersion: pricing.SCHEMA, roles: { itemBase: { "cabinet-v1": { type: "amount", cents: 12345 } },
        handleChoiceTotal: {}, frontFinishAdjustment: {}, localAdjustment: {}, globalAdjustment: {} },
        allocation: { handleFrontTotal: 1 } },
      moduleRules: { "module-01": { moduleRevision: 2, postCampaign: { enabled: false, cents: 0, startsOn: null } } } }],
    bindings: [{ campaignId: "alpha", roomId: "r", unitId: null, collectionId: "kitchen",
      collectionRevision: 1, priceBookRevision: 1 }]
  };
}

test("private workspace requires a campaign grant and never projects financial rules", () => {
  const catalog = fixture(), selection = { campaignId: "alpha", roomId: "r", unitId: null };
  const at = "2027-01-15T12:00:00.000Z";
  const seller = { id: "seller", roles: ["seller"] };
  const assignments = [{ identityId: "seller", campaignId: "alpha", active: true,
    capabilities: ["commercial.negotiation.write"] }];
  const permitted = (user, campaignId) => hasCapability({ user, capability: "commercial.negotiation.write",
    resource: { campaignId, ownerSellerId: user?.id }, sellerAssignments: assignments });
  assert.equal(permitted(seller, "alpha"), true);
  assert.equal(permitted(seller, "other"), false);
  assert.equal(permitted({ id: "staff", roles: ["staff"] }, "alpha"), false);
  assert.equal(permitted(null, "alpha"), false);
  const result = resolveWorkspaceContext(catalog, selection, at, permitted(seller, "alpha"));
  assert.equal(result.ok, true);
  assert.deepEqual(result.modules, [{ id: "module-01", status: "available" }]);
  assert.equal(JSON.stringify(result).includes("cabinet-v1"), false);
  assert.equal(Object.hasOwn(result, "pricing"), false);
  assert.equal(resolveWorkspaceContext(catalog, selection, at, false).ok, false);
  assert.equal(resolveWorkspaceContext(catalog, { ...selection, unitId: "u" }, at, true).ok, false);
  assert.equal(resolveWorkspaceContext(catalog, { ...selection, collectionId: "other", collectionRevision: 1 }, at, true).ok, false);
});

test("workspace directory filters before pagination and excludes private financial data", () => {
  const catalog = fixture();
  catalog.rooms.push({ id: "r2", floorPlanId: "f" });
  catalog.bindings.push({ ...catalog.bindings[0], roomId: "r2" });
  const first = listWorkspaceBindings(catalog, id => id === "alpha", 0, 1);
  assert.equal(first.ok, true);
  assert.equal(first.workspaces.length, 1);
  assert.equal(first.nextOffset, 1);
  const second = listWorkspaceBindings(catalog, id => id === "alpha", first.nextOffset, 1);
  assert.equal(second.nextOffset, null);
  assert.notEqual(first.workspaces[0].roomId, second.workspaces[0].roomId);
  assert.deepEqual(listWorkspaceBindings(catalog, () => false).workspaces, []);
  assert.equal(JSON.stringify(first).includes("cabinet-v1"), false);
  assert.equal(listWorkspaceBindings(catalog, () => true, -1).ok, false);
  assert.equal(listWorkspaceBindings(catalog, () => true, 0, 51).ok, false);
});
