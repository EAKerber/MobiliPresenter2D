import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { hasCapability, canUseConfigurator } from "../netlify/access/identity-policy.mjs";

const user = role => ({ id: "synthetic-" + role, roles: [role] });
const capabilities = ["administration.manage", "access.grants.manage", "internal.pages", "configurator.use",
  "campaign.manage", "commercial.financial.manage", "commercial.documents.manage"];

test("access map names current capabilities and route authorities", async () => {
  const matrix = await readFile(new URL("../docs/architecture/access-v10-matrix.md", import.meta.url), "utf8");
  for (const capability of [...capabilities, "commercial.negotiation.read", "commercial.negotiation.write", "commercial.sale.confirm"]) {
    assert.ok(matrix.includes("`" + capability + "`"), capability);
  }
  for (const path of ["identity-policy.mjs", "private-navigation.js", "access-grants", "campaign-configurator"]) {
    assert.ok(matrix.includes(path), path);
  }
});

test("documented roles and scoped commercial access follow server policy", () => {
  for (const capability of capabilities) {
    assert.equal(hasCapability({ user: user("admin"), capability }), true, capability);
    assert.equal(hasCapability({ user: user("seller"), capability }), false, capability);
  }
  assert.equal(hasCapability({ user: user("staff"), capability: "administration.manage" }), false);
  assert.equal(canUseConfigurator({ user: user("staff") }), true);
  const actor = user("seller"), capability = "commercial.negotiation.write";
  const resource = { campaignId: "campaign-1", ownerSellerId: actor.id };
  const assignment = { identityId: actor.id, campaignId: "campaign-1", active: true, capabilities: [capability] };
  assert.equal(hasCapability({ user: actor, capability, resource, sellerAssignments: [assignment] }), true);
  assert.equal(hasCapability({ user: actor, capability, resource, sellerAssignments: [{ ...assignment, campaignId: "other" }] }), false);
  assert.equal(hasCapability({ user: actor, capability, resource, sellerAssignments: [{ ...assignment, active: false }] }), false);
});
