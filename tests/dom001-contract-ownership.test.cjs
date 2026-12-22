const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { pathToFileURL } = require("node:url");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const map = JSON.parse(fs.readFileSync(path.join(root, "docs/architecture/inventories/dom-001-contract-ownership.json"), "utf8"));

test("DOM-001 maps each priority contract to an owner, consumers and executable checks", async () => {
  assert.equal(map.schema, "Dom001ContractOwnership/1");
  assert.deepEqual(map.contracts.map((row) => row.id).sort(), [
    "administration-v5", "authorization", "buyer", "flow", "hierarchy-legacy",
    "legacy-configuration", "presentation-policy", "price-calculation", "pricing",
    "public-viewer", "published-read", "save", "scene-state", "visibility"
  ]);
  for (const row of map.contracts) {
    assert.ok(row.schema && row.transform && row.failure, row.id + " describes its contract boundary");
    assert.ok(row.exports.length && row.consumers.length && row.tests.length, row.id + " has a verification path");
    for (const file of [row.owner, ...row.consumers, ...row.tests, ...row.defaults]) {
      assert.ok(fs.statSync(path.join(root, file)).isFile(), row.id + ": " + file);
    }
    const ownerPath = path.join(root, row.owner);
    let owner;
    if (row.global) {
      const window = { CasaModulesPricingContract: require(path.join(root, "app/core/pricing-contract.js")) };
      vm.runInNewContext(fs.readFileSync(ownerPath, "utf8"), { window }, { filename: ownerPath });
      owner = window[row.global];
    } else {
      owner = row.owner.endsWith(".mjs") ? await import(pathToFileURL(ownerPath).href) : require(ownerPath);
    }
    for (const name of row.exports) assert.equal(typeof owner[name], "function", row.id + ": " + name);
    if (["administration-v5", "legacy-configuration", "hierarchy-legacy", "pricing"].includes(row.id)) {
      assert.equal(owner.SCHEMA, row.schema, row.id + " schema authority");
    }
    if (row.id === "buyer") assert.equal(owner.BUYER_SCHEMA, row.schema);
  }
  for (const boundary of map.apiBoundaries) {
    const endpoint = fs.readFileSync(path.join(root, boundary.endpoint), "utf8");
    const owner = fs.readFileSync(path.join(root, boundary.policyOwner), "utf8");
    if (boundary.policy.startsWith("can")) {
      assert.ok(endpoint.includes(boundary.policy) && owner.includes(boundary.policy));
    } else {
      assert.ok(owner.includes("viewerPricePublication"));
    }
  }
  for (const property of map.commercialProperties) {
    for (const file of [property.calculatedBy, property.formattedBy]) {
      assert.ok(fs.statSync(path.join(root, file)).isFile());
    }
  }
});
