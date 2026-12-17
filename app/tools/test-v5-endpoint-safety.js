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
const v5 = administrationV5.upgrade(v3, configuration, flow, catalog, priceBook, scene, hierarchyDefaults);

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
  const harnessPrefix = `const {
    getStore, getDeployStore, getUser, configCore, administrationV5,
    publishedReader, v5Migration, v5Inspection, v5NormalSave,
    flow, hierarchyDefaults, legacyStageRepair, publicationPreflight, defaults, catalog, priceBook, scene,
    canManageAdministration
  } = globalThis.__v5ReadinessHarness;\n`;

  let viewer = null;
  const identityFailure = Symbol("mock_identity_unavailable");
  const siteStore = makeStore(v3);
  const previewStore = makeStore(v3);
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
      return previewStore;
    },
    async getUser() {
      if (viewer === identityFailure) throw new Error("identity fixture unavailable");
      return viewer;
    },
    configCore: configuration, administrationV5, publishedReader, v5Migration,
    v5Inspection, v5NormalSave, flow, hierarchyDefaults, legacyStageRepair, publicationPreflight,
    defaults, catalog, priceBook, scene,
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

    const anonymousRead = await invoke("GET", "/api/configuration");
    assert.equal(anonymousRead.status, 401, "raw configuration GET is private");
    assert.equal(previewOpens, 0, "unauthorized reads must not open a Blob store");
    viewer = { id: "staff-1", roles: ["staff"] };
    const staffRead = await invoke("GET", "/api/configuration");
    assert.equal(staffRead.status, 403, "staff cannot read the administrative raw configuration API");
    assert.equal(previewOpens, 0, "staff-denied reads must not open a Blob store");
    viewer = identityFailure;
    for (const method of ["GET", "PUT"]) {
      assert.deepEqual(await invoke(method, "/api/configuration", method === "PUT" ? v3 : undefined),
        { status: 503, body: { error: "identity_unavailable" } });
    }
    assert.equal(previewOpens, 0, "identity failure must not open Blob");
    viewer = null;
    viewer = { roles: ["admin"] };
    for (const method of ["GET", "PUT"]) {
      assert.deepEqual(await invoke(method, "/api/configuration", method === "PUT" ? v3 : undefined),
        { status: 403, body: { error: "forbidden" } });
    }
    assert.equal(previewOpens, 0, "role claims without a principal ID must not open Blob");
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

    const disabled = await invoke("PUT", "/api/configuration", v5,
      previewContext, { "X-Configuration-Operation": "publish-v5-migration" });
    assert.equal(disabled.status, 410, "the one-time migration is permanently retired");
    assert.equal(disabled.body.error, "v5_migration_retired");
    assert.equal(previewStore.writes, 0);

    const prematureV5 = await invoke("PUT", "/api/configuration", v5);
    assert.notEqual(prematureV5.status, 200, "ordinary PUT cannot create v5 while stored v3");
    assert.equal(previewStore.writes, 0);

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

    // Preserve the approved historical GET fallback, but never use fallback
    // defaults as source data for a PUT after missing or invalid v3 storage.
    const assertLegacyFallback = async (store, name, expectedError) => {
      globalThis.__v5ReadinessHarness = {
        ...globalThis.__v5ReadinessHarness,
        getDeployStore: () => store
      };
      const fallbackModule = await import("data:text/javascript;base64," +
        Buffer.from(moduleSource + "\n// legacy-fallback-" + name).toString("base64"));
      const send = async (method, body) => {
        const response = await fallbackModule.default(
          new Request("https://unit-test.invalid/api/configuration", {
            method,
            headers: method === "PUT" ? { "Content-Type": "application/json" } : {},
            body: method === "PUT" ? JSON.stringify(body) : undefined
          }),
          previewContext
        );
        return { status: response.status, body: await response.json() };
      };
      viewer = { id: "admin-1", roles: ["admin"] };
      const read = await send("GET");
      assert.equal(read.status, 200, name + " GET keeps historical resilience");
      assert.deepEqual(read.body, legacyAdminFallback, name + " GET preserves the approved Admin fallback exactly");
      assert.deepEqual(await send("PUT", v3), expectedError, name + " PUT rejects fallback source");
      assert.equal(store.writes, 0, name + " fallback source must never be persisted");
    };
    await assertLegacyFallback(makeStore(null), "missing", {
      status: 409, body: { error: "published_configuration_missing" }
    });
    const invalidV3 = structuredClone(v3);
    invalidV3.stages = null;
    await assertLegacyFallback(makeStore(invalidV3), "invalid-v3", {
      status: 409, body: { error: "stored_configuration_invalid", code: "invalid_v3" }
    });

    // Malformed, unsupported, and metadata-invalid stored values fail closed on
    // GET and PUT. These cases are distinct from the approved legacy V3 fallback.
    const assertInvalidStoredState = async (store, name, getCode, putCode = getCode) => {
      globalThis.__v5ReadinessHarness = {
        ...globalThis.__v5ReadinessHarness,
        getDeployStore: () => store
      };
      const stateEndpoint = await import("data:text/javascript;base64," +
        Buffer.from(moduleSource + "\n// invalid-stored-state-" + name).toString("base64"));
      const send = async (method) => {
        const response = await stateEndpoint.default(
          new Request("https://unit-test.invalid/api/configuration", {
            method,
            headers: method === "PUT" ? { "Content-Type": "application/json" } : {},
            body: method === "PUT" ? JSON.stringify(v5) : undefined
          }),
          previewContext
        );
        return { status: response.status, body: await response.json() };
      };
      assert.deepEqual(await send("GET"), {
        status: 422, body: { error: "stored_configuration_invalid", code: getCode }
      }, name + " GET fails closed");
      assert.deepEqual(await send("PUT"), {
        status: 409, body: { error: "stored_configuration_invalid", code: putCode }
      }, name + " PUT fails closed");
      assert.equal(store.writes, 0, name + " invalid source must not be replaced");
    };

    await assertInvalidStoredState(
      makeRawStore("{not-json"), "malformed-json", "invalid_stored_json"
    );
    await assertInvalidStoredState(
      makeRawStore(JSON.stringify(v3), ""), "invalid-metadata", "invalid_blob_metadata"
    );
    await assertInvalidStoredState(
      makeStore({ ...v3, schemaVersion: "ConfiguratorAdministration2D 9.0" }),
      "unknown-schema", "unsupported_stored_schema"
    );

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
    // Historic v3-only operations must be unable to mutate a v5 store.
    const handleRepair = await sendV5("PUT", v3, "persist-handles-all");
    assert.equal(handleRepair.status, 422);
    assert.equal(handleRepair.body.error, "unsupported_configuration_operation");
    assert.equal(nativeV5Store.writes, 1, "legacy handles repair cannot write stored v5");

    const oldMigration = await sendV5("PUT", v3, "publish-v5-migration");
    assert.equal(oldMigration.status, 410);
    assert.equal(oldMigration.body.error, "v5_migration_retired");
    assert.equal(nativeV5Store.writes, 1, "retired migration operation cannot write stored v5");

    const afterLegacyAttempts = await sendV5("GET");
    assert.deepEqual(afterLegacyAttempts.body, saved.body, "v5 document must remain identical after all rejected legacy operations");
    console.log("v5 endpoint preview/admin/storage isolation: PASS");
  } finally {
    delete globalThis.__v5ReadinessHarness;
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
