const test = require("node:test");
const assert = require("node:assert/strict");
const commercial = require("../app/core/commercial-contract.js");
const storeApi = require("../app/core/commercial-store.js");

const at = "2027-01-01T12:00:00.000Z";
function capture(changeEstimate = value => value, changeState = value => value) {
  const context = { ok: true, campaignId: "campaign-a", campaignRevision: 2, collectionId: "kitchen",
    collectionRevision: 3, sceneId: "scene", sceneVersion: 1, priceBookRevision: 4, roomId: "room", unitId: null, date: "2027-01-01", campaignStatus: "active",
    modules: [{ id: "cabinet", revision: 2, status: "available", priceKind: "base" }] };
  const state = { schemaVersion: "ViewerState2D 2.2", visibilityByEntity: { cabinet: true },
    globalSelections: { finishId: "oak", handleId: "none", stonePackageId: "stone-existing", serviceIds: ["installation"] },
    localSelections: { finishByEntityId: {} } };
  const estimate = { status: "estimate", totalCents: 12000,
    moduleEstimates: [{ item: { entityId: "cabinet" }, estimate: { status: "ready", baseCents: 10000,
      finishCents: 1000, handleCents: 200, localCents: 300, totalCents: 11500 } }],
    global: { totalCents: 500, items: [{ id: "installation", scope: "service", cents: 500 }] } };
  return commercial.captureConfiguration(context, changeState(state), changeEstimate(estimate));
}
function policy() {
  return { id: "policy", revision: 2, status: "approved", discount: { basis: "configuration-total", maxBps: 1000 },
    cost: { basis: "configuration", cents: 6000 }, commission: { basis: "net-sale", bps: 500 },
    bonus: { basis: "fixed", cents: 100 } };
}
function template() {
  return { id: "template", revision: 1, status: "approved", sections: [{ id: "terms", title: "Terms", clauses: [
    { id: "base", text: "Client {{clientName}} — {{totalBRL}}" },
    { id: "install", text: "Installation included", when: { kind: "service", id: "installation", present: true } },
    { id: "other", text: "Other module", when: { kind: "module", id: "other", present: true } },
    { id: "absent", text: "No other module", when: { kind: "module", id: "other", present: false } }
  ] }] };
}
function draft() {
  return commercial.createNegotiation({ id: "neg", sellerId: "seller", client: { id: "client", name: "Ana" },
    configuration: capture(), actorId: "seller", at });
}
function issue(value = draft(), contractId = "contract") {
  return commercial.issueContract(value, { expectedRevision: value.revision, actorId: "seller", at,
    contractId, policy: policy(), discountBps: 500, template: template() });
}
function error(code) { return exception => exception instanceof commercial.CommercialError && exception.code === code; }

test("captures validated facts and rejects missing or inconsistent estimates", () => {
  const snapshot = capture();
  assert.equal(snapshot.totalCents, 12000);
  assert.ok(commercial.verifyDigest(snapshot));
  assert.ok(Object.isFrozen(snapshot.state.globalSelections.serviceIds));
  const forged = structuredClone(snapshot);
  forged.totalCents++;
  assert.equal(commercial.verifyDigest(forged), false);
  assert.throws(() => commercial.calculateCommercial(forged, policy(), 0), error("invalid_configuration_snapshot"));
  assert.throws(() => commercial.captureConfiguration({ ok: false }, {}, {}), error("invalid_context"));
});

test("selected services require one correctly scoped price in new captures", () => {
  const mismatch = error("estimate_mismatch");
  assert.throws(() => capture(estimate => {
    estimate.global.items = [];
    estimate.global.totalCents = 0;
    estimate.totalCents = 11500;
    return estimate;
  }), mismatch);
  assert.throws(() => capture(estimate => {
    estimate.global.items.push({ id: "installation", scope: "service", cents: 0 });
    return estimate;
  }), mismatch);
  assert.throws(() => capture(estimate => {
    estimate.global.items[0].scope = "stone";
    return estimate;
  }), mismatch);
  const skirting = capture(estimate => {
    estimate.global.items[0] = { id: "stone-skirting", scope: "stone", cents: 500 };
    return estimate;
  }, state => {
    state.globalSelections.serviceIds = ["stone-skirting"];
    return state;
  });
  assert.equal(commercial.validConfigurationSnapshot(skirting), true);

  const altered = structuredClone(capture());
  altered.globalItems[0].scope = "stone";
  delete altered.digest;
  altered.digest = require("../app/tools/v5-publication-preflight.js").digestJson(altered);
  assert.equal(commercial.validConfigurationSnapshot(altered), true, "legacy snapshot remains readable");
});

