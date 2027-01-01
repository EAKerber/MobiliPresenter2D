// Read-only proof of a single immutable deploy. The CI caller must resolve the
// PR head and immutable preview URL with resolve-exact-netlify-preview.mjs.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { TARGET, MARKER } from "./v10-commercial-lifecycle-proof.mjs";

export function validateMarker(marker, { commit, deployId, target = TARGET }) {
  assert.match(String(target.reviewId || ""), /^[1-9][0-9]*$/, "LIFECYCLE_REVIEW_REQUIRED");
  assert.match(String(commit || ""), /^[a-f0-9]{40}$/i, "LIFECYCLE_COMMIT_REQUIRED");
  assert.match(String(deployId || ""), /^[a-f0-9]{24}$/i, "LIFECYCLE_DEPLOY_REQUIRED");
  assert.deepEqual(Object.keys(marker).sort(), ["schema", "branch", "reviewId", "siteId", "deployId", "commit", "checks", "scope"].sort());
  assert.equal(marker.schema, MARKER);
  for (const key of ["branch", "reviewId", "siteId"]) assert.equal(marker[key], target[key]);
  assert.equal(marker.commit, commit);
  assert.equal(marker.deployId, deployId);
  assert.equal(marker.scope, "synthetic-deploy-store-only");
  assert.deepEqual(marker.checks, { campaignCas: true, saleCas: true, saleRetry: true, twoCampaigns: true,
    periodRevision: true, missingBinding: true, newProposal: true, immutableContract: true });
  return true;
}

export async function attest({ url, branch, reviewId, commit, target = TARGET, fetchImpl = fetch }) {
  assert.equal(branch, target.branch);
  assert.equal(String(reviewId), target.reviewId);
  assert.match(url, /^https:\/\/([a-f0-9]{24})--mobilipresenter2d\.netlify\.app$/);
  const deployId = new URL(url).hostname.split("--")[0];
  const response = await fetchImpl(url + "/ci-validation/v10-commercial-lifecycle-proof.json", {
    cache: "no-store", signal: AbortSignal.timeout(10000)
  });
  assert.equal(response.status, 200);
  validateMarker(await response.json(), { commit, deployId, target });
  return { status: "synthetic-deploy-storage-attested", commit, deployId };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(JSON.stringify(await attest({ url: process.env.V10_IMMUTABLE_PREVIEW_URL,
    branch: process.env.V10_SOURCE_BRANCH, reviewId: process.env.V10_REVIEW_ID, commit: process.env.V10_SOURCE_SHA })));
}
