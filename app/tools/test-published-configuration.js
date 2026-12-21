"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const reader = require("../core/published-configuration.js");
const configuration = require("../core/configuration.js");
const administrationV5 = require("../core/administration-v5.js");
const flow = require("../core/flow-model.js");
const defaults = require("../data/configurator-settings.js");
const hierarchyDefaults = require("../data/hierarchy-defaults.js");
const scene = require("../data/scene-data.js");
const catalog = require("../data/catalog-data.js");
const priceBook = require("../data/mock-price-book.js");
const publicModuleProjection = require("../core/public-module-projection.js");
const buyerProjection = require("../core/published-buyer-projection.js");
const pricingContract = require("../core/pricing-contract.js");
const defaultPresentationPolicy = require("../data/presentation-policy-defaults.js");

const dependencies = { configuration, administrationV5, catalog, priceBook, scene };
const v3 = configuration.createDefaultAdministration(defaults, catalog, priceBook, scene);
const v5 = administrationV5.upgrade(v3, configuration, flow, catalog, priceBook, scene, hierarchyDefaults);
const etag = '"original-etag"';
const store = (data, expectedEtag = etag) => ({
  async getWithMetadata(key, options) {
    assert.equal(key, "published");
    assert.deepEqual(options, { type: "text", consistency: "strong" });
    return data === null ? null : { data, etag: expectedEtag, metadata: {} };
  }
});

