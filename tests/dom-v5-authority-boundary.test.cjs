const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Executable crosswalk. Each row points to the existing owner and verification;
// the document and DTO remain owned by their respective modules.
const contracts = [
  ["V3", "app/core/configuration.js", ["SCHEMA", "normalizeConfiguratorSettings"], "app/tools/test-published-configuration.js"],
  ["V4", "app/core/hierarchy-administration.js", ["SCHEMA", "upgradeToHierarchy", "projectHierarchyToLegacy"], "app/tools/test-hierarchy-administration.js"],
  ["V5", "app/core/administration-v5.js", ["SCHEMA", "validate", "normalize", "projectToLegacy"], "app/tools/test-administration-v5.js"],
  ["Flow", "app/core/flow-model.js", ["normalizeFlow", "validateFlow"], "tests/buyer-configuration-endpoint.test.mjs"],
  ["Pricing", "app/core/pricing-contract.js", ["SCHEMA", "validate", "normalize", "upgradeLegacy"], "app/tools/test-administration-v5.js"],
  ["Published source", "app/core/published-configuration.js", ["readRawPublished", "inspectPublishedRaw"], "app/tools/test-published-configuration.js"],
  ["Admin save", "app/core/v5-normal-save.js", ["savePublishedV5"], "app/tools/test-v5-normal-save.js"],
  ["Buyer DTO", "app/core/published-buyer-projection.js", ["BUYER_SCHEMA", "prepare", "project", "consume"], "tests/buyer-configuration-endpoint.test.mjs"],
  ["Public DTO", "app/core/public-module-projection.js", ["SCHEMA", "PRICED_SCHEMA", "project", "forLegacyViewer"], "tests/public-module-projection.test.cjs"]
];

test("DOM-001: every mapped authority exposes its contract and verification", () => {
  for (const [name, owner, exports, verification] of contracts) {
    const api = require("../" + owner);
    for (const key of exports) assert.ok(api[key] !== undefined, name + ": " + key);
    assert.ok(fs.statSync(path.join(__dirname, "..", verification)).isFile(), name);
  }
});

const configuration = require("../app/core/configuration.js");
const administrationV5 = require("../app/core/administration-v5.js");
const flow = require("../app/core/flow-model.js");
const pricingContract = require("../app/core/pricing-contract.js");
const buyer = require("../app/core/published-buyer-projection.js");
const publicProjection = require("../app/core/public-module-projection.js");
const reader = require("../app/core/published-configuration.js");
const catalog = require("../app/data/catalog-data.js");
const scene = require("../app/data/scene-data.js");
const priceBook = require("../app/data/mock-price-book.js");
const defaults = require("../app/data/configurator-settings.js");
const hierarchyDefaults = require("../app/data/hierarchy-defaults.js");
const defaultPresentationPolicy = require("../app/data/presentation-policy-defaults.js");
const deps = { configuration, administrationV5, flow, pricingContract, catalog, scene, priceBook,
  hierarchyDefaults, defaultPresentationPolicy };

