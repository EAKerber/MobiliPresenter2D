import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { canManageAdministration } from "../netlify/access/identity-policy.mjs";

const require = createRequire(import.meta.url);
const configCore = require("../app/core/configuration.js");
const administrationV5 = require("../app/core/administration-v5.js");
const publishedReader = require("../app/core/published-configuration.js");
const flow = require("../app/core/flow-model.js");
const defaults = require("../app/data/configurator-settings.js");
const catalog = require("../app/data/catalog-data.js");
const priceBook = require("../app/data/mock-price-book.js");
const scene = require("../app/data/scene-data.js");
const hierarchy = require("../app/data/hierarchy-defaults.js");
const v3 = configCore.createDefaultAdministration(defaults, catalog, priceBook, scene);
const v5 = administrationV5.upgrade(v3, configCore, flow, catalog, priceBook, scene, hierarchy);

test("Admin published reads distinguish storage states and isolate deployment stores", async () => {
  let user = { id: "fixture-admin", roles: ["admin"] };
  let entry = null;
  let unavailable = false;
  const opens = [];
  const store = {
    async getWithMetadata(key, options) {
      assert.equal(key, "published");
      assert.deepEqual(options, { type: "text", consistency: "strong" });
      if (unavailable) throw new Error("private provider detail");
      return entry;
    },
    async setJSON() { assert.fail("GET must never write"); }
  };
  const open = kind => options => {
    assert.deepEqual(options, { name: "configurator-settings", consistency: "strong" });
    opens.push(kind);
    return store;
  };
  const harness = {
    getStore: open("site"), getDeployStore: open("deploy"), getUser: async () => user,
    canManageAdministration, configCore, administrationV5, publishedReader,
    defaults, catalog, priceBook, scene
  };
  const source = await readFile(new URL("../netlify/functions/configuration.mjs", import.meta.url), "utf8");
  const body = source.replace(/^import\s+.*?\s+from\s+["'][^"']+["'];\s*$/gm, "");
  assert.doesNotMatch(body, /^\s*import\s/m);
  const prefix = "const {getStore,getDeployStore,getUser,canManageAdministration,configCore,administrationV5,publishedReader,defaults,catalog,priceBook,scene}=globalThis.__adminReadHarness;\n";
  globalThis.__adminReadHarness = harness;
  try {
    const endpoint = await import("data:text/javascript;base64," + Buffer.from(prefix + body).toString("base64"));
    const invoke = async (context = "deploy-preview") => {
      const response = await endpoint.default(new Request("https://fixture.invalid/api/configuration"), { deploy: { context } });
      const text = await response.text();
      assert.doesNotMatch(text, /private provider detail|opaque-fixture-etag/);
      assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
      return { status: response.status, body: JSON.parse(text), headers: response.headers };
    };
    const stored = value => ({ data: JSON.stringify(value), etag: '"opaque-fixture-etag"', metadata: {} });
    user = null;
    assert.equal((await invoke()).status, 401);
    user = { id: "staff", roles: ["staff"] };
    assert.equal((await invoke()).status, 403);
    assert.deepEqual(opens, []);
    user = { id: "fixture-admin", roles: ["admin"] };
    entry = stored(v5);
    let result = await invoke();
    assert.equal(result.status, 200);
    assert.equal(result.body.schemaVersion, administrationV5.SCHEMA);
    assert.equal(result.headers.get("etag"), null);
    result = await invoke("production");
    assert.equal(result.status, 200);
    assert.deepEqual(opens, ["deploy", "site"]);
    entry = stored(v3);
    assert.equal((await invoke()).body.schemaVersion, configCore.SCHEMA);
    entry = null;
    assert.equal((await invoke()).body.schemaVersion, configCore.SCHEMA, "missing uses approved Admin legacy fallback");
    entry = stored({ ...v3, stages: [] });
    assert.equal((await invoke()).body.schemaVersion, configCore.SCHEMA, "invalid legacy V3 uses Admin fallback");
    for (const [value, code] of [
      [{ ...v5, presentationPolicy: null }, "invalid_v5"],
      [{ ...v5, schemaVersion: "unknown" }, "unsupported_stored_schema"]
    ]) {
      entry = stored(value);
      result = await invoke();
      assert.equal(result.status, 422);
      assert.deepEqual(result.body, { error: "stored_configuration_invalid", code });
    }
    for (const [value, code] of [
      [{ data: "{broken", etag: '"opaque-fixture-etag"' }, "invalid_stored_json"],
      [{ data: JSON.stringify(v5), etag: "" }, "invalid_blob_metadata"]
    ]) {
      entry = value;
      result = await invoke();
      assert.equal(result.status, 422);
      assert.equal(result.body.code, code);
    }
    unavailable = true;
    result = await invoke();
    assert.equal(result.status, 503);
    assert.deepEqual(result.body, { error: "published_configuration_unavailable" });
  } finally {
    delete globalThis.__adminReadHarness;
  }
});
