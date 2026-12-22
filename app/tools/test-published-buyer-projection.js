"use strict";

const assert = require("node:assert/strict");
const buyerProjection = require("../core/published-buyer-projection.js");
const { prepare } = buyerProjection;
const configuration = require("../core/configuration.js");
const administrationV5 = require("../core/administration-v5.js");
const flow = require("../core/flow-model.js");
const pricingContract = require("../core/pricing-contract.js");
const settings = require("../data/configurator-settings.js");
const catalog = require("../data/catalog-data.js");
const scene = require("../data/scene-data.js");
const priceBook = require("../data/mock-price-book.js");
const hierarchyDefaults = require("../data/hierarchy-defaults.js");
const defaultPresentationPolicy = require("../data/presentation-policy-defaults.js");

const runtime = { configuration, administrationV5, flow, catalog, scene, priceBook,
  hierarchyDefaults, pricingContract, defaultPresentationPolicy };

const v3 = configuration.normalizeConfiguratorSettings(
  configuration.createDefaultAdministration(settings, catalog, priceBook, scene),
  catalog, priceBook, scene
);
const v5 = administrationV5.upgrade(
  v3, configuration, flow, catalog, priceBook, scene, hierarchyDefaults
);
assert.deepEqual(administrationV5.validate(v5, configuration, catalog, priceBook, scene), []);

const old = prepare(v3, runtime);
const current = prepare(v5, runtime);
assert.equal(old.source.schemaVersion, configuration.SCHEMA);
assert.equal(current.source.schemaVersion, administrationV5.SCHEMA);
assert.equal(current.flow.source.schemaVersion, administrationV5.SCHEMA);
assert.equal(old.flow.source.schemaVersion, configuration.SCHEMA);
assert.deepEqual(old.displaySettings, configuration.normalizeConfiguratorSettings(v3, catalog, priceBook, scene));
assert.deepEqual(current.flow.stages.map((stage) => stage.id), old.flow.stages.map((stage) => stage.id));
assert.deepEqual(current.flow.stages.map((stage) => stage.groups.flatMap((group) =>
  group.sections.flatMap((section) => section.itemIds))),
old.flow.stages.map((stage) => stage.groups.flatMap((group) =>
  group.sections.flatMap((section) => section.itemIds))));

for (const stage of current.source.stages) {
  assert.equal(Object.hasOwn(stage, "items"), false, "current hierarchy source remains strictly hierarchical");
  const view = current.displaySettings.stages.find((candidate) => candidate.id === stage.id);
  const declared = current.flow.stages.find((candidate) => candidate.id === stage.id);
  assert.deepEqual(view.items, declared.groups.flatMap((group) => group.sections.flatMap((section) => section.itemIds)),
    "flat display list must derive exclusively from normalized hierarchy flow");
  assert.equal(Object.hasOwn(view, "groups"), false, "display stage must not carry mixed-source hierarchy");
}
assert.deepEqual(current.pricingRules, pricingContract.normalize(v5.pricing));
assert.deepEqual(current.presentationPolicy, v5.presentationPolicy);
assert.deepEqual(old.pricingRules, pricingContract.upgradeLegacy(v3.pricing));
assert.deepEqual(old.presentationPolicy, defaultPresentationPolicy);

const buyerPayload = buyerProjection.project(v5, runtime);
assert.equal(buyerPayload.schemaVersion, buyerProjection.BUYER_SCHEMA);
assert.equal(Object.hasOwn(buyerPayload, "source"), false, "buyer payload omits the raw administrative source");
assert.equal(Object.hasOwn(buyerPayload.displaySettings, "revision"), false, "buyer DTO omits the admin revision");
assert.equal(Object.hasOwn(buyerPayload.displaySettings, "pricing"), false, "buyer DTO omits admin pricing storage");
assert.deepEqual(buyerPayload.displaySettings.moduleDimensions, v5.moduleDimensions, "buyer receives published nominal module dimensions");
assert.deepEqual(buyerProjection.consume(buyerPayload).displaySettings.moduleDimensions, v5.moduleDimensions);
assert.deepEqual(buyerProjection.consume(buyerPayload).flow, buyerPayload.flow);
assert.deepEqual(buyerProjection.consume(buyerProjection.project(v3, runtime)).displaySettings.stages, old.displaySettings.stages,
  "legacy published projections remain consumable");
assert.throws(() => buyerProjection.consume({ ...buyerPayload, schemaVersion: "unknown" }), /invalid published buyer payload/);