test("DOM-014: presentation components consume prepared data without owning protected operations", () => {
  const root = path.resolve(__dirname, "..");
  for (const file of [
    "app/core/scene-component.js", "app/core/technical-drawings.js", "app/core/flow-layout.js",
    "app/viewer/scene-adapters.js", "app/viewer/viewer.js"
  ]) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.doesNotMatch(source, /\b(?:fetch|localStorage|sessionStorage)\b/, file);
    assert.doesNotMatch(source, /\b(?:calculatePublicEstimate|itemEstimate|distributeCents|savePublishedV5|canManageAdministration)\s*\(/, file);
  }
  const controller = fs.readFileSync(path.join(root, "app/app.js"), "utf8");
  assert.match(controller, /pricing\.calculatePublicEstimate\(/);
  assert.match(controller, /configurationCore\.resolveDimensionEvents\(/);
  assert.match(controller, /configurationCore\.requirementsForEntity\(/);
});

function fixture() {
  const legacy = configuration.createDefaultAdministration(defaults, catalog, priceBook, scene);
  return administrationV5.upgrade(legacy, configuration, flow, catalog, priceBook, scene, hierarchyDefaults);
}

test("DOM-002: Buyer and public projections are independent of the authored document", () => {
  const source = fixture();
  const id = catalog.modules[0].entityId;
  source.objects[id].title = "Título autoral de teste";
  const before = structuredClone(source);
  const buyerDto = buyer.project(source, deps);
  const publicDto = publicProjection.project(source, catalog, scene);
  const session = buyer.consume(buyerDto);
  assert.equal(buyerDto.schemaVersion, buyer.BUYER_SCHEMA);
  assert.equal(publicDto.schemaVersion, publicProjection.SCHEMA);
  assert.equal(publicDto.modules.find(module => module.id === id).title, source.objects[id].title);
  assert.equal(Object.hasOwn(buyerDto.flow.source, "revision"), true);
  assert.equal(buyerDto.flow.source.revision, null);
  assert.equal(Object.hasOwn(publicDto, "pricingRules"), false);
  assert.equal(Object.hasOwn(publicDto, "stages"), false);
  session.displaySettings.objects[id].title = "Mudança de sessão";
  publicDto.modules.find(module => module.id === id).benefits.push("Mudança local");
  assert.deepEqual(source, before, "consumer changes cannot rewrite authoring");
  assert.equal(buyerDto.displaySettings.objects[id].title, before.objects[id].title);
});

test("DOM-001/002: invalid stored schemas cannot become valid projections", () => {
  const source = fixture();
  const unknown = { ...source, schemaVersion: "unknown" };
  const invalid = structuredClone(source);
  invalid.stages[0].groups = null;
  assert.equal(reader.inspectPublishedRaw({ kind: "stored", value: unknown, etag: "test" }, deps).kind, "invalid");
  assert.equal(reader.inspectPublishedRaw({ kind: "stored", value: invalid, etag: "test" }, deps).kind, "invalid");
  assert.throws(() => buyer.project(unknown, deps), /unsupported/);
  assert.throws(() => buyer.project(invalid, deps));
  assert.throws(() => publicProjection.project(unknown, catalog, scene));
});

test("DOM-001: endpoint authority maps keep administration, Buyer and public access distinct", async () => {
  const policy = await import("../netlify/access/identity-policy.mjs");
  const endpoints = [
    ["netlify/functions/configuration.mjs", "canManageAdministration", "V5 administration", "app/tools/test-v5-endpoint-safety.js"],
    ["netlify/functions/buyer-configuration.mjs", "canUseConfigurator", "Buyer DTO", "tests/buyer-configuration-endpoint.test.mjs"],
    ["netlify/functions/public-modules.mjs", "publicModules", "Public DTO", "app/tools/test-public-modules-endpoint.js"]
  ];
  for (const [endpoint, authority, , verification] of endpoints) {
    const source = fs.readFileSync(path.join(__dirname, "..", endpoint), "utf8");
    assert.ok(source.includes(authority), endpoint + ": authority reference");
    assert.ok(fs.statSync(path.join(__dirname, "..", verification)).isFile());
  }
  const admin = { id: "fixture-admin", roles: ["admin"] };
  const staff = { id: "fixture-staff", roles: ["staff"] };
  const temporarySession = { id: "fixture", grant_id: "grant", expires_at: "2099-01-01T00:00:00Z", scope: "config" };
  assert.equal(policy.canManageAdministration(admin), true);
  assert.equal(policy.canManageAdministration(staff), false);
  assert.equal(policy.canManageAdministration({ roles: ["admin"] }), false);
  assert.equal(policy.canUseConfigurator({ user: staff }), true);
  assert.equal(policy.canUseConfigurator({ temporarySession }), true);
  assert.equal(policy.canUseConfigurator({ temporarySession: { ...temporarySession, scope: "other" } }), false);
  assert.equal(policy.canUseConfigurator({ temporarySession: { ...temporarySession, expires_at: "invalid" } }), false);
  assert.equal(policy.canUseConfigurator({}), false);
});

test("DOM-001/002: legacy compatibility requires an explicit V4 to V5 migration", () => {
  const hierarchy = require("../app/core/hierarchy-administration.js");
  const v3 = configuration.createDefaultAdministration(defaults, catalog, priceBook, scene);
  const v4 = hierarchy.upgradeToHierarchy(v3, configuration, flow, catalog, priceBook, scene, hierarchyDefaults);
  const before = structuredClone({ v3, v4 });
  const legacy = buyer.project(v3, deps);
  assert.deepEqual(legacy.pricingRules, pricingContract.upgradeLegacy(v3.pricing));
  assert.equal(legacy.flow.source.revision, null);
  assert.throws(() => buyer.project(v4, deps), /unsupported/);
  assert.equal(reader.inspectPublishedRaw({ kind: "stored", value: v4, etag: "fixture" }, deps).kind, "invalid");
  assert.throws(() => publicProjection.project(v3, catalog, scene), /v5/);
  const migrated = administrationV5.upgrade(v4, configuration, flow, catalog, priceBook, scene, hierarchyDefaults);
  const current = buyer.project(migrated, deps);
  assert.deepEqual(current.pricingRules, legacy.pricingRules);
  assert.deepEqual(current.flow.stages.map(stage => stage.id), legacy.flow.stages.map(stage => stage.id));
  assert.deepEqual({ v3, v4 }, before, "migration and projection preserve the original documents");
});

test("DOM-002: authored price permission and visibility govern public output independently of Buyer", () => {
  const source = fixture();
  const id = catalog.modules[0].entityId;
  source.objects[id].title = "Módulo autoral";
  source.initialState.viewerEntities[id] = true;
  source.viewerPricePublication = { enabled: true };
  const before = structuredClone(source);
  const buyerDto = buyer.project(source, deps);
  const publicDto = publicProjection.project(source, catalog, scene);
  const module = publicDto.modules.find(item => item.id === id);
  assert.equal(buyerDto.displaySettings.objects[id].title, module.title);
  assert.equal(module.title, "Módulo autoral");
  assert.equal(module.basePriceCents, source.pricing.roles.itemBase[id].cents);
  assert.equal(Object.hasOwn(publicDto, "pricingRules"), false);
  assert.equal(Object.hasOwn(publicProjection.forLegacyViewer(publicDto).modules.find(item => item.id === id), "basePriceCents"), false);
  assert.deepEqual(source, before, "projections cannot mutate the authored document");
  source.initialState.viewerEntities[id] = false;
  source.viewerPricePublication.enabled = false;
  const unpriced = publicProjection.project(source, catalog, scene);
  assert.equal(unpriced.publicState.viewerEntities[id], false);
  assert.equal(Object.hasOwn(unpriced.modules.find(item => item.id === id), "basePriceCents"), false);
  assert.deepEqual(buyer.project(source, deps).pricingRules, buyerDto.pricingRules);
});
