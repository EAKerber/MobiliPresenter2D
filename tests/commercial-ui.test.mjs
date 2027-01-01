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

test("print references use the selected immutable contract and exclude financial internals", async () => {
  const { contractPrintReferences } = await import("../app/commercial/commercial-client.mjs");
  const contract = { id: "c1", negotiationRevision: 3, document: { id: "terms", revision: 2 },
    configuration: { context: { campaignId: "alpha", roomId: "room", unitId: "u1" } },
    financial: { costCents: 123, commissionCents: 456 } };
  assert.deepEqual(contractPrintReferences(contract), ["Revisão da negociação 3", "Modelo terms · revisão 2",
    "Campanha alpha", "Ambiente room", "Unidade u1"]);
  assert.deepEqual(contractPrintReferences(null), []);
  assert.deepEqual(contractPrintReferences({ ...contract, configuration: { context: { campaignId: "beta" } } }),
    ["Revisão da negociação 3", "Modelo terms · revisão 2", "Campanha beta"]);
});

test("history labels expose only projected event information", async () => {
  const { negotiationEventLabels } = await import("../app/commercial/commercial-client.mjs");
  const labels = negotiationEventLabels([{ type: "created", revision: 1, at: "2027-01-01T12:00:00.000Z", actorId: "private" },
    { type: "unknown", revision: 2, at: "bad" }]);
  assert.equal(labels.length, 1);
  assert.match(labels[0], /Revisão 1 · Criada/);
  assert.equal(labels[0].includes("private"), false);
  assert.deepEqual(negotiationEventLabels(null), []);
});

test("printed scope uses the selected contract snapshot without private costs", async () => {
  const { contractScopeLines } = await import("../app/commercial/commercial-client.mjs");
  const lines = contractScopeLines({configuration:{modules:[{id:"cabinet",totalCents:10000, costCents:3000}],
    globalItems:[{scope:"service",id:"installation",cents:2000}]},financial:{commissionCents:540}});
  assert.equal(lines.length,2);
  assert.match(lines[0],/cabinet.*100,00/);assert.match(lines[1],/installation.*20,00/);
  assert.equal(lines.join(" ").includes("3000"),false);
  assert.deepEqual(contractScopeLines(null),[]);
});
