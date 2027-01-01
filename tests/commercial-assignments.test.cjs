const test = require("node:test");
const assert = require("node:assert/strict");
const assignments = require("../app/core/commercial-assignments.js");

function memoryStore() {
  let value = null, version = 0;
  return {
    async getWithMetadata() { return value ? { data: JSON.stringify(value), etag: String(version) } : null; },
    async setJSON(key, candidate, condition) {
      assert.equal(key, "published");
      if (condition.onlyIfNew ? value !== null : condition.onlyIfMatch !== String(version)) return { modified: false };
      value = structuredClone(candidate);
      return { modified: true, etag: String(++version) };
    }
  };
}
const row = { identityId: "seller-1", campaignId: "camp-1", active: true, expiresAt: null,
  capabilities: ["commercial.negotiation.read"] };
const args = () => ({ store: memoryStore(), expectedRevision: 0, assignments: [row],
  actorId: "admin-1", at: "2027-01-01T00:00:00.000Z" });

test("assignments require explicit scope, capabilities and valid expiry", async () => {
  for (const invalid of [[row, row], [{ ...row, capabilities: ["admin"] }],
    [{ ...row, expiresAt: "tomorrow" }], [{ ...row, campaignId: "" }]]) {
    assert.equal((await assignments.saveAssignments({ ...args(), assignments: invalid })).code, "invalid_assignment_request");
  }
});

test("assignment changes retain actor history and concurrent edits cannot overwrite", async () => {
  const input = args();
  const first = await assignments.saveAssignments(input);
  assert.equal(first.value.revision, 1);
  const changes = { ...input, expectedRevision: 1, assignments: [{ ...row, active: false }] };
  const results = await Promise.all([assignments.saveAssignments(changes), assignments.saveAssignments(changes)]);
  assert.equal(results.filter(r => r.ok).length, 1);
  assert.equal(results.filter(r => r.code === "source_etag_conflict").length, 1);
  const current = await assignments.readAssignments(input.store);
  assert.equal(current.value.events.length, 2);
  assert.equal(current.value.events[0].assignments[0].active, true);
  assert.equal(current.assignments[0].active, false);
});

test("uncertain write is never retried", async () => {
  let writes = 0;
  const store = { async getWithMetadata() { return null; }, async setJSON() { writes++; throw Error(); } };
  assert.equal((await assignments.saveAssignments({ ...args(), store })).code, "assignment_outcome_unknown");
  assert.equal(writes, 1);
});
