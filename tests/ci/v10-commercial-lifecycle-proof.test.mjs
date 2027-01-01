import test from "node:test";
import assert from "node:assert/strict";
import { TARGET, isCandidate, writeProof } from "../../scripts/ci/v10-commercial-lifecycle-proof.mjs";
import { attest, validateMarker } from "../../scripts/ci/v10-commercial-lifecycle-attest.mjs";

const target = { ...TARGET, reviewId: "9999" };
const env = overrides => ({ NETLIFY: "true", CONTEXT: "deploy-preview", HEAD: target.branch,
  REVIEW_ID: target.reviewId, SITE_ID: target.siteId, DEPLOY_ID: "a".repeat(24), COMMIT_REF: "b".repeat(40), ...overrides });
function memoryStore() {
  const rows = new Map(); let reads = 0, writes = 0;
  return { get reads() { return reads; }, get writes() { return writes; }, rows,
    async getWithMetadata(key) { reads++; const row = rows.get(key); return row ? { data: JSON.stringify(row.value), etag: row.etag } : null; },
    async setJSON(key, value, condition) {
      const current = rows.get(key);
      if (condition.onlyIfNew ? !!current : condition.onlyIfMatch !== current?.etag) return { modified: false };
      const etag = String(++writes); rows.set(key, { value: structuredClone(value), etag });
      return { modified: true, etag };
    } };
}

test("unbound target and mismatched deploys never open or write a store", async () => {
  const store = memoryStore();
  assert.equal(isCandidate(env(), { ...TARGET, reviewId: null }), false);
  assert.equal(isCandidate(env(), target), true);
  assert.equal(isCandidate(env({ HEAD: "other", REVIEW_ID: "1" }), target), false);
  await assert.rejects(writeProof({ env: env(), store, target: { ...TARGET, reviewId: null } }), /REVIEW_REQUIRED/);
  for (const change of [{ NETLIFY: "false" }, { CONTEXT: "production" }, { HEAD: "other" },
    { REVIEW_ID: "1" }, { SITE_ID: "other" }, { DEPLOY_ID: "" }, { COMMIT_REF: "short" }]) {
    await assert.rejects(writeProof({ env: env(change), store, target }));
  }
  assert.equal(store.reads + store.writes, 0);
});

test("existing records and uncertain writes fail without retries", async () => {
  const existing = memoryStore(); existing.rows.set("negotiations/neg-beta", { value: {}, etag: "x" });
  await assert.rejects(writeProof({ env: env(), store: existing, target }), /EXISTING_RECORD/);
  assert.equal(existing.writes, 0);
  const failing = memoryStore(); let attempts = 0;
  failing.setJSON = async () => { attempts++; throw Error("lost response"); };
  await assert.rejects(writeProof({ env: env(), store: failing, target }));
  assert.equal(attempts, 1);
});

test("synthetic campaign and sale races, retry, distinct campaigns and immutable contract", async () => {
  const store = memoryStore();
  const marker = await writeProof({ env: env(), store, target });
  assert.equal(store.rows.size, 4);
  assert.equal(validateMarker(marker, { commit: env().COMMIT_REF, deployId: env().DEPLOY_ID, target }), true);
  assert.throws(() => validateMarker({ ...marker, privateData: "no" }, { commit: env().COMMIT_REF, deployId: env().DEPLOY_ID, target }));
  const args = { url: "https://" + env().DEPLOY_ID + "--mobilipresenter2d.netlify.app", branch: target.branch,
    reviewId: target.reviewId, commit: env().COMMIT_REF, target, fetchImpl: async () => ({ status: 200, json: async () => marker }) };
  assert.equal((await attest(args)).status, "synthetic-deploy-storage-attested");
  await assert.rejects(attest({ ...args, commit: "c".repeat(40) }));
  await assert.rejects(attest({ ...args, url: "https://deploy-preview-9999--mobilipresenter2d.netlify.app" }));
});
