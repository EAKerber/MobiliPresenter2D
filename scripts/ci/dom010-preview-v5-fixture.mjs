// DOM-010: isolated, synthetic V5 seed for one explicitly approved Deploy Preview.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import configuration from "../../app/core/configuration.js";
import administrationV5 from "../../app/core/administration-v5.js";
import publishedReader from "../../app/core/published-configuration.js";
import publicModules from "../../app/core/public-module-projection.js";
import flow from "../../app/core/flow-model.js";
import hierarchyDefaults from "../../app/data/hierarchy-defaults.js";
import defaults from "../../app/data/configurator-settings.js";
import catalog from "../../app/data/catalog-data.js";
import priceBook from "../../app/data/mock-price-book.js";
import scene from "../../app/data/scene-data.js";

export const STORE = "configurator-settings";
export const KEY = "published";
export const MARKER_SCHEMA = "M2DDom010PreviewFixture/1";
export const APPROVED_TARGETS = Object.freeze({
  "codex/config-loading-hosted-20261230": Object.freeze({
    reviewId: "1641",
    siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce"
  }),
  "codex/cmp014-viewer-fallback-focus-20261227": Object.freeze({
    reviewId: "1383",
    siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce"
  }),
  "codex/dom010-current-hosted-validation-20261222": Object.freeze({
    reviewId: "1283",
    siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce"
  }),
  "codex/dom010-hosted-lifecycle-20261217": Object.freeze({
    reviewId: "996",
    siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce"
  }),
  "codex/dom010-development-preview-fixture-20261202": Object.freeze({
    reviewId: "798",
    siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce"
  })
});

const sha256 = value => createHash("sha256").update(value).digest("hex");

export function previewTarget(env, targets = APPROVED_TARGETS) {
  if (env?.CONTEXT !== "deploy-preview") return null;
  const branch = env.HEAD || env.BRANCH;
  const expected = targets[branch];
  if (!expected || !/^[1-9][0-9]*$/.test(String(expected.reviewId))) return null;
  if (String(env.REVIEW_ID || "") !== String(expected.reviewId)) return null;
  return { branch, reviewId: String(expected.reviewId), siteId: expected.siteId };
}

export function validateTargetEnvironment(env, target) {
  assert.ok(target, "DOM010_FIXTURE_TARGET_NOT_APPROVED");
  assert.equal(env.NETLIFY, "true", "DOM010_FIXTURE_REQUIRES_NETLIFY");
  assert.equal(env.CONTEXT, "deploy-preview", "DOM010_FIXTURE_REQUIRES_DEPLOY_PREVIEW");
  assert.equal(env.HEAD || env.BRANCH, target.branch, "DOM010_FIXTURE_BRANCH_MISMATCH");
  assert.equal(String(env.REVIEW_ID || ""), target.reviewId, "DOM010_FIXTURE_REVIEW_MISMATCH");
  assert.equal(env.SITE_ID || env.NETLIFY_SITE_ID, target.siteId, "DOM010_FIXTURE_SITE_MISMATCH");
  assert.match(String(env.DEPLOY_ID || ""), /^[a-f0-9]{20,32}$/i, "DOM010_FIXTURE_DEPLOY_ID_REQUIRED");
  assert.match(String(env.COMMIT_REF || ""), /^[a-f0-9]{40}$/i, "DOM010_FIXTURE_COMMIT_REQUIRED");
  return Object.freeze({
    branch: target.branch, reviewId: target.reviewId,
    siteId: target.siteId, deployId: env.DEPLOY_ID, commit: env.COMMIT_REF
  });
}

export function prepareFixture() {
  const source = configuration.createDefaultAdministration(defaults, catalog, priceBook, scene);
  const normalized = configuration.normalizeConfiguratorSettings(source, catalog, priceBook, scene);
  const upgraded = administrationV5.upgrade(
    normalized, configuration, flow, catalog, priceBook, scene, hierarchyDefaults
  );
  const value = administrationV5.normalize({
    ...upgraded, viewerPricePublication: { enabled: false }
  });
  const errors = administrationV5.validate(value, configuration, catalog, priceBook, scene);
  assert.deepEqual(errors, [], "DOM010_FIXTURE_V5_VALIDATION_FAILED");

  const off = publicModules.project(value, catalog, scene);
  assert.equal(off.schemaVersion, publicModules.SCHEMA, "DOM010_FIXTURE_MUST_START_UNPRICED");
  assert.ok(off.modules.every(module => !Object.hasOwn(module, "basePriceCents")),
    "DOM010_FIXTURE_OFF_PROJECTION_CONTAINS_PRICE");

  const enabled = administrationV5.normalize({
    ...value, viewerPricePublication: { enabled: true }
  });
  const on = publicModules.project(enabled, catalog, scene);
  assert.equal(on.schemaVersion, publicModules.PRICED_SCHEMA, "DOM010_FIXTURE_PRICE_PROJECTION_MISSING");
  assert.ok(on.modules.some(module => Number.isSafeInteger(module.basePriceCents) && module.basePriceCents > 0),
    "DOM010_FIXTURE_HAS_NO_POSITIVE_BASE_PRICE");

  const bytes = JSON.stringify(value);
  assert.ok(Buffer.byteLength(bytes, "utf8") < 65536, "DOM010_FIXTURE_TOO_LARGE");
  return Object.freeze({ value, sha256: sha256(bytes), schema: value.schemaVersion });
}

export async function writeDeployFixture({ env, store, targets = APPROVED_TARGETS }) {
  const target = previewTarget(env, targets);
  if (!target) return Object.freeze({ status: "SKIPPED_NOT_APPROVED_PREVIEW" });
  const identity = validateTargetEnvironment(env, target);
  assert.ok(store && typeof store.getWithMetadata === "function" && typeof store.setJSON === "function",
    "DOM010_FIXTURE_STORE_REQUIRED");

  const before = await store.getWithMetadata(KEY, { type: "text", consistency: "strong" });
  assert.equal(before, null, "DOM010_FIXTURE_REFUSES_EXISTING_RECORD");

  const fixture = prepareFixture();
  const write = await store.setJSON(KEY, fixture.value, { onlyIfNew: true });
  assert.equal(write?.modified, true, "DOM010_FIXTURE_CONDITIONAL_WRITE_FAILED");

  const raw = await publishedReader.readRawPublished(store);
  const inspected = publishedReader.inspectPublishedRaw(raw, {
    configuration, administrationV5, catalog, priceBook, scene
  });
  assert.equal(inspected.kind, "valid", "DOM010_FIXTURE_READBACK_INVALID");
  assert.equal(inspected.schema, administrationV5.SCHEMA, "DOM010_FIXTURE_READBACK_NOT_V5");
  assert.equal(sha256(JSON.stringify(raw.value)), fixture.sha256, "DOM010_FIXTURE_READBACK_DIGEST_MISMATCH");
  assert.equal(raw.value.viewerPricePublication?.enabled, false, "DOM010_FIXTURE_READBACK_NOT_OFF");

  return Object.freeze({
    status: "DOM010_DEPLOY_STORE_V5_VERIFIED",
    markerSchema: MARKER_SCHEMA,
    ...identity,
    store: STORE, key: KEY, sha256: fixture.sha256, schema: fixture.schema,
    initialPricePublication: false
  });
}
