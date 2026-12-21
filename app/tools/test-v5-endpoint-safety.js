"use strict";

// Simulate the real Netlify endpoint in Node with injected stores and Identity.
// No live Netlify SDK, credentials, production URL or network calls are used.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const configuration = require("../core/configuration.js");
const administrationV5 = require("../core/administration-v5.js");
const publishedReader = require("../core/published-configuration.js");
const v5Migration = require("../core/v5-publication-migration.js");
const v5Inspection = require("../core/v5-publication-inspection.js");
const v5NormalSave = require("../core/v5-normal-save.js");
const flow = require("../core/flow-model.js");
const hierarchyDefaults = require("../data/hierarchy-defaults.js");
const legacyStageRepair = require("../core/legacy-stage-repair.js");
const publicationPreflight = require("./v5-publication-preflight.js");
const defaults = require("../data/configurator-settings.js");
const catalog = require("../data/catalog-data.js");
const priceBook = require("../data/mock-price-book.js");
const scene = require("../data/scene-data.js");

const legacyAdminFallback = configuration.createDefaultAdministration(defaults, catalog, priceBook, scene);
const v3 = configuration.normalizeConfiguratorSettings(
  configuration.createDefaultAdministration(defaults, catalog, priceBook, scene),
  catalog, priceBook, scene
);
assert.deepEqual(legacyAdminFallback.objectAssets["module-01"], v3.objectAssets["module-01"]);
const v5 = administrationV5.upgrade(v3, configuration, flow, catalog, priceBook, scene, hierarchyDefaults);
// A schema-discriminator probe, not a claim to reconstruct an authentic V4 document.
const v4Probe = { ...structuredClone(v3), schemaVersion: "ConfiguratorAdministration2D 4.0" };

function makeStore(initial) {
  let value = initial == null ? null : structuredClone(initial);
  let etag = '"fixture-0"';
  let readCount = 0;
  let writeCount = 0;
  return {
    get reads() { return readCount; },
    get writes() { return writeCount; },
    get value() { return structuredClone(value); },
    async getWithMetadata(key, options) {
      readCount++;
      assert.equal(key, "published");
      assert.deepEqual(options, { type: "text", consistency: "strong" });
      if (value === null) return null;
      return { data: JSON.stringify(value), etag, metadata: {} };
    },
    async setJSON(key, next, options) {
      assert.equal(key, "published");
      if (options?.onlyIfMatch && options.onlyIfMatch !== etag) return { modified: false };
      value = structuredClone(next);
      etag = '"fixture-' + (++writeCount) + '"';
      return { modified: true, etag };
    }
  };
}

function makeRawStore(data, etag = '"fixture-raw"') {
  let writeCount = 0;
  return {
    get writes() { return writeCount; },
    async getWithMetadata(key, options) {
      assert.equal(key, "published");
      assert.deepEqual(options, { type: "text", consistency: "strong" });
      return { data, etag, metadata: {} };
    },
    async setJSON() {
      writeCount++;
      return { modified: false };
    }
  };
}

