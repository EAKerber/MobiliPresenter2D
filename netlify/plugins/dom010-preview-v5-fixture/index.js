// Writes only to one exact Deploy Preview's deploy-scoped store.
export async function onPostBuild({ constants }) {
  const fixture = await import("../../../scripts/ci/dom010-preview-v5-fixture.mjs");
  const env = {
    ...process.env,
    SITE_ID: constants.SITE_ID || process.env.SITE_ID || process.env.NETLIFY_SITE_ID
  };
  const target = fixture.previewTarget(env);
  if (!target) {
    console.log("DOM010_PREVIEW_FIXTURE_SKIPPED_OUTSIDE_APPROVED_TARGET");
    return;
  }
  if (constants.IS_LOCAL) throw new Error("DOM010_PREVIEW_FIXTURE_CANNOT_RUN_LOCALLY");
  fixture.validateTargetEnvironment(env, target);
  if (!constants.PUBLISH_DIR) throw new Error("DOM010_PREVIEW_FIXTURE_PUBLISH_DIR_REQUIRED");

  const { getDeployStore } = await import("@netlify/blobs");
  const store = getDeployStore({ name: fixture.STORE, consistency: "strong" });
  const result = await fixture.writeDeployFixture({ env, store });
  if (result.status !== "DOM010_DEPLOY_STORE_V5_VERIFIED") {
    throw new Error("DOM010_PREVIEW_FIXTURE_READBACK_FAILED");
  }

  const { mkdir, writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const directory = join(constants.PUBLISH_DIR, "ci-validation");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "dom010-v5-fixture.json"), JSON.stringify(result, null, 2) + "\n", {
    encoding: "utf8", mode: 0o644
  });
  console.log("DOM010_PREVIEW_FIXTURE_VERIFIED " + JSON.stringify({
    reviewId: result.reviewId, branch: result.branch, commit: result.commit,
    deployId: result.deployId, schema: result.schema, sha256: result.sha256
  }));
}