test("legacy issued snapshots remain readable but cannot be issued again with incomplete prices", () => {
  const digestJson = require("../app/tools/v5-publication-preflight.js").digestJson;
  const redigest = value => {
    delete value.digest;
    value.digest = digestJson(value);
  };
  const legacy = structuredClone(issue());
  legacy.configuration.globalItems[0].scope = "stone";
  redigest(legacy.configuration);
  legacy.contracts[0].configuration = structuredClone(legacy.configuration);
  redigest(legacy.contracts[0]);
  assert.doesNotThrow(() => commercial.validateNegotiation(legacy));
  const reopened = commercial.reopenNegotiation(legacy, { expectedRevision: 2, actorId: "seller", at });
  assert.throws(() => issue(reopened, "contract-next"), error("estimate_mismatch"));
  assert.equal(reopened.contracts[0].digest, legacy.contracts[0].digest);
});

test("approved policy calculates integer cents with explicit basis and bounded discount", () => {
  const result = commercial.calculateCommercial(capture(), policy(), 500);
  assert.equal(result.discountCents, 600);
  assert.equal(result.netCents, 11400);
  assert.equal(result.commissionCents, 570);
  assert.equal(result.bonusCents, 100);
  assert.throws(() => commercial.calculateCommercial(capture(), policy(), 1001), error("discount_not_allowed"));
  assert.throws(() => commercial.calculateCommercial(capture(), { ...policy(), status: "draft" }, 0), error("invalid_financial_policy"));
  assert.throws(() => commercial.calculateCommercial(capture(), { ...policy(), commission: { bps: 500 } }, 0), error("invalid_financial_policy"));
});

test("issued contract freezes rendered conditional text and financial policy revision", () => {
  const value = issue();
  assert.equal(value.state, "issued");
  assert.equal(value.revision, 2);
  const contract = value.contracts[0];
  assert.ok(commercial.verifyDigest(contract));
  assert.deepEqual(contract.document.sections[0].clauses.map(c => c.id), ["base", "install", "absent"]);
  assert.match(contract.document.sections[0].clauses[0].text, /Ana/);
  assert.equal(contract.financial.policy.revision, 2);
  assert.ok(Object.isFrozen(contract.financial.policy));
  const changed = structuredClone(value);
  changed.contracts[0].document.sections[0].clauses[0].text = "altered";
  assert.throws(() => commercial.validateNegotiation(changed), error("invalid_contract_snapshot"));
});

test("reopen preserves old contract, edits require draft and current revision", () => {
  const issued = issue();
  assert.throws(() => commercial.reviseNegotiation(issued, { expectedRevision: 2, actorId: "seller", at,
    client: issued.client, configuration: capture() }), error("negotiation_not_draft"));
  const reopened = commercial.reopenNegotiation(issued, { expectedRevision: 2, actorId: "seller", at });
  const revised = commercial.reviseNegotiation(reopened, { expectedRevision: 3, actorId: "seller", at,
    client: { id: "client", name: "Ana Silva" }, configuration: capture() });
  assert.equal(revised.contracts[0].digest, issued.contracts[0].digest);
  assert.throws(() => commercial.reviseNegotiation(reopened, { expectedRevision: 2, actorId: "seller", at,
    client: reopened.client, configuration: capture() }), error("revision_conflict"));
  assert.throws(() => commercial.confirmSale(revised, { expectedRevision: 4, actorId: "seller", at,
    contractId: "contract", saleId: "sale", idempotencyKey: "request" }), error("contract_not_current"));
  const again = issue(revised, "contract-2");
  assert.equal(again.contracts.length, 2);
  assert.equal(again.currentContractId, "contract-2");
});

test("sale confirmation is idempotent and rejects a different request or obsolete contract", () => {
  const issued = issue();
  const request = { expectedRevision: 2, actorId: "seller", at, contractId: "contract", saleId: "sale", idempotencyKey: "request" };
  const sold = commercial.confirmSale(issued, request);
  assert.equal(sold.state, "sold");
  assert.equal(sold.sale.contractDigest, issued.contracts[0].digest);
  assert.equal(commercial.confirmSale(sold, request), sold);
  assert.throws(() => commercial.confirmSale(sold, { ...request, idempotencyKey: "other" }), error("sale_already_confirmed"));
  assert.throws(() => commercial.confirmSale(issued, { ...request, contractId: "old" }), error("contract_not_current"));
});

test("template rejects unknown placeholders and unapproved contracts", () => {
  const bad = template();
  bad.sections[0].clauses[0].text = "{{cost}}";
  assert.throws(() => commercial.issueContract(draft(), { expectedRevision: 1, actorId: "seller", at,
    contractId: "contract", policy: policy(), discountBps: 0, template: bad }), error("unknown_template_variable"));
  assert.throws(() => commercial.renderTemplate({ ...template(), status: "draft" }, capture(),
    { id: "client", name: "Ana" }, { netCents: 12000 }), error("invalid_template"));
});

