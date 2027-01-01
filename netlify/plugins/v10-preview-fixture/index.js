// This plugin can access deploy-scoped stores only. It never seeds identities.
export async function onPostBuild({ constants }) {

  const env = { ...process.env, SITE_ID: constants.SITE_ID || process.env.SITE_ID || process.env.NETLIFY_SITE_ID };
  const lifecycleTarget = await import("../../../scripts/ci/v10-commercial-lifecycle-target.mjs");
  if (lifecycleTarget.isCandidate(env)) {
    const { validateEnvironment } = await import("../../../scripts/ci/v10-access-campaign-preview-fixture.mjs");
    validateEnvironment(env, lifecycleTarget.TARGET);
    if (constants.IS_LOCAL || !constants.PUBLISH_DIR) throw new Error("LIFECYCLE_REQUIRES_HOSTED_PUBLISH_DIR");
    const lifecycle = await import("../../../scripts/ci/v10-commercial-lifecycle-proof.mjs");
    const { getDeployStore } = await import("@netlify/blobs");
    const marker = await lifecycle.writeProof({ env, store: getDeployStore({ name: lifecycle.STORE, consistency: "strong" }) });
    const { mkdir, writeFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    const directory = join(constants.PUBLISH_DIR, "ci-validation");
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "v10-commercial-lifecycle-proof.json"), JSON.stringify(marker, null, 2) + "\n", "utf8");
    return;
  }
  const future = await import("../../../scripts/ci/v10-access-campaign-preview-fixture.mjs");
  const fixture = future.isCandidate(env) ? future : await import("../../../scripts/ci/v10-preview-fixture.mjs");
  if (!fixture.isCandidate(env)) return;
  fixture.validateEnvironment(env);
  if (constants.IS_LOCAL || !constants.PUBLISH_DIR) throw new Error("V10_FIXTURE_REQUIRES_HOSTED_PUBLISH_DIR");
  const { getDeployStore } = await import("@netlify/blobs");
  const store = name => getDeployStore({ name, consistency: "strong" });
  const marker = await fixture.writeV10Fixture({ env, configurationStore: store(fixture.STORES.configuration),
    campaignStore: store(fixture.STORES.campaigns) });
  const { mkdir, writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const directory = join(constants.PUBLISH_DIR, "ci-validation");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "v10-preview-fixture.json"), JSON.stringify(marker, null, 2) + "\n", "utf8");
}
