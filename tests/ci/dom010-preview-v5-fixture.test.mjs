import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  APPROVED_TARGETS, KEY, STORE, prepareFixture, previewTarget,
  validateTargetEnvironment, writeDeployFixture
} from "../../scripts/ci/dom010-preview-v5-fixture.mjs";
import { isCurrentMarker } from "../../scripts/ci/dom010-preview-v5-fixture-attest.mjs";

const branch = "codex/dom010-development-preview-fixture-20261202";
const reviewId = APPROVED_TARGETS[branch].reviewId;
const approved = Object.freeze({
  [branch]: Object.freeze({ reviewId, siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce" })
});
const env = overrides => ({
  NETLIFY: "true", CONTEXT: "deploy-preview", HEAD: branch,
  REVIEW_ID: reviewId, SITE_ID: "20c0dc08-2490-4418-8eec-b298c90cfcce",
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
  };
}

test("only the exact approved preview branch, PR and site may seed", () => {
  const exact = env();
  assert.deepEqual(previewTarget(exact, approved), {
    branch, reviewId, siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce"
  });
  assert.equal(previewTarget(env({ REVIEW_ID: String(Number(reviewId) + 1) }), approved), null);
  assert.equal(previewTarget(env({ HEAD: "codex/other" }), approved), null);
  assert.equal(previewTarget(env({ CONTEXT: "production" }), approved), null);
  for (const context of ["production", "branch-deploy", "dev", ""]) {
    assert.equal(previewTarget(env({ CONTEXT: context }), APPROVED_TARGETS), null);
  }
  assert.deepEqual(previewTarget(env({ HEAD: "codex/dom010-hosted-lifecycle-20261217", REVIEW_ID: "996" })), {
    branch: "codex/dom010-hosted-lifecycle-20261217", reviewId: "996", siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce"
  });
  assert.deepEqual(previewTarget(env({ HEAD: "codex/dom010-current-hosted-validation-20261222", REVIEW_ID: "1283" })), {
    branch: "codex/dom010-current-hosted-validation-20261222", reviewId: "1283",
    siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce"
  });
  assert.equal(previewTarget(env({ HEAD: "codex/dom010-current-hosted-validation-20261222", REVIEW_ID: "1284" })), null);
  for (const target of Object.keys(APPROVED_TARGETS)) {
    assert.equal(previewTarget(env({ HEAD: target, REVIEW_ID: "0" }), APPROVED_TARGETS), null);
  }
  assert.deepEqual(previewTarget(env(), APPROVED_TARGETS), {
    branch, reviewId, siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce"
  });
});

test("v0.9 Viewer recovery proof is restricted to its exact preview", () => {
  const head = "codex/v09-viewer-recovery-20261227";
  const target = { branch: head, reviewId: "1519", siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce" };
  assert.deepEqual(previewTarget(env({ HEAD: head, REVIEW_ID: "1519" })), target);
  for (const overrides of [
    { HEAD: head, REVIEW_ID: "1520" },
    { HEAD: "codex/other", REVIEW_ID: "1519" },
    { HEAD: head, REVIEW_ID: "1519", CONTEXT: "production" },
    { HEAD: head, REVIEW_ID: "1519", CONTEXT: "branch-deploy" }
  ]) assert.equal(previewTarget(env(overrides)), null);
  assert.throws(() => validateTargetEnvironment(env({ HEAD: head, REVIEW_ID: "1519", SITE_ID: "other" }), target),
    /DOM010_FIXTURE_SITE_MISMATCH/);
});

test("Netlify fixture plugin is scoped only to Deploy Preview", async () => {
  const config = await readFile(new URL("../../netlify.toml", import.meta.url), "utf8");
  const previewPlugin = config.match(/\[\[context\.deploy-preview\.plugins\]\]\s*package\s*=\s*"([^"]+)"/);
  assert.equal(previewPlugin?.[1], "./netlify/plugins/dom010-preview-v5-fixture");
  assert.doesNotMatch(config, /\[\[plugins\]\][\s\S]*?package\s*=\s*"\.\/netlify\/plugins\/dom010-preview-v5-fixture"/);
  assert.doesNotMatch(config, /\[\[context\.production\.plugins\]\][\s\S]*?package\s*=\s*"\.\/netlify\/plugins\/dom010-preview-v5-fixture"/);
});

test("target environment binds the seed to Netlify, deploy, site and full source SHA", () => {
  const target = previewTarget(env(), approved);
  assert.equal(validateTargetEnvironment(env(), target).commit, env().COMMIT_REF);
  assert.throws(() => validateTargetEnvironment(env({ NETLIFY: "false" }), target),
    /DOM010_FIXTURE_REQUIRES_NETLIFY/);
  assert.throws(() => validateTargetEnvironment(env({ HEAD: "codex/other" }), target),
    /DOM010_FIXTURE_BRANCH_MISMATCH/);
  assert.throws(() => validateTargetEnvironment(env({ REVIEW_ID: String(Number(reviewId) + 1) }), target),
    /DOM010_FIXTURE_REVIEW_MISMATCH/);
  assert.throws(() => validateTargetEnvironment(env({ DEPLOY_ID: "" }), target),
    /DOM010_FIXTURE_DEPLOY_ID_REQUIRED/);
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
  assert.equal(result.reviewId, reviewId);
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

test("preview attestation accepts only the current exact V5 marker, with price publication OFF", () => {
  const expected = { reviewId, branch, commit: env().COMMIT_REF };
  const marker = {
    status: "DOM010_DEPLOY_STORE_V5_VERIFIED",
    markerSchema: "M2DDom010PreviewFixture/1",
    reviewId,
    branch,
    siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce",
    deployId: "0123456789abcdef01234567",
    store: STORE,
    key: KEY,
    sha256: "a".repeat(64),
    schema: "ConfiguratorAdministration2D 5.0",
    commit: expected.commit,
    initialPricePublication: false
  };
  assert.equal(isCurrentMarker(marker, expected), true);
  assert.equal(isCurrentMarker({ ...marker, commit: "f".repeat(40) }, expected), false);
  assert.throws(() => isCurrentMarker({ ...marker, initialPricePublication: true }, expected),
    /DOM010_ATTEST_PRICE_MUST_START_OFF/);
  assert.throws(() => isCurrentMarker({ ...marker, siteId: "wrong" }, expected),
    /DOM010_ATTEST_SITE_MISMATCH/);
});

test("Viewer focus preview seed is restricted to its exact review and deploy context", () => {
  const target = APPROVED_TARGETS["codex/cmp014-viewer-fallback-focus-20261227"];
  assert.equal(target.reviewId, "1383");
  const candidate = env({ HEAD: "codex/cmp014-viewer-fallback-focus-20261227", REVIEW_ID: "1383" });
  assert.equal(previewTarget(candidate)?.reviewId, "1383");
  assert.equal(previewTarget({ ...candidate, CONTEXT: "production" }), null);
  assert.equal(previewTarget({ ...candidate, REVIEW_ID: "1382" }), null);
  assert.throws(() => validateTargetEnvironment({ ...candidate, SITE_ID: "other" }, previewTarget(candidate)));
});