test("conditional storage rejects racing writes and preserves prior contracts", async () => {
  const entries = new Map();
  let counter = 0;
  const store = {
    async getWithMetadata(key) {
      const entry = entries.get(key);
      return entry ? { data: JSON.stringify(entry.value), etag: entry.etag } : null;
    },
    async setJSON(key, value, condition) {
      const existing = entries.get(key);
      if (condition.onlyIfNew ? Boolean(existing) : existing?.etag !== condition.onlyIfMatch) return { modified: false };
      const etag = "etag-" + (++counter);
      entries.set(key, { value: structuredClone(value), etag });
      return { modified: true, etag };
    }
  };
  const original = draft();
  assert.equal((await storeApi.saveNegotiation({ store, expectedRevision: 0, negotiation: original })).ok, true);
  const issued = issue(original);
  const race = await Promise.all([1, 2].map(() => storeApi.saveNegotiation({ store, expectedRevision: 1, negotiation: issued })));
  assert.equal(race.filter(result => result.ok).length, 1);
  assert.equal(race.filter(result => result.code === "source_etag_conflict").length, 1);
  const read = await storeApi.readNegotiation(store, "neg");
  assert.equal(read.value.contracts[0].digest, issued.contracts[0].digest);
  const altered = structuredClone(commercial.reopenNegotiation(issued, { expectedRevision: 2, actorId: "seller", at }));
  altered.contracts = [];
  assert.equal((await storeApi.saveNegotiation({ store, expectedRevision: 2, negotiation: altered })).code, "invalid_negotiation");
});

test("uncertain write is never retried", async () => {
  let writes = 0;
  const store = { async getWithMetadata() { return null; },
    async setJSON() { writes++; throw new Error("lost response"); } };
  const result = await storeApi.saveNegotiation({ store, expectedRevision: 0, negotiation: draft() });
  assert.equal(result.code, "negotiation_outcome_unknown");
  assert.equal(writes, 1);
});

test("new contracts require commission on net sale after discount", () => {
  const financial = commercial.calculateCommercial(capture(), policy(), 500);
  assert.equal(financial.netCents, 11400);
  assert.equal(financial.commissionCents, 570);
  assert.throws(() => commercial.issueContract(draft(), { expectedRevision: 1, actorId: "seller", at,
    contractId: "legacy", policy: { ...policy(), commission: { basis: "gross-sale", bps: 500 } },
    discountBps: 500, template: template() }), error("invalid_financial_policy"));
  // Existing snapshots can still be verified using their original basis.
  assert.equal(commercial.calculateCommercial(capture(), { ...policy(),
    commission: { basis: "gross-sale", bps: 500 } }, 500).commissionCents, 600);
});

test("conditional clauses validate placeholders even when not selected",()=>{
  const bad=template();
  bad.sections[0].clauses.push({id:"hidden",text:"{{cost}}",when:{kind:"service",id:"not-selected",present:true}});
  assert.throws(()=>commercial.renderTemplate(bad,capture(),{id:"client",name:"Ana"},{netCents:12000}),error("unknown_template_variable"));
  bad.sections[0].clauses.at(-1).text="{{invalid-name}}";
  assert.throws(()=>commercial.renderTemplate(bad,capture(),{id:"client",name:"Ana"},{netCents:12000}),error("unknown_template_variable"));
});

test("persisted contract documents must be structurally valid even with a matching digest", async () => {
  const { digestJson } = require("../app/tools/v5-publication-preflight.js");
  const issued = issue();
  for (const mutate of [
    document => { document.sections = null; },
    document => { document.sections[0].clauses = null; },
    document => { document.sections[0].clauses.push({ ...document.sections[0].clauses[0] }); },
    document => { document.sections[0].title = ""; },
    document => { document.revision = 0; }
  ]) {
    const broken = structuredClone(issued), contract = broken.contracts[0];
    mutate(contract.document);
    delete contract.digest;
    contract.digest = digestJson(contract);
    assert.equal(commercial.verifyDigest(contract), true);
    assert.throws(() => commercial.validateNegotiation(broken), error("invalid_contract_snapshot"));
    assert.throws(() => commercial.confirmSale(broken, { expectedRevision: 2, actorId: "seller", at,
      contractId: "contract", saleId: "sale", idempotencyKey: "request" }), error("invalid_contract_snapshot"));
    const store = { async getWithMetadata() { return { data: JSON.stringify(broken), etag: "etag" }; } };
    assert.equal((await storeApi.readNegotiation(store, "neg")).kind, "invalid");
  }
  assert.equal(commercial.validateNegotiation(issued), true);
});
