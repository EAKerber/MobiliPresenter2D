import test from "node:test";
import assert from "node:assert/strict";
import { reconcileCommercialAssignments as merge } from "../app/admin/commercial-assignments-admin.mjs";

const ids = new Set(["c1", "c2"]);
const row = (identityId, campaignId = "c1", extra = {}) => ({
  identityId, campaignId, active: true, expiresAt: null,
  capabilities: ["commercial.negotiation.read"], ...extra
});

test("independent changes combine without overwriting remote grants", () => {
  const base = [row("a"), row("b")];
  const local = [row("a", "c1", { active: false }), row("b")];
  const remote = [row("a"), row("b", "c1", { expiresAt: "2027-02-01T00:00:00.000Z" }), row("c")];
  const result = merge(base, local, remote, ids);
  assert.equal(result.conflicts.length, 0);
  assert.equal(result.assignments.find(r => r.identityId === "a").active, false);
  assert.equal(result.assignments.find(r => r.identityId === "b").expiresAt, "2027-02-01T00:00:00.000Z");
  assert.ok(result.assignments.find(r => r.identityId === "c"));
  assert.equal(base[0].active, true);
});

test("revocation versus permission change requires manual review", () => {
  const result = merge([row("a")], [], [row("a", "c1", {
    capabilities: ["commercial.negotiation.write"]
  })], ids);
  assert.equal(result.assignments, null);
  assert.equal(result.conflicts.length, 1);
});

test("unchanged local grant cannot resurrect a remotely deleted grant", () => {
  assert.deepEqual(merge([row("a")], [row("a")], [], ids).assignments, []);
});

test("already committed uncertain write is recognized without duplicating grants", () => {
  const local = [row("a")];
  assert.deepEqual(merge([], local, local, ids).assignments, local);
});

test("invalid, duplicate, unknown campaign or unknown capability blocks recovery", () => {
  for (const local of [[row("a"), row("a")], [row("a", "unknown")],
    [row("a", "c1", { capabilities: ["admin"] })], [row("")]]) {
    assert.equal(merge([], local, [], ids).assignments, null);
  }
});

test("capability order alone is not a conflicting change", () => {
  const caps = ["commercial.negotiation.read", "commercial.negotiation.write"];
  const base = [row("a", "c1", { capabilities: caps })];
  const local = [row("a", "c1", { capabilities: [...caps].reverse() })];
  assert.deepEqual(merge(base, local, [], ids).assignments, []);
});
