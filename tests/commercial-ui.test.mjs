import test from "node:test";
import assert from "node:assert/strict";
import { createCommercialClient, discountToBps, moneyBRL } from "../app/commercial/commercial-client.mjs";
import { normalizeSelection, selectionFromNegotiation, stageCommercialSelection, readCommercialSelection, clearCommercialSelection } from "../app/commercial/selection-handoff.mjs";

const selection = () => ({ campaignId: "campaign-1", roomId: "room-1", unitId: null,
  state: { schemaVersion: "ViewerState2D 2.2", visibilityByEntity: { M01: true },
    globalSelections: { finishId: "white", handleId: "none", stonePackageId: "stone-existing", serviceIds: [] },
    localSelections: { finishByEntityId: {} } } });
function storage() {
  const map = new Map();
  return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) };
}
test("handoff retains only selection fields and can be cleared", () => {
  const input = selection();
  input.totalCents = 1; input.state.costCents = 999;
  const store = storage();
  stageCommercialSelection(input, store);
  const result = readCommercialSelection(store);
  assert.deepEqual(result, selection());
  assert.equal(result.state.costCents, undefined);
  clearCommercialSelection(store);
  assert.equal(readCommercialSelection(store), null);
});
test("reject malformed selections and corrupt storage", () => {
  const invalid = selection(); invalid.state.visibilityByEntity.M01 = "true";
  assert.equal(normalizeSelection(invalid), null);
  assert.throws(() => stageCommercialSelection(invalid, storage()), TypeError);
  assert.equal(readCommercialSelection({ getItem: () => "{" }), null);
});
test("read uses GET and writes use same-origin JSON", async () => {
  const calls = [];
  const client = createCommercialClient({ fetcher: async (...args) => {
    calls.push(args); return { ok: true, status: 200, json: async () => ({ id: "n1", revision: 1 }) };
  } });
  await client.request("read", { negotiationId: "n:1" });
  await client.request("create", { selection: selection(), clientId: "c1" });
  assert.equal(calls[0][0], "/api/commercial-negotiations?id=n%3A1");
  assert.equal(calls[0][1].method, "GET");
  assert.equal(calls[1][1].credentials, "same-origin");
  assert.equal(JSON.parse(calls[1][1].body).action, "create");
  assert.equal(calls[1][1].headers.Authorization, undefined);
});
test("authorization and conflict responses are surfaced without retry", async () => {
  let count = 0;
  const client = createCommercialClient({ fetcher: async () => {
    count++; return { ok: false, status: 409, json: async () => ({ error: "revision_conflict" }) };
  } });
  await assert.rejects(client.request("revise", {}), error => error.status === 409 && error.code === "revision_conflict");
  assert.equal(count, 1);
});
test("discount input is bounded and converted to basis points", () => {
  assert.equal(discountToBps("2,50"), 250);
  assert.equal(discountToBps("100"), 10000);
  for (const value of ["101", "-1", "1.001", "", "NaN"]) assert.equal(discountToBps(value), null);
  assert.match(moneyBRL(1234), /12,34/);
});

test("refresh uses only saved selectors and rejects incomplete drafts", () => {
  const saved = selection();
  const negotiation = { configuration: { context: { ...saved, totalCents: 1 }, state: saved.state, totalCents: 99 }, client: { id: "c1" } };
  assert.deepEqual(selectionFromNegotiation(negotiation), saved);
  assert.equal(selectionFromNegotiation({ configuration: { context: {} } }), null);
  assert.equal(selectionFromNegotiation(null), null);
});
