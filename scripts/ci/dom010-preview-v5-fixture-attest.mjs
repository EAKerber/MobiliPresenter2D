import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SITE_ID = "20c0dc08-2490-4418-8eec-b298c90cfcce";
const PREVIEW_ROOT = "https://deploy-preview-";

export function isCurrentMarker(marker, expected) {
  assert.equal(marker?.status, "DOM010_DEPLOY_STORE_V5_VERIFIED", "DOM010_ATTEST_STATUS_MISMATCH");
  assert.equal(marker?.markerSchema, "M2DDom010PreviewFixture/1", "DOM010_ATTEST_SCHEMA_MISMATCH");
  assert.equal(String(marker?.reviewId || ""), String(expected.reviewId), "DOM010_ATTEST_REVIEW_MISMATCH");
  assert.equal(marker?.branch, expected.branch, "DOM010_ATTEST_BRANCH_MISMATCH");
  assert.equal(marker?.siteId, SITE_ID, "DOM010_ATTEST_SITE_MISMATCH");
  assert.equal(marker?.store, "configurator-settings", "DOM010_ATTEST_STORE_MISMATCH");
  assert.equal(marker?.key, "published", "DOM010_ATTEST_KEY_MISMATCH");
  assert.equal(marker?.schema, "ConfiguratorAdministration2D 5.0", "DOM010_ATTEST_V5_MISMATCH");
  assert.equal(marker?.initialPricePublication, false, "DOM010_ATTEST_PRICE_MUST_START_OFF");
  assert.match(String(marker?.deployId || ""), /^[a-f0-9]{20,32}$/i, "DOM010_ATTEST_DEPLOY_ID_INVALID");
  assert.match(String(marker?.sha256 || ""), /^[a-f0-9]{64}$/i, "DOM010_ATTEST_DIGEST_INVALID");
  assert.match(String(marker?.commit || ""), /^[a-f0-9]{40}$/i, "DOM010_ATTEST_COMMIT_INVALID");
  return marker.commit.toLowerCase() === expected.commit.toLowerCase();
}

export async function attestPreview({ reviewId, branch, commit, fetchImpl = fetch, timeoutMs = 600000 }) {
  assert.match(String(reviewId || ""), /^[1-9][0-9]*$/, "DOM010_ATTEST_REVIEW_REQUIRED");
  assert.match(String(commit || ""), /^[a-f0-9]{40}$/i, "DOM010_ATTEST_COMMIT_REQUIRED");
  assert.ok(branch, "DOM010_ATTEST_BRANCH_REQUIRED");
  const url = `${PREVIEW_ROOT}${reviewId}--mobilipresenter2d.netlify.app/ci-validation/dom010-v5-fixture.json`;
  const deadline = Date.now() + timeoutMs;
  let lastStatus = "not-yet-requested";
  while (Date.now() < deadline) {
    try {
      const response = await fetchImpl(url, { cache: "no-store", signal: AbortSignal.timeout(10000) });
      lastStatus = String(response.status);
      if (response.ok) {
        const marker = await response.json();
        if (isCurrentMarker(marker, { reviewId, branch, commit })) {
          console.log(JSON.stringify({ status: "DOM010_PREVIEW_MARKER_ATTESTED", url, ...marker }));
          return marker;
        }
        lastStatus = "stale-marker-commit";
      }
    } catch (error) {
      if (error?.message?.startsWith("DOM010_ATTEST_")) throw error;
      lastStatus = error?.name || "fetch-error";
    }
    await sleep(10000);
  }
  throw new Error(`DOM010_PREVIEW_MARKER_TIMEOUT reviewId=${reviewId} last=${lastStatus}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await attestPreview({
    reviewId: process.env.DOM010_REVIEW_ID,
    branch: process.env.DOM010_SOURCE_BRANCH,
    commit: process.env.DOM010_SOURCE_SHA
  });
}
