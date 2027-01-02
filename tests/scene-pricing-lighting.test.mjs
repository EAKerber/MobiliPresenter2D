import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
globalThis.CasaModulesPricingContract = require("../app/core/pricing-contract.js");
require("../app/core/pricing.js");
const pricing = globalThis.CasaModulesPricing;
const amount = cents => ({ type: "amount", cents });
const scene = { entities: [
  { id: "laundry-light-a", kind: "lighting" },
  { id: "laundry-light-b", kind: "lighting" },
  { id: "lighting-08", kind: "decoration" }
] };
const state = { globalSelections: { stonePackageId: "stone-existing", serviceIds: [] } };
const rules = { roles: { itemBase: { "laundry-light-a": amount(1200), "laundry-light-b": amount(800),
  "lighting-08": amount(9999) }, globalAdjustment: { "stone-existing": amount(0) } } };
const visibility = { "laundry-light-a": { visible: true }, "laundry-light-b": { visible: true },
  "lighting-08": { visible: true } };

test("lighting prices follow scene entities and exclude unrelated legacy ids", () => {
  const result = pricing.calculatePublicEstimate(scene, state, { modules: [] }, visibility, rules);
  assert.equal(result.status, "estimate");
  assert.equal(result.totalCents, 2000);
  assert.deepEqual(result.global.items.filter(item => item.scope === "service").map(item => item.id),
    ["laundry-light-a", "laundry-light-b"]);
  const hidden = { ...visibility, "laundry-light-b": { visible: false } };
  assert.equal(pricing.calculatePublicEstimate(scene, state, { modules: [] }, hidden, rules).totalCents, 1200);
});

test("a visible light without a valid price blocks the entire estimate", () => {
  const incomplete = structuredClone(rules);
  delete incomplete.roles.itemBase["laundry-light-b"];
  const result = pricing.calculatePublicEstimate(scene, state, { modules: [] }, visibility, incomplete);
  assert.equal(result.status, "unavailable");
  assert.equal(result.totalCents, null);
  assert.deepEqual(result.missingPriceIds, ["itemBase:laundry-light-b"]);
});

test("a scene without stone selections needs no kitchen stone price", () => {
  const noStone = { globalSelections: { serviceIds: [] } };
  const noStoneRules = { roles: { itemBase: rules.roles.itemBase } };
  const result = pricing.calculatePublicEstimate(scene, noStone, { modules: [] }, visibility, noStoneRules);
  assert.equal(result.status, "estimate");
  assert.equal(result.totalCents, 2000);
  assert.equal(result.global.items.some(item => item.scope === "stone"), false);
  const selected = { globalSelections: { stonePackageId: "missing-stone", serviceIds: [] } };
  assert.deepEqual(pricing.calculatePublicEstimate(scene, selected, { modules: [] }, visibility, noStoneRules).missingPriceIds,
    ["globalAdjustment:missing-stone"]);
  const invalid = { globalSelections: { stonePackageId: "", serviceIds: [] } };
  assert.deepEqual(pricing.calculatePublicEstimate(scene, invalid, { modules: [] }, visibility, noStoneRules).missingPriceIds,
    ["globalAdjustment:stone-selection"]);
});