// Reject malformed display data before any consumer can apply partial state.
for (const corrupt of [
  value => { value.stages[0].items = null; },
  value => { value.dependencies[0].requires = {}; },
  value => { value.events[0] = null; },
  value => { value.finishes[0].moduleIds = null; },
  value => { value.materials[0].groupIds = null; },
  value => { value.handleProducts[0].materialIds = null; },
  value => { value.materialGroups[0].materialIds = null; },
  value => { value.materialGroups = value.materialGroups.filter(group => group.id !== "fronts-all"); },
  value => { value.materialGroups = value.materialGroups.filter(group => group.id !== "handles-all"); },
  value => { value.materialGroups = value.materialGroups.filter(group => group.id !== "stone-all"); },
  value => { value.materialGroups[0] = structuredClone(value.materialGroups[1]); },
  value => { value.materialGroups.find(group => group.id === "fronts-all").materialIds.push("missing-material"); },
  value => { value.materialGroups.find(group => group.id === "handles-all").materialIds.push("missing-handle"); },
  value => { value.materialGroups.find(group => group.id === "stone-all").materialIds.push("missing-stone"); },
  value => { value.handleProducts[0].materialIds.push("missing-material"); },
  value => { value.initialState.finishId = "missing-finish"; },
  value => { value.initialState.handleId = "missing-handle"; },
  value => { value.initialState.stonePackageId = "missing-stone"; },
  value => { value.objectAssets[Object.keys(value.objectAssets)[0]].imageAsset = "https://example.com/image.png"; },
  value => { value.objectAssets[Object.keys(value.objectAssets)[0]].detailImageAsset = "assets/../private.png"; },
  value => { value.objectAssets[Object.keys(value.objectAssets)[0]].maskAsset = "assets//mask.png"; },
  value => { value.materials[0].textureAsset = "assets/texture.svg"; },
  value => { value.materials[0].textureAsset = "assets/texture.webp?redirect=1"; },
  value => { value.objects["module-01"].benefits = {}; },
  value => { value.objectAssets["module-01"] = null; },
  value => { value.initialState.entities = []; },
  value => { value.initialState.services = null; },
  value => { value.moduleDimensions["module-01"].width = null; }
]) {
  const invalid = structuredClone(buyerPayload);
  corrupt(invalid.displaySettings);
  assert.throws(() => buyerProjection.consume(invalid), /invalid published buyer payload/);
}

for (const corrupt of [
  rules => { rules.schemaVersion = "unknown"; },
  rules => { delete rules.roles.itemBase; },
  rules => { rules.roles.itemBase["module-01"] = { type: "amount", cents: -1 }; },
  rules => { rules.roles.itemBase["module-01"] = { type: "percentage", bps: 1, basis: "eligible-module-base" }; },
  rules => { rules.roles.itemBase["module-01"] = { type: "amount", cents: 1, internalNote: "private" }; },
  rules => { rules.allocation.handleFrontTotal = 0; }
]) {
  const invalid = structuredClone(buyerPayload);
  corrupt(invalid.pricingRules);
  assert.throws(() => buyerProjection.consume(invalid), /invalid published buyer payload/,
    "invalid typed prices must be rejected before the consumer changes state");
}
const zeroPrice = structuredClone(buyerPayload);
zeroPrice.pricingRules.roles.itemBase["module-01"] = { type: "amount", cents: 0 };
const consumedPrice = buyerProjection.consume(zeroPrice).pricingRules;
assert.equal(consumedPrice.roles.itemBase["module-01"].cents, 0, "explicit zero remains valid");
assert.notEqual(consumedPrice.roles.itemBase, zeroPrice.pricingRules.roles.itemBase,
  "the consumer receives an independent normalized price contract");

// A valid typed amount adjustment is not projectable through v3 but must
// still reach the buyer without coercion to basis points.
const amountCandidate = structuredClone(v5);
const amountId = Object.keys(amountCandidate.pricing.roles.frontFinishAdjustment)[0];
assert(amountId);
amountCandidate.pricing.roles.frontFinishAdjustment[amountId] = { type: "amount", cents: 1234 };
assert.deepEqual(administrationV5.validate(amountCandidate, configuration, catalog, priceBook, scene), []);
const amountPrepared = prepare(amountCandidate, runtime);
assert.deepEqual(amountPrepared.pricingRules.roles.frontFinishAdjustment[amountId],
  { type: "amount", cents: 1234 });

// Incompatible schemas/policies/components must be rejected instead of
// regenerated from static v3 defaults.
assert.throws(() => prepare({ schemaVersion: "ConfiguratorAdministration2D 4.0", stages: [] }, runtime),
  /unsupported published buyer configuration schema/);
