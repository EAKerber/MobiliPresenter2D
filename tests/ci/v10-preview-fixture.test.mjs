import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { TARGET, STORES, MARKER_SCHEMA, isCandidate, validateEnvironment, prepareCampaigns,
  writeV10Fixture } from "../../scripts/ci/v10-preview-fixture.mjs";
import { prepareFixture } from "../../scripts/ci/dom010-preview-v5-fixture.mjs";
import publication from "../../app/core/campaign-publication.js";
import publicCampaign from "../../app/core/campaign-public.js";
import resolver from "../../app/core/campaign-configuration-resolver.js";
import scene from "../../app/data/scene-data.js";
import { attest, validateMarker, assertPublicProjection } from "../../scripts/ci/v10-preview-fixture-attest.mjs";

const env = overrides => ({ NETLIFY: "true", CONTEXT: "deploy-preview", HEAD: TARGET.branch,
  REVIEW_ID: TARGET.reviewId, SITE_ID: TARGET.siteId, DEPLOY_ID: "0123456789abcdef01234567",
  COMMIT_REF: "0123456789abcdef0123456789abcdef01234567", ...overrides });
function memoryStore(initial = null) {
  let entry = initial, writes = 0, reads = 0;
  return {
    get writes() { return writes; }, get reads() { return reads; },
    async getWithMetadata(key) { assert.equal(key, "published"); reads++; return entry; },
    async setJSON(key, value, options) {
      assert.equal(key, "published"); assert.deepEqual(options, { onlyIfNew: true });
      if (entry) return { modified: false };
      writes++; entry = { data: JSON.stringify(value), etag: '"etag"' };
      return { modified: true, etag: '"etag"' };
    }
  };
}

test("only the exact preview can write; mismatches never touch either store", async () => {
  assert.equal(isCandidate(env()), true);
  assert.equal(isCandidate(env({ HEAD: "another", REVIEW_ID: "12" })), false);
  for (const overrides of [{ NETLIFY: "false" }, { CONTEXT: "production" }, { CONTEXT: "branch-deploy" },
    { HEAD: "another" }, { REVIEW_ID: "1701" }, { SITE_ID: "another" }, { DEPLOY_ID: "" }, { COMMIT_REF: "short" }]) {
    const configurationStore = memoryStore(), campaignStore = memoryStore();
    assert.throws(() => validateEnvironment(env(overrides)));
    await assert.rejects(writeV10Fixture({ env: env(overrides), configurationStore, campaignStore }));
    assert.equal(configurationStore.reads + campaignStore.reads, 0);
    assert.equal(configurationStore.writes + campaignStore.writes, 0);
  }
});

test("existing records in either store prevent all writes", async () => {
  for (const existing of ["configuration", "campaigns"]) {
    const present = { data: "{}", etag: '"existing"' };
    const configurationStore = memoryStore(existing === "configuration" ? present : null);
    const campaignStore = memoryStore(existing === "campaigns" ? present : null);
    await assert.rejects(writeV10Fixture({ env: env(), configurationStore, campaignStore }), /REFUSES_EXISTING_RECORD/);
    assert.equal(configurationStore.writes + campaignStore.writes, 0);
  }
});

