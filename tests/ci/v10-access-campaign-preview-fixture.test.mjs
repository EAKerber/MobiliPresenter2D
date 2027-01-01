import assert from "node:assert/strict";
import test from "node:test";
import { TARGET, localTarget, isCandidate, validateEnvironment, writeV10Fixture } from "../../scripts/ci/v10-access-campaign-preview-fixture.mjs";
import { attest, validateMarker, assertPublicProjection } from "../../scripts/ci/v10-access-campaign-preview-attest.mjs";
import { EXPIRED_CAMPAIGN } from "../../scripts/ci/v10-access-campaign-preview-fixture.mjs";
import publication from "../../app/core/campaign-publication.js";
import publicCampaign from "../../app/core/campaign-public.js";

const target = localTarget("9999");
const env = overrides => ({ NETLIFY: "true", CONTEXT: "deploy-preview", HEAD: target.branch,
  REVIEW_ID: target.reviewId, SITE_ID: target.siteId, DEPLOY_ID: "a".repeat(24), COMMIT_REF: "b".repeat(40), ...overrides });
function store(initial = null) {
  let entry = initial, reads = 0, writes = 0;
  return { get reads() { return reads; }, get writes() { return writes; },
    async getWithMetadata(key) { assert.equal(key, "published"); reads++; return entry; },
    async setJSON(key, value, options) {
      assert.equal(key, "published"); assert.deepEqual(options, { onlyIfNew: true });
      if (entry) return { modified: false };
      writes++; entry = { data: JSON.stringify(value), etag: '"etag"' }; return { modified: true, etag: '"etag"' };
    } };
}

test("future target disabled until explicitly pinned, never matches wildcard", async () => {
  assert.ok(TARGET.reviewId === null || /^[1-9][0-9]*$/.test(TARGET.reviewId));
  assert.throws(() => localTarget("*"));
  if (TARGET.reviewId === null) assert.throws(() => validateEnvironment(env()), /REVIEW_REQUIRED/);
  else assert.throws(() => validateEnvironment(env({ HEAD: "other", REVIEW_ID: "1" })));
  assert.equal(isCandidate(env({ HEAD: "other" })), false);
  const configurationStore = store(), campaignStore = store();
  await assert.rejects(writeV10Fixture({ env: env({ HEAD: "other", REVIEW_ID: "1" }), configurationStore, campaignStore }));
  assert.equal(configurationStore.reads + campaignStore.reads, 0);
});

test("exact branch, review, site, context, deploy and commit required before any store access", async () => {
  assert.equal(isCandidate(env(), target), true);
  for (const override of [{ NETLIFY: "false" }, { CONTEXT: "production" }, { CONTEXT: "branch-deploy" },
    { HEAD: "other" }, { REVIEW_ID: "1700" }, { SITE_ID: "other" }, { DEPLOY_ID: "" }, { COMMIT_REF: "short" }]) {
    const configurationStore = store(), campaignStore = store();
    assert.throws(() => validateEnvironment(env(override), target));
    await assert.rejects(writeV10Fixture({ env: env(override), target, configurationStore, campaignStore }));
    assert.equal(configurationStore.reads + campaignStore.reads + configurationStore.writes + campaignStore.writes, 0);
  }
});

test("existing record in either deploy store prevents writes", async () => {
  for (const name of ["configuration", "campaign"]) {
    const present = { data: "{}", etag: '"existing"' };
    const configurationStore = store(name === "configuration" ? present : null);
    const campaignStore = store(name === "campaign" ? present : null);
    await assert.rejects(writeV10Fixture({ env: env(), target, configurationStore, campaignStore }), /REFUSES_EXISTING_RECORD/);
    assert.equal(configurationStore.writes + campaignStore.writes, 0);
  }
});

test("synthetic campaign readback and exact immutable attestation", async () => {
  const configurationStore = store(), campaignStore = store();
  const marker = await writeV10Fixture({ env: env(), target, configurationStore, campaignStore });
  assert.equal(configurationStore.writes, 1); assert.equal(campaignStore.writes, 1);
  assert.equal(validateMarker(marker, env().COMMIT_REF, target), true);
  assert.equal(validateMarker(marker, "c".repeat(40), target), false);
  for (const field of ["branch", "reviewId", "siteId"]) {
    assert.throws(() => validateMarker({ ...marker, [field]: "other" }, env().COMMIT_REF, target));
  }
  assert.throws(() => assertPublicProjection({ modules: [{ costCents: 10 }] }));
  const catalog = (await publication.readCampaignPublication(campaignStore)).value.catalog;
  const list = publicCampaign.projectPublicCampaigns(catalog, "Campanha sintética", "2027-01-15T12:00:00.000Z");
  assert.equal(catalog.campaigns.length, 3);
  assert.equal(list.campaigns.length, 2);
  assert.ok(!list.campaigns.some(row => row.id === EXPIRED_CAMPAIGN.campaignId));
  assert.equal(publicCampaign.publicCampaignContext(catalog, EXPIRED_CAMPAIGN, "2027-01-15T12:00:00.000Z").ok, false);
  const requests = [];
  async function fetchImpl(url) {
    requests.push(url);
    const parsed = new URL(url);
    const query = parsed.searchParams.get("q") || "";
    if (query.length > 160) return { ok: false, status: 400, async json() { return { error: "query_too_long" }; } };
    const value = parsed.pathname === "/ci-validation/v10-preview-fixture.json" ? marker
      : !parsed.searchParams.has("campaignId") ? publicCampaign.projectPublicCampaigns(catalog, query, "2027-01-15T12:00:00.000Z")
      : publicCampaign.publicCampaignContext(catalog, Object.fromEntries(parsed.searchParams), "2027-01-15T12:00:00.000Z");
    if (value.ok === false) return { ok: false, status: 404, async json() { return { error: "context_unavailable" }; } };
    return { ok: true, status: 200, async json() { return value; } };
  }
  const args = { commit: env().COMMIT_REF, branch: target.branch, reviewId: target.reviewId, target, fetchImpl };
  assert.equal((await attest(args)).status, "V10_HOSTED_ATTESTED");
  assert.ok(requests.slice(1).every(url => new URL(url).hostname.startsWith(marker.deployId + "--")));
  const immutablePreviewUrl = "https://" + marker.deployId + "--mobilipresenter2d.netlify.app";
  assert.equal((await attest({ ...args, immutablePreviewUrl })).status, "V10_HOSTED_ATTESTED");
  await assert.rejects(attest({ ...args, immutablePreviewUrl: "https://evil.example" }), /IMMUTABLE_URL/);
  await assert.rejects(attest({ ...args, immutablePreviewUrl: "https://" + "c".repeat(24) + "--mobilipresenter2d.netlify.app" }), /RESOLVED_DEPLOY/);

  await assert.rejects(attest({ ...args, reviewId: "1700" }), /ATTEST_REVIEW/);
  await assert.rejects(attest({ ...args, branch: "other" }), /ATTEST_BRANCH/);
  await assert.rejects(attest({ ...args, commit: "short" }), /ATTEST_COMMIT/);
});