assert.throws(() => prepare({ ...v5, presentationPolicy: null }, runtime));
const badComponent = structuredClone(v5);
badComponent.stages[0].groups[0].sections[0].component = "unknown-renderer";
assert.throws(() => prepare(badComponent, runtime));

const mismatchedView = structuredClone(v5);
mismatchedView.presentationPolicy.stageViews.modules.views[0].component = "toggle-list";
assert.throws(() => prepare(mismatchedView, runtime), /view component behavior mismatch/,
  "a published view cannot change the behavior of its source section");
assert.throws(() => buyerProjection.project(mismatchedView, runtime), /view component behavior mismatch/,
  "the Buyer projection rejects the mismatched authored policy");

const invalidViewRole = structuredClone(v5);
invalidViewRole.presentationPolicy.stageViews.modules.views[1].role = "primary";
assert.throws(() => prepare(invalidViewRole, runtime), /Modules requires one primary and one companion/,
  "invalid Modules view ownership cannot reach the Buyer");
assert.throws(() => buyerProjection.project(invalidViewRole, runtime), /Modules requires one primary and one companion/);

const brokenHierarchy = structuredClone(v5);
brokenHierarchy.stages[0].groups[0].sections[0].itemIds = [];
assert.throws(() => prepare(brokenHierarchy, runtime));

const boundaryInput = structuredClone(v5);
boundaryInput.revision = 97;
const internalObjectId = Object.keys(boundaryInput.objects)[0];
const internalAssetId = Object.keys(boundaryInput.objectAssets)[0];
assert(internalObjectId && internalAssetId);
boundaryInput.objects[internalObjectId].adminOnlyNotes = ["not for buyer"];
boundaryInput.objectAssets[internalAssetId].privateStoragePath = "/internal/storage/key";
const policyEntry = Object.entries(boundaryInput.presentationPolicy.stageViews)
  .flatMap(([stageId, stagePolicy]) => (stagePolicy.views || []).map((view) => ({ stageId, view })))[0];
assert(policyEntry, "fixture has an authored presentation view");
policyEntry.view.adminOnlyNotes = ["internal"];
if (policyEntry.view.relation) policyEntry.view.relation.adminOwnerId = "internal-owner";
boundaryInput.presentationPolicy.scene.pip.adminOnlySettings = { audit: true };
boundaryInput.presentationPolicy.shell.bottomDock.adminOnlySettings = { audit: true };

const boundaryPrepared = prepare(boundaryInput, runtime);
assert.deepEqual(boundaryPrepared.source.objects[internalObjectId].adminOnlyNotes, ["not for buyer"],
  "the source fixture retains nested administrative fields before transport projection");
assert.equal(boundaryPrepared.source.objectAssets[internalAssetId].privateStoragePath, "/internal/storage/key",
  "the source fixture retains private asset metadata before transport projection");
assert.equal(boundaryPrepared.flow.source.revision, 97,
  "the internal normalized flow retains the administrative source revision");

const safePayload = buyerProjection.project(boundaryInput, runtime);
assert.equal(safePayload.flow.source.revision, null, "Buyer flow omits the internal source revision");
assert.equal(Object.hasOwn(safePayload.displaySettings.objects[internalObjectId], "adminOnlyNotes"), false,
  "Buyer object DTO filters unknown nested administration fields");
assert.equal(Object.hasOwn(safePayload.displaySettings.objectAssets[internalAssetId], "privateStoragePath"), false,
  "Buyer asset DTO filters private storage metadata");
const safePolicyView = safePayload.presentationPolicy.stageViews[policyEntry.stageId].views
  .find((view) => view.id === policyEntry.view.id);
assert(safePolicyView);
assert.equal(Object.hasOwn(safePolicyView, "adminOnlyNotes"), false,
  "Buyer presentation view filters unknown nested administration fields");
if (policyEntry.view.relation) {
  assert.equal(Object.hasOwn(safePolicyView.relation, "adminOwnerId"), false,
    "Buyer presentation relation filters unknown nested administration fields");
}
assert.equal(Object.hasOwn(safePayload.presentationPolicy.scene.pip, "adminOnlySettings"), false,
  "Buyer PiP policy filters unknown nested administration fields");
assert.equal(Object.hasOwn(safePayload.presentationPolicy.shell.bottomDock, "adminOnlySettings"), false,
  "Buyer dock policy filters unknown nested administration fields");