test("synthetic V5 and two campaign prices survive readback and resolve through real consumers", async () => {
  const configurationStore = memoryStore(), campaignStore = memoryStore();
  const marker = await writeV10Fixture({ env: env(), configurationStore, campaignStore });
  assert.equal(marker.status, "V10_DEPLOY_FIXTURE_VERIFIED");
  assert.equal(marker.markerSchema, MARKER_SCHEMA);
  assert.equal(marker.commit, env().COMMIT_REF);
  assert.deepEqual(marker.stores, STORES);
  assert.equal(configurationStore.writes, 1); assert.equal(campaignStore.writes, 1);
  const loaded = await publication.readCampaignPublication(campaignStore);
  assert.equal(loaded.kind, "valid");
  const catalog = loaded.value.catalog;
  const list = publicCampaign.projectPublicCampaigns(catalog, "Campanha sintética");
  assert.equal(list.campaigns.length, 2);
  const selections = list.campaigns.map(c => ({ campaignId: c.id, roomId: c.contexts[0].roomId, unitId: null }));
  const at = "2027-01-15T12:00:00.000Z";
  const projections = selections.map(selection => publicCampaign.publicCampaignContext(catalog, selection, at));
  assert.ok(projections.every(p => p.ok && p.modules.some(m => m.priceCents > 0)));
  assert.notEqual(projections[0].modules[0].priceCents, projections[1].modules[0].priceCents);
  const published = prepareFixture().value;
  const state = { schemaVersion: "ViewerState2D 2.2",
    visibilityByEntity: Object.fromEntries(scene.entities.map(e => [e.id, scene.defaultConfiguration.visible.includes(e.id)])),
    globalSelections: { finishId: published.initialState.finishId, handleId: "none", stonePackageId: "stone-existing", serviceIds: [] },
    localSelections: { finishByEntityId: {} } };
  const estimate = resolver.resolveConfiguration({ campaignCatalog: catalog, selection: selections[0], at, state, published });
  assert.equal(estimate.ok, true, JSON.stringify(estimate));
  assert.equal(estimate.estimate.status, "estimate");
  assert.ok(estimate.estimate.totalCents > 0);
  await assert.rejects(writeV10Fixture({ env: env(), configurationStore, campaignStore }), /REFUSES_EXISTING_RECORD/);
});

test("plugin is limited to deploy previews and uses deploy-scoped stores only", async () => {
  const toml = await readFile(new URL("../../netlify.toml", import.meta.url), "utf8");
  const plugin = await readFile(new URL("../../netlify/plugins/v10-preview-fixture/index.js", import.meta.url), "utf8");
  assert.match(toml, /\[\[context\.deploy-preview\.plugins\]\]\s*package\s*=\s*"\.\/netlify\/plugins\/v10-preview-fixture"/);
  assert.doesNotMatch(toml, /\[\[context\.production\.plugins\]\]\s*package\s*=\s*"\.\/netlify\/plugins\/v10-preview-fixture"/);
  assert.match(plugin, /getDeployStore/);
  assert.doesNotMatch(plugin, /\bgetStore\b/);
});

test("hosted attestation pins the exact SHA and immutable deploy and rejects private fields", async () => {
  const configurationStore = memoryStore(), campaignStore = memoryStore();
  const marker = await writeV10Fixture({ env: env(), configurationStore, campaignStore });
  assert.equal(validateMarker(marker, env().COMMIT_REF), true);
  assert.equal(validateMarker(marker, "f".repeat(40)), false);
  assert.throws(() => validateMarker({ ...marker, branch: "other" }, env().COMMIT_REF));
  assert.throws(() => assertPublicProjection({ modules: [{ costCents: 123 }] }));
  const catalog = (await publication.readCampaignPublication(campaignStore)).value.catalog;
  const requests = [];
  async function fetchImpl(url) {
    requests.push(url);
    const parsed = new URL(url);
    let value;
    if (parsed.pathname === "/ci-validation/v10-preview-fixture.json") value = marker;
    else if (!parsed.searchParams.has("campaignId")) value = publicCampaign.projectPublicCampaigns(catalog);
    else value = publicCampaign.publicCampaignContext(catalog, Object.fromEntries(parsed.searchParams), "2027-01-15T12:00:00.000Z");
    return { ok: true, status: 200, async json() { return value; } };
  }
  const result = await attest({ commit: env().COMMIT_REF, branch: TARGET.branch, reviewId: TARGET.reviewId, fetchImpl });
  assert.equal(result.status, "V10_HOSTED_ATTESTED");
  assert.equal(requests.length, 5);
  assert.ok(requests.slice(1).every(url => new URL(url).hostname.startsWith(marker.deployId + "--")));
  await assert.rejects(attest({ commit: env().COMMIT_REF, branch: "other", reviewId: TARGET.reviewId,
    fetchImpl: () => { throw Error("must not fetch"); } }), /V10_ATTEST_BRANCH/);
});