async function main() {
  const endpointPath = path.resolve(__dirname, "../../netlify/functions/configuration.mjs");
  const source = fs.readFileSync(endpointPath, "utf8");
  assert.doesNotMatch(source, /V5_MIGRATION_ENABLED/);
  assert.doesNotMatch(source, /import v5Migration from/);
  const withoutImports = source.replace(/^import\s+.*?\s+from\s+["'][^"']+["'];\s*$/gm, "");
  assert.equal(withoutImports.includes("from \"@netlify/blobs\""), false,
    "endpoint imports are replaced by injected mocks");
  const { readBoundedText } = await import("../../netlify/access/http.mjs");
  const harnessPrefix = `const {
    getStore, getDeployStore, getUser, configCore, administrationV5,
    publishedReader, v5Migration, v5Inspection, v5NormalSave,
    flow, hierarchyDefaults, legacyStageRepair, publicationPreflight, defaults, catalog, priceBook, scene,
    canManageAdministration, readBoundedText
  } = globalThis.__v5ReadinessHarness;\n`;

  let viewer = null;
  const identityFailure = Symbol("mock_identity_unavailable");
  const siteStore = makeStore(v3);
  const previewStore = makeStore(v3);
  let overrideStore = null;
  let siteOpens = 0;
  let previewOpens = 0;
  globalThis.__v5ReadinessHarness = {
    getStore(options) {
      siteOpens++;
      assert.deepEqual(options, { name: "configurator-settings", consistency: "strong" });
      return siteStore;
    },
    getDeployStore(options) {
      previewOpens++;
      assert.deepEqual(options, { name: "configurator-settings", consistency: "strong" });
      return overrideStore || previewStore;
    },
    async getUser() { if (viewer === identityFailure) throw new Error("identity fixture unavailable"); return viewer; },
    configCore: configuration, administrationV5, publishedReader, v5Migration,
    v5Inspection, v5NormalSave, flow, hierarchyDefaults, legacyStageRepair, publicationPreflight,
    defaults, catalog, priceBook, scene,
    readBoundedText,
    canManageAdministration: (user) => Boolean(user?.id && user?.roles?.includes("admin"))
  };

  try {
    const moduleSource = harnessPrefix + withoutImports;
    const endpoint = await import("data:text/javascript;base64," + Buffer.from(moduleSource).toString("base64"));
    const previewContext = { deploy: { context: "deploy-preview" } };
    const productionContext = { deploy: { context: "production" } };
    const invoke = async (method, url, body, context = previewContext, headers = {}) => {
      const request = new Request("https://unit-test.invalid" + url, {
        method, headers: body === undefined ? headers : { "Content-Type": "application/json", ...headers },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      const response = await endpoint.default(request, context);
      assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
      return { status: response.status, body: await response.json() };
    };

    assert.deepEqual(await invoke("GET", "/api/configuration"), { status: 401, body: { error: "unauthorized" } });
    assert.deepEqual(await invoke("PUT", "/api/configuration", v3), { status: 401, body: { error: "unauthorized" } });
    assert.equal(previewOpens, 0, "unauthorized reads must not open a Blob store");
    viewer = { id: "staff-1", roles: ["staff"] };
    for (const method of ["GET", "PUT"]) {
      assert.deepEqual(await invoke(method, "/api/configuration", method === "PUT" ? v3 : undefined),
        { status: 403, body: { error: "forbidden" } });
    }
    assert.equal(previewOpens, 0, "staff-denied reads must not open a Blob store");
    // CP-PUBLIC-03a: a role claim without a principal identifier must never
    // authorize raw reads OR mutations. Both endpoints share the same policy.
    viewer = { roles: ["admin"] };
    assert.deepEqual(await invoke("GET", "/api/configuration"),
      { status: 403, body: { error: "forbidden" } });
    assert.deepEqual(await invoke("PUT", "/api/configuration", v3),
      { status: 403, body: { error: "forbidden" } });
    assert.equal(previewOpens, 0, "claims without principal ID must not open Blob");

    // Unavailable Identity must fail closed with a stable 503 JSON response,
    // without resolving a store or trying to write anything.
    viewer = identityFailure;
    for (const method of ["GET", "PUT"]) {
      assert.deepEqual(await invoke(method, "/api/configuration", method === "PUT" ? v3 : undefined),
        { status: 503, body: { error: "identity_unavailable" } });
    }
    assert.equal(previewOpens, 0, "identity failure must not open Blob");

    viewer = { id: "admin-1", roles: ["admin"] };
    const adminRead = await invoke("GET", "/api/configuration");
    assert.equal(adminRead.status, 200);
    assert.equal(adminRead.body.schemaVersion, configuration.SCHEMA);
    assert.equal(Object.hasOwn(adminRead.body, "etag"), false, "admin read must never include raw ETag");
    assert.equal(siteOpens, 0, "preview must not open site-wide production store");
    assert.equal(previewOpens, 1);

    // Retired admin-only raw preflight must never fall back to public GET,
    // never open a Blob store and never expose raw ETags/candidate data.
    const beforeRetiredReads = previewStore.reads;
    const beforeRetiredOpens = previewOpens;
    const deniedAnon = await invoke("GET", "/api/configuration?inspection=v5-preflight");
    assert.equal(deniedAnon.status, 410);
    assert.deepEqual(deniedAnon.body, { error: "v5_preflight_retired" });
    assert.equal(previewStore.reads, beforeRetiredReads);
    assert.equal(previewOpens, beforeRetiredOpens);

    viewer = { id: "buyer-1", roles: ["buyer"], app_metadata: { roles: [] } };
    const retiredBuyer = await invoke("GET", "/api/configuration?inspection=v5-preflight");
    assert.equal(retiredBuyer.status, 410);
    assert.equal(previewOpens, beforeRetiredOpens);
    const deniedWrite = await invoke("PUT", "/api/configuration", v3);
    assert.equal(deniedWrite.status, 403);
    assert.equal(previewStore.writes, 0);

    viewer = { id: "admin-1", roles: ["admin"], app_metadata: { roles: ["admin"] } };
    const opensBeforeAdmin = previewOpens;
    const retiredAdmin = await invoke("GET", "/api/configuration?inspection=v5-preflight");
    assert.equal(retiredAdmin.status, 410);
    assert.deepEqual(retiredAdmin.body, { error: "v5_preflight_retired" });
    assert.equal(previewOpens, opensBeforeAdmin);
    assert.equal(previewStore.reads, beforeRetiredReads);
    const unsupported = await invoke("GET", "/api/configuration?inspection=unknown");
    assert.equal(unsupported.status, 422);
    assert.deepEqual(unsupported.body, { error: "unsupported_inspection" });
    assert.equal(previewOpens, opensBeforeAdmin);
    assert.equal(previewStore.writes, 0);

    // These request-local rejections must not acquire or touch either store.
    const beforeInvalid = { previewOpens, siteOpens, reads: previewStore.reads, writes: previewStore.writes };
    const rejectBody = async (body, expected, headers = {}) => {
      const response = await endpoint.default(new Request("https://unit-test.invalid/api/configuration", {
        method: "PUT", headers: { "Content-Type": "application/json", ...headers }, body
      }), previewContext);
      assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
      assert.deepEqual({ status: response.status, body: await response.json() }, expected);
    };
    await rejectBody("{not-json", { status: 400, body: { error: "invalid_json" } });
    await rejectBody("{}", { status: 413, body: { error: "payload_too_large" } },
      { "Content-Length": String(64 * 1024 + 1) });
    const multiByteBody = JSON.stringify({ fixture: "é".repeat(33 * 1024) });
    assert.ok(multiByteBody.length < 64 * 1024 && new TextEncoder().encode(multiByteBody).byteLength > 64 * 1024);
    await rejectBody(multiByteBody, { status: 413, body: { error: "payload_too_large" } });
    let cancelledStream = false;
    const oversizedStream = new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(64 * 1024 + 1)); },
      cancel() { cancelledStream = true; }
    });
    const streamedResponse = await endpoint.default(new Request("https://unit-test.invalid/api/configuration", {
      method: "PUT", body: oversizedStream, duplex: "half"
    }), previewContext);
    assert.equal(streamedResponse.status, 413);
    assert.deepEqual(await streamedResponse.json(), { error: "payload_too_large" });
    assert.equal(cancelledStream, true);

    const disabled = await invoke("PUT", "/api/configuration", v5,
      previewContext, { "X-Configuration-Operation": "publish-v5-migration" });
    assert.equal(disabled.status, 410, "the one-time migration is permanently retired");
    assert.equal(disabled.body.error, "v5_migration_retired");
    assert.deepEqual({ previewOpens, siteOpens, reads: previewStore.reads, writes: previewStore.writes }, beforeInvalid,
      "invalid or retired requests must not acquire or touch storage");

    const prematureV5 = await invoke("PUT", "/api/configuration", v5);
    assert.notEqual(prematureV5.status, 200, "ordinary PUT cannot create v5 while stored v3");
    assert.equal(previewStore.writes, 0);
    const beforeV4 = previewStore.value;
    const prematureV4 = await invoke("PUT", "/api/configuration", v4Probe);
    assert.equal(prematureV4.status, 422, "stored V3 cannot be replaced through a V4 publication");
    assert.equal(prematureV4.body.error, "hierarchy_publication_required");
    assert.equal(previewStore.writes, 0);
    assert.deepEqual(previewStore.value, beforeV4, "the valid V3 recovery source is retained");

    const legacyWriteStore = makeStore(v3);
    const sparseLegacyPayload = structuredClone(v3);
    sparseLegacyPayload.objectAssets = { "module-01": { imageAsset: "assets/partial-module-01.png" } };
    globalThis.__v5ReadinessHarness = {
      ...globalThis.__v5ReadinessHarness,
      getDeployStore: () => legacyWriteStore
    };
    const legacyWriteEndpoint = await import("data:text/javascript;base64," +
      Buffer.from(moduleSource + "\n// sparse-v3-write").toString("base64"));
    const legacyWriteResponse = await legacyWriteEndpoint.default(
      new Request("https://unit-test.invalid/api/configuration", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sparseLegacyPayload)
      }), previewContext
    );
    const legacyWriteBody = await legacyWriteResponse.json();
    const module01SceneEntity = scene.entities.find((entity) => entity.id === "module-01");
    assert.equal(legacyWriteResponse.status, 200, JSON.stringify(legacyWriteBody));
    assert.deepEqual(legacyWriteBody.objectAssets["module-01"], {
      imageAsset: "assets/partial-module-01.png",
      detailImageAsset: module01SceneEntity.asset,
      maskAsset: module01SceneEntity.maskAsset
    }, "legacy V3 saves restore omitted scene-owned object assets");
    assert.deepEqual(legacyWriteBody.objectAssets["module-02"], v3.objectAssets["module-02"],
      "legacy V3 saves retain scene defaults for omitted object records");
    assert.equal(legacyWriteStore.writes, 1);
    assert.equal(legacyWriteBody.revision, v3.revision + 1, "legacy recovery advances only the V3 revision");
    const recoveredV3 = await legacyWriteEndpoint.default(
      new Request("https://unit-test.invalid/api/configuration", { method: "GET" }), previewContext
    );
    assert.equal(recoveredV3.status, 200);
    assert.deepEqual(await recoveredV3.json(), legacyWriteBody, "the retained V3 recovery path reads back the saved document");
    assert.equal(legacyWriteStore.writes, 1);
    globalThis.__v5ReadinessHarness = {
      ...globalThis.__v5ReadinessHarness,
      getDeployStore: () => previewStore
    };

    // A migration may land after the legacy source was read and before its write.
    // The old V3 editor must never replace the newer V5 document.
    let racedDocument = structuredClone(v3), racedEtag = '"legacy-source"', racedWrites = 0;
    const racingLegacyStore = {
      async getWithMetadata() {
        return { data: JSON.stringify(racedDocument), etag: racedEtag, metadata: {} };
      },
      async setJSON(key, value, options) {
        assert.equal(key, "published");
        racedDocument = structuredClone(v5);
        racedEtag = '"migrated-v5"';
        if (options?.onlyIfMatch && options.onlyIfMatch !== racedEtag) return { modified: false };
        racedWrites++;
        racedDocument = structuredClone(value);
        return { modified: true, etag: '"legacy-overwrite"' };
      }
    };
    globalThis.__v5ReadinessHarness = {
      ...globalThis.__v5ReadinessHarness, getDeployStore: () => racingLegacyStore
    };
    const racingEndpoint = await import("data:text/javascript;base64," +
      Buffer.from(moduleSource + "\n// legacy-v3-migration-race").toString("base64"));
    const racedResponse = await racingEndpoint.default(new Request("https://unit-test.invalid/api/configuration", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v3)
    }), previewContext);
    assert.deepEqual({ status: racedResponse.status, body: await racedResponse.json() },
      { status: 409, body: { error: "source_etag_conflict" } });
    assert.equal(racedWrites, 0);
    assert.deepEqual(racedDocument, v5, "the migrated V5 source survives the stale V3 save");
    // A successful storage response alone cannot confirm a legacy save.
    for (const [mode, expected] of [
      ["missing-etag", [502, "write_etag_missing"]],
      ["changed-etag", [409, "readback_etag_mismatch"]],
      ["changed-body", [502, "readback_digest_mismatch"]]
    ]) {
      let value = structuredClone(v3), etag = '"source"', writes = 0;
      const store = {
        async getWithMetadata() {
          const result = { data: JSON.stringify(value), etag, metadata: {} };
          if (writes && mode === "changed-etag") result.etag = '"another-writer"';
          if (writes && mode === "changed-body") {
            const altered = structuredClone(value);
            altered.revision++;
            result.data = JSON.stringify(altered);
          }
          return result;
        },
        async setJSON(key, next, options) {
          assert.equal(key, "published");
          assert.deepEqual(options, { onlyIfMatch: etag });
          writes++;
          value = structuredClone(next);
          etag = '"written"';
          return mode === "missing-etag" ? { modified: true } : { modified: true, etag };
        }
      };
      globalThis.__v5ReadinessHarness = {
        ...globalThis.__v5ReadinessHarness, getDeployStore: () => store
      };
      const isolated = await import("data:text/javascript;base64," +
        Buffer.from(moduleSource + "\n// legacy-readback-" + mode).toString("base64"));
      const response = await isolated.default(new Request("https://unit-test.invalid/api/configuration", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v3)
      }), previewContext);
      assert.deepEqual([response.status, (await response.json()).error], expected);
      assert.equal(writes, 1, "uncertain writes must never be retried automatically");
    }
    globalThis.__v5ReadinessHarness = {
      ...globalThis.__v5ReadinessHarness, getDeployStore: () => previewStore
    };

    const currentAdmin = await invoke("GET", "/api/configuration", undefined, productionContext);
    assert.equal(currentAdmin.status, 200);
    assert.equal(currentAdmin.body.schemaVersion, configuration.SCHEMA);
    assert.equal(siteOpens, 1, "only explicit production mock context opens site store");
    assert.equal(siteStore.writes, 0);

    // Test native v5 editing only with an already-v5 preview store. The real
    // migration stays OFF and no production site-wide store is changed.
    const nativeV5Store = makeStore(v5);
    globalThis.__v5ReadinessHarness.getDeployStore = () => nativeV5Store;
    // The module captures the injected function reference at import time,
    // so validate v5 endpoint with a new module instance.
    const v5Harness = { ...globalThis.__v5ReadinessHarness, getDeployStore: () => nativeV5Store };
    globalThis.__v5ReadinessHarness = v5Harness;
    const v5Endpoint = await import("data:text/javascript;base64," + Buffer.from(moduleSource + "\n// native-v5-fixture").toString("base64"));
    const sendV5 = async (method, body, operation = "") => {
      const response = await v5Endpoint.default(
        new Request("https://unit-test.invalid/api/configuration", {
          method, headers: {
            "Content-Type": "application/json",
            ...(operation ? { "X-Configuration-Operation": operation } : {})
          },
          body: body === undefined ? undefined : JSON.stringify(body)
        }), previewContext
      );
      return { status: response.status, body: await response.json() };
    };

    viewer = { id: "admin-1", roles: ["admin"] };
    const changed = structuredClone(v5);
    changed.objects["module-01"].title = "Alteração v5 confirmada";
    const saved = await sendV5("PUT", changed);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.revision, v5.revision + 1);
    assert.equal(nativeV5Store.writes, 1);
    const checked = await sendV5("GET");
    assert.deepEqual(checked.body, saved.body, "public v5 GET must expose confirmed new document");
    assert.equal(Object.hasOwn(checked.body, "etag"), false);
    const downgrade = await sendV5("PUT", v3);
    assert.equal(downgrade.status, 409);
    assert.equal(nativeV5Store.writes, 1, "v3 downgrade cannot overwrite stored v5");
    const v4Downgrade = await sendV5("PUT", v4Probe);
    assert.deepEqual(v4Downgrade, { status: 409, body: { error: "schema_downgrade_forbidden" } });
    assert.equal(nativeV5Store.writes, 1, "V4 cannot overwrite stored V5");
    assert.deepEqual(nativeV5Store.value, saved.body, "V4 rejection preserves the entire V5 document");
    // Historic v3-only operations must be unable to mutate a v5 store.
    const handleRepair = await sendV5("PUT", v3, "persist-handles-all");
    assert.equal(handleRepair.status, 422);
    assert.equal(handleRepair.body.error, "unsupported_configuration_operation");
    assert.equal(nativeV5Store.writes, 1, "legacy handles repair cannot write stored v5");

    const readsBeforeRetiredMigration = nativeV5Store.reads;
    const oldMigration = await sendV5("PUT", v3, "publish-v5-migration");
    assert.equal(oldMigration.status, 410);
    assert.equal(oldMigration.body.error, "v5_migration_retired");
    assert.equal(nativeV5Store.writes, 1, "retired migration operation cannot write stored v5");
    assert.equal(nativeV5Store.reads, readsBeforeRetiredMigration, "retired migration does not read stored V5");

    const afterLegacyAttempts = await sendV5("GET");
    assert.deepEqual(afterLegacyAttempts.body, saved.body, "v5 document must remain identical after all rejected legacy operations");
    // An invalid stored v5 document must fail closed at the HTTP boundary.
    // It must not be normalized into plausible defaults or overwritten.
    const invalidV5 = structuredClone(v5);
    invalidV5.stages = null;
    const invalidV5Store = makeStore(invalidV5);
    globalThis.__v5ReadinessHarness = {
      ...globalThis.__v5ReadinessHarness,
      getDeployStore: () => invalidV5Store
    };
    const invalidEndpoint = await import("data:text/javascript;base64," +
      Buffer.from(moduleSource + "\n// invalid-v5-fixture").toString("base64"));
    const sendInvalid = async (method, body) => {
      const response = await invalidEndpoint.default(
        new Request("https://unit-test.invalid/api/configuration", {
          method,
          headers: { "Content-Type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body)
        }),
        previewContext
      );
      return { status: response.status, body: await response.json() };
    };
    assert.deepEqual(await sendInvalid("GET"), {
      status: 422, body: { error: "stored_configuration_invalid", code: "invalid_v5" }
    });
    const invalidWrite = await sendInvalid("PUT", v5);
    assert.deepEqual(invalidWrite, {
      status: 409, body: { error: "stored_configuration_invalid", code: "invalid_v5" }
    });
    assert.equal(invalidV5Store.writes, 0, "invalid stored v5 must not be replaced");

    // Missing and invalid legacy V3 retain the approved read-only Admin fallback.
    // Malformed/unsupported data and V5 remain fail-closed; fallback never permits a write.
    const assertStoredState = async (store, name, expectedGet, expectedPut) => {
      viewer = { id: "admin-1", roles: ["admin"] };
      globalThis.__v5ReadinessHarness = {
        ...globalThis.__v5ReadinessHarness,
        getDeployStore: () => store
      };
      const stateEndpoint = await import("data:text/javascript;base64," +
        Buffer.from(moduleSource + "\n// stored-state-" + name).toString("base64"));
      const send = async (method, body) => {
        const response = await stateEndpoint.default(
          new Request("https://unit-test.invalid/api/configuration", {
            method,
            headers: method === "PUT" ? { "Content-Type": "application/json" } : {},
            body: method === "PUT" ? JSON.stringify(body) : undefined
          }),
          previewContext
        );
        return { status: response.status, body: await response.json() };
      };
      assert.deepEqual(await send("GET"), expectedGet, name + " GET");
      for (const body of [v3, v5]) {
        assert.deepEqual(await send("PUT", body), expectedPut, name + " PUT " + body.schemaVersion);
      }
      assert.equal(store.writes, 0, name + " source must not be replaced");
    };

    const missingStore = makeStore(null);
    await assertStoredState(
      missingStore, "missing",
      { status: 200, body: legacyAdminFallback },
      { status: 409, body: { error: "published_configuration_missing" } }
    );

    const malformedStore = makeRawStore("{not-json");
    await assertStoredState(
      malformedStore, "malformed-json",
      { status: 422, body: { error: "stored_configuration_invalid", code: "invalid_stored_json" } },
      { status: 409, body: { error: "stored_configuration_invalid", code: "invalid_stored_json" } }
    );

    const badMetadataStore = makeRawStore(JSON.stringify(v3), "");
    await assertStoredState(
      badMetadataStore, "invalid-metadata",
      { status: 422, body: { error: "stored_configuration_invalid", code: "invalid_blob_metadata" } },
      { status: 409, body: { error: "stored_configuration_invalid", code: "invalid_blob_metadata" } }
    );

    const unknownSchemaStore = makeStore({ ...v3, schemaVersion: "ConfiguratorAdministration2D 9.0" });
    await assertStoredState(
      unknownSchemaStore, "unknown-schema",
      { status: 422, body: { error: "stored_configuration_invalid", code: "unsupported_stored_schema" } },
      { status: 409, body: { error: "stored_configuration_invalid", code: "unsupported_stored_schema" } }
    );

    const v4Store = makeStore(v4Probe);
    await assertStoredState(
      v4Store, "unsupported-v4",
      { status: 422, body: { error: "stored_configuration_invalid", code: "unsupported_stored_schema" } },
      { status: 409, body: { error: "stored_configuration_invalid", code: "unsupported_stored_schema" } }
    );
    assert.deepEqual(v4Store.value, v4Probe, "unsupported V4 is not silently normalized or replaced");

    const invalidV3 = structuredClone(v3);
    invalidV3.stages = null;
    const invalidV3Store = makeStore(invalidV3);
    await assertStoredState(
      invalidV3Store, "invalid-v3",
      { status: 200, body: legacyAdminFallback },
      { status: 409, body: { error: "stored_configuration_invalid", code: "invalid_v3" } }
    );

    // The body limit applies to the actual UTF-8 payload even without a
    // Content-Length header, before any configuration read or write.
    const oversized = structuredClone(v5);
    oversized.largeFixture = "x".repeat(65 * 1024);
    const readsBeforeOversized = invalidV5Store.reads;
    const tooLarge = await sendInvalid("PUT", oversized);
    assert.deepEqual(tooLarge, { status: 413, body: { error: "payload_too_large" } });
    assert.equal(invalidV5Store.writes, 0, "oversized payload must not write");
    assert.equal(invalidV5Store.reads, readsBeforeOversized, "oversized payload must not read");

    // Storage failures never expose provider details or trigger an automatic retry.
    viewer = { id: "admin-1", roles: ["admin"] };
    overrideStore = { async getWithMetadata() { throw new Error("private provider detail"); } };
    for (const method of ["GET", "PUT"]) {
      assert.deepEqual(await invoke(method, "/api/configuration", method === "PUT" ? v3 : undefined),
        { status: 503, body: { error: "published_configuration_unavailable" } });
    }
    for (const initial of [v3, v5]) {
      const backing = makeStore(initial);
      let reads = 0;
      overrideStore = {
        async getWithMetadata(...args) {
          reads++;
          if (reads === (initial === v5 ? 3 : 2)) throw new Error("private readback detail");
          return backing.getWithMetadata(...args);
        },
        async setJSON(...args) { return backing.setJSON(...args); }
      };
      assert.deepEqual(await invoke("PUT", "/api/configuration", initial),
        { status: 503, body: { error: "publication_outcome_unknown" } });
      assert.equal(backing.writes, 1, "a failed readback must not repeat the write");
      const uncertain = makeStore(initial);
      overrideStore = {
        async getWithMetadata(...args) { return uncertain.getWithMetadata(...args); },
        async setJSON(...args) {
          await uncertain.setJSON(...args);
          throw new Error("private write detail");
        }
      };
      assert.deepEqual(await invoke("PUT", "/api/configuration", initial),
        { status: 503, body: { error: "publication_outcome_unknown" } });
      assert.equal(uncertain.writes, 1, "an uncertain write must not be repeated");
    }
    overrideStore = null;

    console.log("v5 endpoint preview/admin/storage isolation: PASS");
  } finally {
    delete globalThis.__v5ReadinessHarness;
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
