// Read-only attestation of the exact hosted preview. Never authenticates or writes.
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { TARGET, STORES, MARKER_SCHEMA, EXPIRED_CAMPAIGN } from "./v10-access-campaign-preview-fixture.mjs";

export function validateMarker(marker, commit, target = TARGET) {
  assert.match(String(commit || ""), /^[a-f0-9]{40}$/i, "V10_ATTEST_COMMIT_REQUIRED");
  assert.equal(marker?.status, "V10_DEPLOY_FIXTURE_VERIFIED", "V10_ATTEST_STATUS");
  assert.equal(marker.markerSchema, MARKER_SCHEMA, "V10_ATTEST_SCHEMA");
  for (const key of ["branch", "reviewId", "siteId"]) assert.equal(marker[key], target[key], "V10_ATTEST_" + key);
  assert.match(String(marker.deployId || ""), /^[a-f0-9]{20,32}$/i, "V10_ATTEST_DEPLOY_ID");
  assert.match(String(marker.commit || ""), /^[a-f0-9]{40}$/i, "V10_ATTEST_MARKER_COMMIT");
  assert.deepEqual(marker.stores, STORES, "V10_ATTEST_STORES");
  for (const key of ["configurationSha256", "campaignSha256"]) assert.match(String(marker[key] || ""), /^[a-f0-9]{64}$/, "V10_ATTEST_DIGEST");
  assert.equal(marker.initialLegacyPricePublication, false, "V10_ATTEST_LEGACY_PRICE");
  return marker.commit.toLowerCase() === commit.toLowerCase();
}

export function assertPublicProjection(value) {
  const forbidden = /cost|commission|bonus|margin|policy|token|identity|seller|client|pricing|pricebook|password|secret/i;
  function visit(node) {
    if (!node || typeof node !== "object") return;
    for (const [key, child] of Object.entries(node)) {
      assert.doesNotMatch(key, forbidden, "V10_ATTEST_PRIVATE_FIELD");
      visit(child);
    }
  }
  visit(value);
}

export async function attest({ commit, branch, reviewId, fetchImpl = fetch, timeoutMs = 600000, pause = sleep, target = TARGET, immutablePreviewUrl }) {
  assert.match(String(target.reviewId || ""), /^[1-9][0-9]*$/, "V10_ATTEST_REVIEW_REQUIRED");
  assert.equal(branch, target.branch, "V10_ATTEST_BRANCH");
  assert.equal(String(reviewId), target.reviewId, "V10_ATTEST_REVIEW");
  assert.match(String(commit || ""), /^[a-f0-9]{40}$/i, "V10_ATTEST_COMMIT_REQUIRED");
  if (immutablePreviewUrl !== undefined) assert.match(immutablePreviewUrl, /^https:\/\/[a-f0-9]{24}--mobilipresenter2d\.netlify\.app$/, "V10_ATTEST_IMMUTABLE_URL");
  const root = immutablePreviewUrl || `https://deploy-preview-${target.reviewId}--mobilipresenter2d.netlify.app`;
  const deadline = Date.now() + timeoutMs;
  let last = "not-requested";
  while (Date.now() < deadline) {
    let response;
    try { response = await fetchImpl(root + "/ci-validation/v10-preview-fixture.json", { cache: "no-store", signal: AbortSignal.timeout(10000) }); }
    catch { last = "fetch-error"; }
    if (response) {
      last = String(response.status);
      if (response.ok) {
        const marker = await response.json();
        if (validateMarker(marker, commit, target)) {
          if (immutablePreviewUrl) assert.equal(new URL(immutablePreviewUrl).hostname, marker.deployId + "--mobilipresenter2d.netlify.app", "V10_ATTEST_RESOLVED_DEPLOY");
          // Pin subsequent reads to the immutable deploy identified by the marker.
          const immutable = `https://${marker.deployId}--mobilipresenter2d.netlify.app`;
          async function read(path, status = 200) {
            const result = await fetchImpl(immutable + path, { cache: "no-store", signal: AbortSignal.timeout(10000) });
            assert.equal(result.status, status, "V10_ATTEST_PUBLIC_RESPONSE " + path);
            const data = await result.json(); assertPublicProjection(data); return data;
          }
          const pinned = await read("/ci-validation/v10-preview-fixture.json");
          assert.equal(validateMarker(pinned, commit, target), true, "V10_ATTEST_IMMUTABLE_COMMIT");
          assert.deepEqual(pinned, marker, "V10_ATTEST_IMMUTABLE_MARKER");
          const list = await read("/api/public-campaigns?q=" + encodeURIComponent("Campanha sintética"));
          assert.deepEqual(list.campaigns?.map(row => row.id).sort(), [...marker.campaignIds].sort(), "V10_ATTEST_CAMPAIGNS");
          assert.equal(list.campaigns.length, 2, "V10_ATTEST_TWO_CAMPAIGNS");
          const contexts = [];
          for (const row of list.campaigns) {
            assert.ok(row.contexts?.length, "V10_ATTEST_CONTEXT_REQUIRED");
            const query = new URLSearchParams({ campaignId: row.id, roomId: row.contexts[0].roomId });
            const context = await read("/api/public-campaigns?" + query);
            assert.equal(context.campaignId, row.id, "V10_ATTEST_CONTEXT_ID");
            assert.ok(context.modules?.some(module => Number.isSafeInteger(module.priceCents) && module.priceCents > 0), "V10_ATTEST_PRICE_REQUIRED");
            contexts.push(context);
          }
          const price = (context, id) => context.modules.find(module => module.id === id)?.priceCents;
          const shared = contexts[0].modules.find(module => Number.isSafeInteger(module.priceCents) && module.priceCents > 0
            && Number.isSafeInteger(price(contexts[1], module.id)));
          assert.ok(shared && price(contexts[1], shared.id) !== shared.priceCents, "V10_ATTEST_DISTINCT_PRICES");
          const expired = await read("/api/public-campaigns?" + new URLSearchParams(EXPIRED_CAMPAIGN), 404);
          assert.equal(expired.error, "context_unavailable", "V10_ATTEST_EXPIRED_CONTEXT");
          const invalid = await read("/api/public-campaigns?q=" + "x".repeat(161), 400);
          assert.equal(invalid.error, "query_too_long", "V10_ATTEST_INVALID_QUERY");
          return { status: "V10_HOSTED_ATTESTED", commit, deployId: marker.deployId, campaigns: contexts.length };
        }
        last = "stale-commit";
      }
    }
    await pause(10000);
  }
  throw new Error("V10_PREVIEW_ATTEST_TIMEOUT " + last);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  assert.ok(process.env.V10_IMMUTABLE_PREVIEW_URL, "V10_ATTEST_IMMUTABLE_URL_REQUIRED");
  console.log(JSON.stringify(await attest({ immutablePreviewUrl: process.env.V10_IMMUTABLE_PREVIEW_URL, commit: process.env.V10_SOURCE_SHA,
    branch: process.env.V10_SOURCE_BRANCH, reviewId: process.env.V10_REVIEW_ID })));
}
