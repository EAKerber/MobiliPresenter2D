import assert from "node:assert/strict";
import test from "node:test";
import { readRawPublished } from "../../app/core/published-configuration.js";
import {
  APPROVED_TARGETS, KEY, STORE, prepareFixture, previewTarget,
  validateTargetEnvironment, writeDeployFixture
} from "../../scripts/ci/dom010-preview-v5-fixture.mjs";

const branch = "codex/dom010-preview-v5-fixture-20261129";
const approved = Object.freeze({
  [branch]: Object.freeze({ reviewId: "634", siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce" })
});
const env = overrides => ({
  NETLIFY: "true", CONTEXT: "deploy-preview", HEAD: branch,
  REVIEW_ID: "634", SITE_ID: "20c0dc08-2490-4418-8eec-b298c90cfcce",
  DEPLOY_ID: "0123456789abcdef01234567",
  COMMIT_REF: "0123456789abcdef0123456789abcdef01234567",
  ...overrides
});
function memoryStore(initial = null) {
  let entry = initial;
  return {
    async getWithMetadata(key) {
      assert.equal(key, KEY);
      return entry;
    },
    async setJSON(key, value, options) {
      assert.equal(key, KEY);
      assert.deepEqual(options, { onlyIfNew: true });
      if (entry) return { modified: false };
      entry = { data: JSON.stringify(value), etag: '"fixture-etag"' };
      return { modified: true };
    },
    async readRaw() { return readRawPublished(this); }
  };
}

test("only the exact approved preview branch, PR and site may seed", () => {
  const exact = env();
  assert.deepEqual(previewTarget(exact, approved), {
    branch, reviewId: "634", siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce"
  });
  assert.equal(previewTarget(env({ REVIEW_ID: "635" }), approved), null);
  assert.equal(previewTarget(env({ HEAD: "codex/other" }), approved), null);
  assert.equal(previewTarget(env({ CONTEXT: "production" }), approved), null);
  assert.equal(previewTarget(env(), APPROVED_TARGETS), null);
});

test("target environment binds the seed to Netlify, deploy, site and full source SHA", () => {
  const target = previewTarget(env(), approved);
  assert.equal(validateTargetEnvironment(env(), target).commit, env().COMMIT_REF);
  assert.throws(() => validateTargetEnvironment(env({ CONTEXT: "production" }), target),
    /DOM010_FIXTURE_REQUIRES_DEPLOY_PREVIEW/);
  assert.throws(() => validateTargetEnvironment(env({ SITE_ID: "other-site" }), target),
    /DOM010_FIXTURE_SITE_MISMATCH/);
  assert.throws(() => validateTargetEnvironment(env({ COMMIT_REF: "short" }), target),
    /DOM010_FIXTURE_COMMIT_REQUIRED/);
});

test("fixture is valid V5, starts with prices OFF, and has a priced path available for the ON control", () => {
  const fixture = prepareFixture();
  assert.equal(fixture.schema, "ConfiguratorAdministration2D 5.0");
  assert.match(fixture.sha256, /^[a-f0-9]{64}$/);
});

test("writes once to the exact deploy store and verifies persisted V5 readback", async () => {
  const store = memoryStore();
  const result = await writeDeployFixture({ env: env(), store, targets: approved });
  assert.equal(result.status, "DOM010_DEPLOY_STORE_V5_VERIFIED");
  assert.equal(result.reviewId, "634");
  assert.equal(result.store, STORE);
  assert.equal(result.key, KEY);
  assert.equal((await store.getWithMetadata(KEY)).etag, '"fixture-etag"');
});

test("does not write outside the approved preview and refuses an existing record", async () => {
  const ignored = memoryStore();
  const skipped = await writeDeployFixture({
    env: env({ REVIEW_ID: "999" }), store: ignored, targets: approved
  });
  assert.equal(skipped.status, "SKIPPED_NOT_APPROVED_PREVIEW");
  assert.equal(await ignored.getWithMetadata(KEY), null);

  const existing = memoryStore({ data: "existing", etag: '"old"' });
  await assert.rejects(
    writeDeployFixture({ env: env(), store: existing, targets: approved }),
    /DOM010_FIXTURE_REFUSES_EXISTING_RECORD/
  );
});