assert.equal(safePayload.displaySettings.objects[internalObjectId].title, boundaryInput.objects[internalObjectId].title,
  "Buyer projection preserves the authored object title");
assert.equal(safePayload.displaySettings.objectAssets[internalAssetId].imageAsset,
  boundaryInput.objectAssets[internalAssetId].imageAsset,
  "Buyer projection preserves the published asset reference");

// Authored native V5 rules must retain their full semantic contract at the
// Buyer allowlist boundary, without leaking arbitrary administrative metadata.
const ruleCandidate = structuredClone(v5);
const authoredDependency = { id: "buyer-fixture-dependency", dependentId: "module-03", requires: ["module-01", "module-02"] };
const authoredEvents = [
  { id: "buyer-fixture-width", triggerId: "module-04", when: "enabled", action: "set-dimension", targetId: "module-03", dimension: "width", valueMm: 1100 },
  { id: "buyer-fixture-height", triggerId: "module-04", when: "enabled", action: "set-dimension", targetId: "module-03", dimension: "height", valueMm: 780 },
  { id: "buyer-fixture-depth", triggerId: "module-04", when: "enabled", action: "set-dimension", targetId: "module-03", dimension: "depth", valueMm: 540 },
  { id: "buyer-fixture-state", triggerId: "move-stone", when: "enabled", action: "set-enabled", targetId: "module-02", enabled: true }
];
const legacyRuleCandidate = structuredClone(v3);
legacyRuleCandidate.events.push(...structuredClone(authoredEvents));
assert.deepEqual(configuration.validateConfiguratorSettings(legacyRuleCandidate, catalog, priceBook, scene), []);
const legacyRulesPayload = buyerProjection.project(legacyRuleCandidate, runtime);
assert.deepEqual(legacyRulesPayload.displaySettings.events.slice(-authoredEvents.length), authoredEvents,
  "legacy normalization and Buyer projection preserve authored dimension and state rules");
ruleCandidate.dependencies.push({ ...authoredDependency, adminOnlyNotes: ["fixture internal dependency note"] });
ruleCandidate.events.push(...authoredEvents.map(rule => ({ ...rule, adminOnlyNotes: ["fixture internal event note"] })));
assert.deepEqual(administrationV5.validate(ruleCandidate, configuration, catalog, priceBook, scene), []);
const rulesPayload = buyerProjection.project(ruleCandidate, runtime);
assert.deepEqual(rulesPayload.displaySettings.dependencies, [...v5.dependencies, authoredDependency],
  "Buyer dependency DTO preserves requirements and strips unknown metadata");
assert.deepEqual(rulesPayload.displaySettings.events, [...v5.events, ...authoredEvents],
  "Buyer event DTO preserves dimension, value, action, target and condition without exposing admin metadata");
const consumedRules = buyerProjection.consume(JSON.parse(JSON.stringify(rulesPayload))).displaySettings;
assert.deepEqual(consumedRules.dependencies, rulesPayload.displaySettings.dependencies);
assert.deepEqual(consumedRules.events, rulesPayload.displaySettings.events);
assert.equal(Object.hasOwn(consumedRules.events.find(rule => rule.action === "set-enabled"), "valueMm"), false);
assert.equal(Object.hasOwn(consumedRules.events.find(rule => rule.action === "set-depth"), "dimension"), false);
console.log("M2D_BUYER_RULE_DTO " + JSON.stringify({axes:["width","height","depth"],state:true,legacyDepth:true,dependency:true,unknownMetadataExcluded:true,wireRoundtrip:true}));

console.log("published buyer v3/v5 projection and allowlisted DTO contract: PASS");

for (const payload of [buyerProjection.project(v3, runtime), buyerProjection.project(v5, runtime)]) {
  assert.deepEqual(flow.validateSourceCoverage(payload.flow, payload.displaySettings), [],
    "published display metadata agrees with the normalized flow");
  for (const field of ["kind", "label", "enabled"]) {
    const altered = structuredClone(payload.displaySettings);
    const stage = altered.stages[0];
    stage[field] = field === "enabled" ? !stage[field] : "unexpected";
    assert(flow.validateSourceCoverage(payload.flow, altered).some((entry) => entry.code === "source-stage-metadata"),
      "conflicting display " + field + " must fail closed");
  }
  const reordered = structuredClone(payload.displaySettings);
  [reordered.stages[0], reordered.stages[1]] = [reordered.stages[1], reordered.stages[0]];
  assert(flow.validateSourceCoverage(payload.flow, reordered).some((entry) => entry.code === "source-stage-metadata"),
    "display order cannot override normalized flow order");
}
