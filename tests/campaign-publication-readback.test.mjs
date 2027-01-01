import test from "node:test";
import assert from "node:assert/strict";
import { classifyCampaignReadback as classify, emptyCampaignCatalog } from "../app/admin/campaign-admin.mjs";

const contract = { validateCatalog: catalog => catalog?.schemaVersion === "CampaignCatalog 1.0" ? [] : ["invalid"] };
const base = emptyCampaignCatalog("CampaignCatalog 1.0");
const candidate = structuredClone(base);
candidate.campaigns.push({ id: "synthetic", revision: 1 });
const attempt = { revision: 3, base, candidate };

test("readback confirms only the exact next revision and content", () => {
  assert.equal(classify(attempt, { revision: 4, catalog: candidate }, contract), "confirmed");
  assert.equal(classify(attempt, { revision: 5, catalog: candidate }, contract), "conflict");
  assert.equal(classify(attempt, { revision: 4, catalog: base }, contract), "conflict");
});
test("unchanged and initial empty catalogs are distinguished from uncertainty", () => {
  assert.equal(classify(attempt, { revision: 3, catalog: base }, contract), "unchanged");
  assert.equal(classify({ revision: 0, base: null, candidate }, { revision: 0, catalog: null }, contract), "unchanged");
  for (const payload of [null, {}, { revision: 0, catalog: base }, { revision: 2, catalog: base },
    { revision: 4, catalog: null }, { revision: 4, catalog: { schemaVersion: "wrong" } }]) {
    assert.equal(classify(attempt, payload, contract), "unconfirmed");
  }
  assert.deepEqual(attempt.base, base);
});