async function run() {
  assert.equal(scene.schemaVersion, "Scene2D 1.0");
  assert.deepEqual(administrationV5.validate(v5, configuration, catalog, priceBook, scene), []);
  const rawV3 = await reader.readRawPublished(store(JSON.stringify(v3)));
  assert.equal(rawV3.kind, "stored");
  assert.equal(rawV3.etag, etag);
  const inspectedV3 = reader.inspectPublishedRaw(rawV3, dependencies);
  assert.equal(inspectedV3.kind, "valid");
  assert.equal(inspectedV3.schema, configuration.SCHEMA);
  assert.deepEqual(inspectedV3.value, configuration.normalizeConfiguratorSettings(v3, catalog, priceBook, scene));
  assert.equal(inspectedV3.rawValue, rawV3.value);

  const sparseV3Value = structuredClone(v3);
  delete sparseV3Value.objectAssets;
  const inspectedSparseV3 = reader.inspectPublishedRaw(
    await reader.readRawPublished(store(JSON.stringify(sparseV3Value))), dependencies
  );
  assert.equal(inspectedSparseV3.kind, "valid");
  assert.deepEqual(inspectedSparseV3.value.objectAssets, v3.objectAssets,
    "sparse V3 records recover scene-owned asset defaults during published reads");

  const partialV3Value = structuredClone(v3);
  partialV3Value.objectAssets = { "module-01": { imageAsset: "assets/partial-module-01.png" } };
  const inspectedPartialV3 = reader.inspectPublishedRaw(
    await reader.readRawPublished(store(JSON.stringify(partialV3Value))), dependencies
  );
  assert.equal(inspectedPartialV3.kind, "valid");
  assert.deepEqual(inspectedPartialV3.value.objectAssets["module-01"], {
    imageAsset: "assets/partial-module-01.png",
    detailImageAsset: v3.objectAssets["module-01"].detailImageAsset,
    maskAsset: v3.objectAssets["module-01"].maskAsset
  }, "partial per-object assets retain explicit values and fill omitted fields from the scene");
  assert.deepEqual(inspectedPartialV3.value.objectAssets["module-02"], v3.objectAssets["module-02"],
    "omitted per-object assets retain scene-derived defaults");

  const rawV5 = await reader.readRawPublished(store(JSON.stringify(v5)));
  const inspectedV5 = reader.inspectPublishedRaw(rawV5, dependencies);
  assert.equal(inspectedV5.kind, "valid", "a stored v5 must be recognized by its own validator");
  assert.equal(inspectedV5.schema, administrationV5.SCHEMA);
  assert.deepEqual(inspectedV5.value, administrationV5.normalize(v5));
  assert.equal(inspectedV5.rawValue, rawV5.value);

  const viewerInitial = Object.fromEntries(catalog.modules.map((item) => [item.entityId, false]));
  viewerInitial["module-01"] = true;
  const projectedSource = structuredClone(v5);
  projectedSource.initialState.entities["module-01"] = false;
  projectedSource.initialState.viewerEntities = viewerInitial;
  projectedSource.moduleDimensions["module-01"].width = 800.5;
  const sourceBeforeProjection = structuredClone(projectedSource);
  const projectionDependencies = { ...dependencies, flow, hierarchyDefaults, pricingContract, defaultPresentationPolicy };
  const buyerPayload = buyerProjection.project(projectedSource, projectionDependencies);
  assert.equal(buyerPayload.schemaVersion, buyerProjection.BUYER_SCHEMA);
  assert.equal(buyerPayload.flow.source.revision, null, "Buyer does not expose the administrative revision");
  assert.equal(buyerPayload.displaySettings.initialState.entities["module-01"], false,
    "Buyer keeps the independent configurator visibility");
  assert.deepEqual(buyerPayload.displaySettings.moduleDimensions["module-01"], projectedSource.moduleDimensions["module-01"]);
  assert.equal(Object.hasOwn(buyerPayload.displaySettings, "viewerPricePublication"), false);
  assert.equal(buyerProjection.project(v3, projectionDependencies).schemaVersion, buyerProjection.BUYER_SCHEMA,
    "legacy V3 is projected through the same Buyer boundary");
  assert.throws(() => buyerProjection.project({ ...projectedSource, presentationPolicy: null }, projectionDependencies),
    "invalid V5 cannot produce a Buyer DTO");
  const publicProjection = publicModuleProjection.project(projectedSource, catalog, scene);
  assert.equal(publicProjection.publicState.viewerEntities["module-01"], true, "public viewer reads its own initial visibility");
  assert.equal(Object.hasOwn(publicProjection.publicState, "entities"), false, "projection omits configurator visibility");
  assert.deepEqual(projectedSource, sourceBeforeProjection, "Buyer and Viewer projections do not mutate the authored V5");
  assert.deepEqual(publicProjection.modules.find((item) => item.id === "module-01").nominalDimensionsMm,
    { width: 800.5, height: catalog.modules[0].dimensions.nominalMm.height, depth: catalog.modules[0].dimensions.nominalMm.depth });

  assert.deepEqual(await reader.readRawPublished(store(null)), { kind: "missing" });
  assert.equal((await reader.readRawPublished(store("{broken"))).code, "invalid_stored_json");
  assert.equal((await reader.readRawPublished(store(JSON.stringify(v3), ""))).code, "invalid_blob_metadata");
  assert.equal(reader.inspectPublishedRaw(
    await reader.readRawPublished(store(JSON.stringify({ ...v3, schemaVersion: "ConfiguratorAdministration2D 6.0" }))),
    dependencies
  ).code, "unsupported_stored_schema");

  const invalidV5 = reader.inspectPublishedRaw(
    await reader.readRawPublished(store(JSON.stringify({ ...v5, presentationPolicy: null }))),
    dependencies
  );
  assert.equal(invalidV5.code, "invalid_v5", "invalid stored v5 must fail closed");
  const invalidV3 = reader.inspectPublishedRaw(
    await reader.readRawPublished(store(JSON.stringify({ ...v3, stages: [] }))),
    dependencies
  );
  assert.equal(invalidV3.code, "invalid_v3");

  const endpoint = fs.readFileSync(path.join(__dirname, "../../netlify/functions/configuration.mjs"), "utf8");
  assert.match(endpoint, /currentRead\.schema === administrationV5\.SCHEMA/, "legacy writes must not downgrade stored v5");
  assert.match(endpoint, /inspectPublishedRaw/, "the endpoint must dispatch on the stored schema");
  assert.match(fs.readFileSync(path.join(__dirname, "../core/published-configuration.js"), "utf8"), /getWithMetadata/, "raw reads must be backed by an ETag read");
  console.log("published configuration v3/v5 read: PASS");
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
