// Synthetic data for exactly one Deploy Preview. No identities, grants, clients,
// negotiations or production stores are created by this fixture.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { prepareFixture, writeDeployFixture } from "./dom010-preview-v5-fixture.mjs";
import campaign from "../../app/core/campaign-contract.js";
import publication from "../../app/core/campaign-publication.js";
import catalog from "../../app/data/catalog-data.js";

// Disabled until the future PR number is explicitly pinned in source.
export const TARGET = Object.freeze({ branch: "codex/v10-access-campaign-proof-20270101", reviewId: "1722",
  siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce" });
export function localTarget(reviewId) {
  assert.match(String(reviewId || ""), /^[1-9][0-9]*$/, "V10_FIXTURE_REVIEW_REQUIRED");
  return Object.freeze({ ...TARGET, reviewId: String(reviewId) });
}
export const EXPIRED_CAMPAIGN = Object.freeze({ campaignId: "v10-synthetic-expired", roomId: "room-2" });
export const MARKER_SCHEMA = "M2DV10AccessCampaignPreviewFixture/1";
export const STORES = Object.freeze({ configuration: "configurator-settings", campaigns: "campaign-catalog-v1" });
const sha256 = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

// The plugin runs for all previews; only this branch or review can request a
// seed. A partial match is an error, never permission to seed a different site.
export function isCandidate(env, target = TARGET) {
  return (env?.HEAD || env?.BRANCH) === target.branch || (target.reviewId !== null && String(env?.REVIEW_ID || "") === target.reviewId);
}
export function validateEnvironment(env, target = TARGET) {
  assert.match(String(target.reviewId || ""), /^[1-9][0-9]*$/, "V10_FIXTURE_REVIEW_REQUIRED");
  assert.equal(env?.NETLIFY, "true", "V10_FIXTURE_REQUIRES_NETLIFY");
  assert.equal(env.CONTEXT, "deploy-preview", "V10_FIXTURE_REQUIRES_PREVIEW");
  assert.equal(env.HEAD || env.BRANCH, target.branch, "V10_FIXTURE_BRANCH_MISMATCH");
  assert.equal(String(env.REVIEW_ID || ""), target.reviewId, "V10_FIXTURE_REVIEW_MISMATCH");
  assert.equal(env.SITE_ID || env.NETLIFY_SITE_ID, target.siteId, "V10_FIXTURE_SITE_MISMATCH");
  assert.match(String(env.DEPLOY_ID || ""), /^[a-f0-9]{20,32}$/i, "V10_FIXTURE_DEPLOY_ID_REQUIRED");
  assert.match(String(env.COMMIT_REF || ""), /^[a-f0-9]{40}$/i, "V10_FIXTURE_COMMIT_REQUIRED");
  return Object.freeze({ ...target, deployId: env.DEPLOY_ID, commit: env.COMMIT_REF });
}

export function prepareCampaigns() {
  const pricing = prepareFixture().value.pricing;
  const modules = catalog.modules.map(module => ({ id: module.entityId, revision: 1, priceKey: module.entityId }));
  const ids = ["v10-synthetic-alpha", "v10-synthetic-beta", EXPIRED_CAMPAIGN.campaignId];
  const value = { schemaVersion: campaign.SCHEMA,
    campaigns: ids.map((id, index) => ({ id, revision: 1, name: "Campanha sintética " + (index + 1),
      timeZone: "America/Sao_Paulo", addresses: [{ id: "address-" + index, street: "Rua Sintética " + (index + 1),
        number: "1", city: "Cidade de teste", region: "SP", postalCode: "00000000" }],
      originalPeriod: { start: "2000-01-01", end: index === 2 ? "2001-12-31" : "2099-12-31" }, changes: [] })),
    developments: ids.map((campaignId, i) => ({ id: "development-" + i, campaignId, addressId: "address-" + i })),
    towers: ids.map((_, i) => ({ id: "tower-" + i, developmentId: "development-" + i })),
    floorPlans: ids.map((_, i) => ({ id: "floor-" + i, towerId: "tower-" + i })),
    rooms: ids.map((_, i) => ({ id: "room-" + i, floorPlanId: "floor-" + i })), units: [],
    collections: [{ id: "kitchen", revision: 1, sceneId: "kitchen-scene", sceneVersion: 1, modules }],
    priceBooks: ids.map((campaignId, i) => {
      const rules = structuredClone(pricing);
      if (i) for (const module of modules) {
        const base = rules.roles.itemBase[module.priceKey];
        if (base?.type === "amount") base.cents = Math.round(base.cents * 1.1);
      }
      return { campaignId, collectionId: "kitchen", collectionRevision: 1, revision: 1, pricing: rules,
        moduleRules: Object.fromEntries(modules.map(module => [module.id, { moduleRevision: 1,
          postCampaign: { enabled: true, cents: 1000, startsOn: null } }])) };
    }),
    bindings: ids.map((campaignId, i) => ({ campaignId, roomId: "room-" + i, unitId: null,
      collectionId: "kitchen", collectionRevision: 1, priceBookRevision: 1 })),
    disclosures: ids.map(campaignId => ({ campaignId, collectionId: "kitchen", collectionRevision: 1,
      enabled: true, approved: true, showPrices: true }))
  };
  assert.deepEqual(campaign.validateCatalog(value), [], "V10_FIXTURE_CAMPAIGNS_INVALID");
  return value;
}

export async function writeV10Fixture({ env, configurationStore, campaignStore, target = TARGET }) {
  const identity = validateEnvironment(env, target);
  for (const store of [configurationStore, campaignStore]) {
    assert.ok(store && typeof store.getWithMetadata === "function" && typeof store.setJSON === "function",
      "V10_FIXTURE_STORE_REQUIRED");
    assert.equal(await store.getWithMetadata("published", { type: "text", consistency: "strong" }), null,
      "V10_FIXTURE_REFUSES_EXISTING_RECORD");
  }
  const catalog = prepareCampaigns();
  const v5 = await writeDeployFixture({ env, store: configurationStore, targets: { [target.branch]: { reviewId: target.reviewId, siteId: target.siteId } } });
  assert.equal(v5.status, "DOM010_DEPLOY_STORE_V5_VERIFIED", "V10_FIXTURE_V5_WRITE_FAILED");
  // Synthetic fixture only, after the exact deploy target and empty stores were verified.
  const saved = await publication.publishCampaignCatalog({ actorId: "synthetic-fixture", store: campaignStore, expectedRevision: 0, catalog, disclosureApproved: true });
  assert.equal(saved.ok, true, "V10_FIXTURE_CAMPAIGN_WRITE_FAILED");
  const readback = await publication.readCampaignPublication(campaignStore);
  assert.equal(readback.kind, "valid", "V10_FIXTURE_CAMPAIGN_READBACK_INVALID");
  assert.equal(sha256(readback.value.catalog), sha256(catalog), "V10_FIXTURE_CAMPAIGN_DIGEST_MISMATCH");
  return Object.freeze({ status: "V10_DEPLOY_FIXTURE_VERIFIED", markerSchema: MARKER_SCHEMA, ...identity,
    stores: STORES, configurationSha256: v5.sha256, campaignSha256: sha256(catalog),
    campaignIds: catalog.campaigns.slice(0, 2).map(row => row.id), initialLegacyPricePublication: false });
}
