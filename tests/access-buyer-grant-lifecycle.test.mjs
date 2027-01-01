import { validGrantCursor } from "../netlify/access/grant-pagination.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as accessHttp from "../netlify/access/http.mjs";
import * as accessTokens from "../netlify/access/tokens.mjs";
import * as identityPolicy from "../netlify/access/identity-policy.mjs";
import { sendAccessLink } from "../netlify/access/gmail.mjs";

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const configCore = require("../app/core/configuration.js");
const administrationV5 = require("../app/core/administration-v5.js");
const publishedReader = require("../app/core/published-configuration.js");
const buyerProjection = require("../app/core/published-buyer-projection.js");
const flowCore = require("../app/core/flow-model.js");
const hierarchyDefaults = require("../app/data/hierarchy-defaults.js");
const catalog = require("../app/data/catalog-data.js");
const priceBook = require("../app/data/mock-price-book.js");
const scene = require("../app/data/scene-data.js");
const pricingContract = require("../app/core/pricing-contract.js");
const presentationPolicy = require("../app/data/presentation-policy-defaults.js");
const defaults = require("../app/data/configurator-settings.js");

const v3 = configCore.normalizeConfiguratorSettings(
  configCore.createDefaultAdministration(defaults, catalog, priceBook, scene),
  catalog,
  priceBook,
  scene,
);
const v5 = administrationV5.upgrade(
  v3,
  configCore,
  flowCore,
  catalog,
  priceBook,
  scene,
  hierarchyDefaults,
);

let handlerSequence = 0;

async function loadHandler(path, dependencies) {
  const source = await readFile(join(ROOT, path), "utf8");
  const withoutImports = source.replace(/^import\s+[\s\S]*?\s+from\s+["'][^"']+["'];\s*$/gm, "");
  assert.doesNotMatch(withoutImports, /^\s*import\s/m, "the fixture replaces every handler import");
  const name = "__accessBuyerLifecycleDependencies";
  globalThis[name] = dependencies;
  const prefix = "const {" + Object.keys(dependencies).join(",") + "}=globalThis." + name + ";\n";
  return import("data:text/javascript;base64," + Buffer.from(prefix + withoutImports).toString("base64") + "#" + ++handlerSequence);
}

test("temporary Buyer grant redemption reaches a protected published configuration read", async () => {
  const rawGrantToken = accessTokens.createOpaqueToken();
  let actor = null;
  let identityUnavailable = false;
  const fixture = {
    grant: {
      tokenHash: accessTokens.hashOpaqueToken(rawGrantToken),
      recipientEmail: "buyer@example.test",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      revoked: false,
      redeemed: false,
    },
    redeemUnavailable: false,
    sessionStoreUnavailable: false,
    sessions: new Map(),
    counts: { sessionLookups: 0, previewOpens: 0, siteOpens: 0, publishedReads: 0 },
    async redeemGrant({ grantToken }) {
      if (this.redeemUnavailable) throw new Error("synthetic access store unavailable");
      const digest = accessTokens.hashOpaqueToken(grantToken);
      const grant = this.grant;
      if (!digest || digest !== grant.tokenHash || grant.revoked || grant.redeemed || grant.expiresAt.getTime() <= Date.now()) {
        return { ok: false, code: "invalid_or_expired_link" };
      }
      grant.redeemed = true;
      const sessionToken = accessTokens.createOpaqueToken();
      const expiresAt = new Date(Math.min(grant.expiresAt.getTime(), Date.now() + 60 * 60 * 1000));
      this.sessions.set(sessionToken, {
        id: "temporary-session-1",
        grant_id: "synthetic-admin-grant-1",
        scope: "config",
        recipient_email: grant.recipientEmail,
        expires_at: expiresAt.toISOString(),
        revoked: false,
      });
      return { ok: true, sessionToken, expiresAt };
    },
    async findActiveSession(token) {
      this.counts.sessionLookups++;
      if (this.sessionStoreUnavailable) throw new Error("synthetic session store unavailable");
      const session = this.sessions.get(token);
      if (!session || session.revoked || Date.parse(session.expires_at) <= Date.now()) return null;
      return session;
    },
  };

  const redeemModule = await loadHandler("netlify/functions/access-redeem.mjs", {
    cookieForSession: accessTokens.cookieForSession,
    hashOpaqueToken: accessTokens.hashOpaqueToken,
    hasSameOrigin: accessHttp.hasSameOrigin,
    jsonResponse: accessHttp.jsonResponse,
    readJson: accessHttp.readJson,
    redeemGrant: fixture.redeemGrant.bind(fixture),
  });
  const statusModule = await loadHandler("netlify/functions/access-session-status.mjs", {
    cookieValue: accessHttp.cookieValue,
    hasSameOrigin: accessHttp.hasSameOrigin,
    jsonResponse: accessHttp.jsonResponse,
    isActiveConfiguratorSession: identityPolicy.isActiveConfiguratorSession,
    findActiveSession: fixture.findActiveSession.bind(fixture),
    ACCESS_COOKIE_NAME: accessTokens.ACCESS_COOKIE_NAME,
  });

  const publishedEntry = { data: JSON.stringify(v5), etag: '"fixture-v5"', metadata: {} };
  const store = {
    async getWithMetadata(key, options) {
      fixture.counts.publishedReads++;
      assert.equal(key, "published");
      assert.deepEqual(options, { type: "text", consistency: "strong" });
      return publishedEntry;
    },
  };
  const buyerModule = await loadHandler("netlify/functions/buyer-configuration.mjs", {
    getStore(options) {
      fixture.counts.siteOpens++;
      assert.deepEqual(options, { name: "configurator-settings", consistency: "strong" });
      return store;
    },
    getDeployStore(options) {
      fixture.counts.previewOpens++;
      assert.deepEqual(options, { name: "configurator-settings", consistency: "strong" });
      return store;
    },
    getUser: async () => {
      if (identityUnavailable) throw new Error("synthetic identity unavailable");
      return actor;
    },
    configCore,
    administrationV5,
    publishedReader,
    buyerProjection,
    flowCore,
    hierarchyDefaults,
    catalog,
    priceBook,
    scene,
    pricingContract,
    presentationPolicy,
    canUseConfigurator: identityPolicy.canUseConfigurator,
    canUseInternalPages: identityPolicy.canUseInternalPages,
    cookieValue: accessHttp.cookieValue,
    jsonResponse: accessHttp.jsonResponse,
    findActiveSession: fixture.findActiveSession.bind(fixture),
    ACCESS_COOKIE_NAME: accessTokens.ACCESS_COOKIE_NAME,
  });

  const buyerUrl = "https://unit-test.invalid/api/buyer-configuration";
  const origin = { origin: "https://unit-test.invalid" };
  const anonymous = await buyerModule.default(new Request(buyerUrl), { deploy: { context: "deploy-preview" } });
  assert.equal(anonymous.status, 401, "a Buyer without a session is denied");
  assert.equal(fixture.counts.previewOpens, 0, "anonymous denial happens before opening preview Blob storage");
  assert.equal(fixture.counts.publishedReads, 0);

  fixture.redeemUnavailable = true;
  const unavailableRedemption = await redeemModule.default(new Request("https://unit-test.invalid/api/access/redeem", {
    method: "POST",
    headers: { ...origin, "content-type": "application/json" },
    body: JSON.stringify({ token: rawGrantToken }),
  }));
  assert.equal(unavailableRedemption.status, 503, "redemption-store failure is fail-closed");
  assert.equal(unavailableRedemption.headers.get("set-cookie"), null, "failed redemption never emits a session cookie");
  fixture.redeemUnavailable = false;

  const redemption = await redeemModule.default(new Request("https://unit-test.invalid/api/access/redeem", {
    method: "POST",
    headers: { ...origin, "content-type": "application/json" },
    body: JSON.stringify({ token: rawGrantToken }),
  }));
  assert.equal(redemption.status, 200);
  const cookie = redemption.headers.get("set-cookie");
  assert.ok(cookie);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
  const cookieHeader = cookie.split(";")[0];

  const replay = await redeemModule.default(new Request("https://unit-test.invalid/api/access/redeem", {
    method: "POST",
    headers: { ...origin, "content-type": "application/json" },
    body: JSON.stringify({ token: rawGrantToken }),
  }));
  assert.equal(replay.status, 400, "a redeemed grant cannot be used again");

  const sessionStatus = await statusModule.default(new Request("https://unit-test.invalid/api/access/session", {
    method: "POST",
    headers: { ...origin, cookie: cookieHeader },
  }));
  assert.equal(sessionStatus.status, 200);
  assert.deepEqual(await sessionStatus.json(), {
    authenticated: true,
    email: "buyer@example.test",
    accessType: "temporary",
  });

  actor = { id: "buyer-fixture-user", roles: [] };
  identityUnavailable = true;
  const lookupsBeforeIdentityFailure = fixture.counts.sessionLookups;
  const opensBeforeIdentityFailure = fixture.counts.previewOpens;
  const readsBeforeIdentityFailure = fixture.counts.publishedReads;
  const unavailableIdentityBuyer = await buyerModule.default(new Request(buyerUrl, {
    headers: { cookie: cookieHeader },
  }), { deploy: { context: "deploy-preview" } });
  assert.equal(unavailableIdentityBuyer.status, 503, "Identity failure is fail-closed");
  assert.equal(fixture.counts.sessionLookups, lookupsBeforeIdentityFailure, "Identity failure stops before session lookup");
  assert.equal(fixture.counts.previewOpens, opensBeforeIdentityFailure, "Identity failure stops before opening preview Blob storage");
  assert.equal(fixture.counts.publishedReads, readsBeforeIdentityFailure);
  identityUnavailable = false;

  fixture.sessionStoreUnavailable = true;
  const unavailableSessionStatus = await statusModule.default(new Request("https://unit-test.invalid/api/access/session", {
    method: "POST",
    headers: { ...origin, cookie: cookieHeader },
  }));
  assert.equal(unavailableSessionStatus.status, 503, "session-status store failure is fail-closed");
  const opensBeforeSessionFailure = fixture.counts.previewOpens;
  const readsBeforeSessionFailure = fixture.counts.publishedReads;
  const unavailableBuyer = await buyerModule.default(new Request(buyerUrl, {
    headers: { cookie: cookieHeader },
  }), { deploy: { context: "deploy-preview" } });
  assert.equal(unavailableBuyer.status, 503, "Buyer access fails closed when session lookup fails");
  assert.equal(fixture.counts.previewOpens, opensBeforeSessionFailure, "session-store failure happens before opening preview Blob storage");
  assert.equal(fixture.counts.publishedReads, readsBeforeSessionFailure, "session-store failure happens before reading published data");
  fixture.sessionStoreUnavailable = false;

  const buyerResponse = await buyerModule.default(new Request(buyerUrl, {
    headers: { cookie: cookieHeader },
  }), { deploy: { context: "deploy-preview" } });
  assert.equal(buyerResponse.status, 200, "the redeemed session authorizes the Buyer read");
  const buyerPayload = await buyerResponse.json();
  assert.equal(buyerPayload.schemaVersion, buyerProjection.BUYER_SCHEMA);
  assert.deepEqual(Object.keys(buyerPayload).sort(), [
    "displaySettings",
    "flow",
    "presentationPolicy",
    "pricingRules",
    "schemaVersion",
  ]);
  assert.equal(Object.hasOwn(buyerPayload, "source"), false);
  assert.equal(buyerResponse.headers.get("cache-control"), "no-store, max-age=0");
  assert.equal(fixture.counts.previewOpens, 1);
  assert.equal(fixture.counts.siteOpens, 0, "preview reads never open the production site store");
  assert.equal(fixture.counts.publishedReads, 1);

  const sessionToken = cookieHeader.slice(cookieHeader.indexOf("=") + 1);
  const session = fixture.sessions.get(sessionToken);
  session.expires_at = new Date(Date.now() - 1000).toISOString();
  const expiredStatus = await statusModule.default(new Request("https://unit-test.invalid/api/access/session", {
    method: "POST",
    headers: { ...origin, cookie: cookieHeader },
  }));
  assert.deepEqual(await expiredStatus.json(), { authenticated: false });
  const expiredBuyer = await buyerModule.default(new Request(buyerUrl, {
    headers: { cookie: cookieHeader },
  }), { deploy: { context: "deploy-preview" } });
  assert.equal(expiredBuyer.status, 403);
  assert.equal(fixture.counts.publishedReads, 1, "expired sessions are denied before published data is read");

  session.expires_at = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  session.revoked = true;
  const revokedBuyer = await buyerModule.default(new Request(buyerUrl, {
    headers: { cookie: cookieHeader },
  }), { deploy: { context: "deploy-preview" } });
  assert.equal(revokedBuyer.status, 403);
  assert.equal(fixture.counts.publishedReads, 1, "revoked sessions are denied before published data is read");
});
test("redemption refuses malformed store success without issuing a session cookie", async () => {
  const endpoint = await loadHandler("netlify/functions/access-redeem.mjs", {
    cookieForSession: accessTokens.cookieForSession,
    hashOpaqueToken: accessTokens.hashOpaqueToken,
    hasSameOrigin: accessHttp.hasSameOrigin,
    jsonResponse: accessHttp.jsonResponse,
    readJson: accessHttp.readJson,
    redeemGrant: async () => result,
  });
  let result;
  const token = accessTokens.createOpaqueToken();
  const valid = { ok: true, sessionToken: token, expiresAt: new Date(Date.now() + 60000) };
  for (result of [null, {}, { ...valid, ok: "true" }, { ...valid, sessionToken: "bad" },
    { ...valid, expiresAt: "invalid" }, { ...valid, expiresAt: null }]) {
    const response = await endpoint.default(new Request("https://site.test/api/access/redeem", {
      method: "POST", headers: { origin: "https://site.test", "content-type": "application/json" },
      body: JSON.stringify({ token }),
    }));
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("set-cookie"), null);
  }
});

test("grant delivery failure distinguishes confirmed and unconfirmed rollback", async () => {
  let outcome;
  const calls = [];
  const handler = await loadHandler("netlify/functions/access-grants.mjs", {
    validGrantCursor, getUser: async () => ({ id: "synthetic-admin" }),
    canIssueOrRevokeGrants: () => true,
    env: () => "configured", hasSameOrigin: accessHttp.hasSameOrigin,
    jsonResponse: accessHttp.jsonResponse, readJson: accessHttp.readJson,
    accessMailIsConfigured: () => true,
    sendAccessLink: async () => { throw new Error("transport timeout"); },
    ACCESS_SCOPE: "config",
    issueGrant: async ({ id, recipientEmail, expiresAt }) => ({ id, recipient_email: recipientEmail, scope: "config", expires_at: expiresAt }),
    listGrantPage: async () => ({grants:[],nextCursor:null}),
    revokeGrant: async (args) => {
      calls.push(args);
      if (outcome instanceof Error) throw outcome;
      return outcome;
    },
    ACCESS_TTL_SECONDS: 60, createId: () => "synthetic-grant",
    createOpaqueToken: accessTokens.createOpaqueToken,
    hashOpaqueToken: accessTokens.hashOpaqueToken,
    normalizeRecipientEmail: accessTokens.normalizeRecipientEmail,
  });
  for (const [value, status, error] of [
    [true, 502, "access_email_delivery_failed"],
    [false, 503, "access_grant_rollback_unconfirmed"],
    [new Error("synthetic store failure"), 503, "access_grant_rollback_unconfirmed"],
  ]) {
    outcome = value;
    const response = await handler.default(new Request("https://site.test/api/access/grants", {
      method: "POST", headers: { origin: "https://site.test", "content-type": "application/json" },
      body: JSON.stringify({ email: "synthetic@example.test" }),
    }));
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), { error });
  }
  assert.deepEqual(calls, Array(3).fill({ grantId: "synthetic-grant", revokedBy: "synthetic-admin" }));
});

test("grant mail is never sent without matching persisted grant confirmation", async () => {
  let stored, sent = 0, rollbackResult = true;
  const rollbacks = [];
  const endpoint = await loadHandler("netlify/functions/access-grants.mjs", {
    getUser: async () => ({ id: "synthetic-admin" }), canIssueOrRevokeGrants: () => true,
    env: () => "configured", hasSameOrigin: accessHttp.hasSameOrigin,
    jsonResponse: accessHttp.jsonResponse, readJson: accessHttp.readJson,
    accessMailIsConfigured: () => true, sendAccessLink: async () => { sent++; },
    issueGrant: async (input) => typeof stored === "function" ? stored(input) : stored,
    listGrantPage: async () => ({grants:[],nextCursor:null}), revokeGrant: async (args) => {
      rollbacks.push(args);
      if (rollbackResult instanceof Error) throw rollbackResult;
      return rollbackResult;
    },
    ACCESS_SCOPE: "config", ACCESS_TTL_SECONDS: 60, createId: () => "grant-id",
    createOpaqueToken: accessTokens.createOpaqueToken, hashOpaqueToken: accessTokens.hashOpaqueToken,
    normalizeRecipientEmail: accessTokens.normalizeRecipientEmail,
  });
  const valid = ({ id, recipientEmail, expiresAt }) => ({
    id, recipient_email: recipientEmail, scope: "config", expires_at: expiresAt
  });
  for (stored of [null, {}, () => ({ id: "other" }),
    input => ({ ...valid(input), scope: "admin" }),
    input => ({ ...valid(input), expires_at: null })]) {
    const before = rollbacks.length;
    const response = await endpoint.default(new Request("https://site.test/api/access/grants", {
      method: "POST", headers: { origin: "https://site.test", "content-type": "application/json" },
      body: JSON.stringify({ email: "synthetic@example.test" }),
    }));
    assert.equal(response.status, 503);
    assert.equal(sent, 0);
    assert.equal(rollbacks.length - before, typeof stored === "function" && stored({ id: "grant-id" }).id === "grant-id" ? 1 : 0,
      "only the request's own confirmed grant identity may be revoked");
  }
  assert.deepEqual(rollbacks, Array(2).fill({ grantId: "grant-id", revokedBy: "synthetic-admin" }));
  stored = input => ({ ...valid(input), scope: "admin" });
  for (rollbackResult of [false, new Error("synthetic rollback failure")]) {
    const response = await endpoint.default(new Request("https://site.test/api/access/grants", {
      method: "POST", headers: { origin: "https://site.test", "content-type": "application/json" },
      body: JSON.stringify({ email: "synthetic@example.test" })
    }));
    assert.equal(response.status, 503, "unconfirmed rollback remains fail-closed");
    assert.deepEqual(await response.json(), { error: "access_store_unconfirmed" });
    assert.equal(sent, 0, "no invitation is sent after an unconfirmed insert");
  }
  stored = valid;
  const response = await endpoint.default(new Request("https://site.test/api/access/grants", {
    method: "POST", headers: { origin: "https://site.test", "content-type": "application/json" },
    body: JSON.stringify({ email: "synthetic@example.test" }),
  }));
  assert.equal(response.status, 201);
  assert.equal(sent, 1);
});

test("revocation requires an affirmative store result for the requested grant", async () => {
  let outcome;
  const handler = await loadHandler("netlify/functions/access-grants.mjs", {
    getUser: async () => ({ id: "synthetic-admin" }), canIssueOrRevokeGrants: () => true,
    hasSameOrigin: accessHttp.hasSameOrigin, jsonResponse: accessHttp.jsonResponse,
    readJson: accessHttp.readJson,
    revokeGrant: async ({ grantId, revokedBy }) => {
      assert.equal(grantId, "synthetic-grant");
      assert.equal(revokedBy, "synthetic-admin");
      if (outcome instanceof Error) throw outcome;
      return outcome;
    },
  });
  for (const [value, status, body] of [
    [true, 200, { ok: true, grantId: "synthetic-grant" }],
    [false, 404, { error: "grant_not_active" }],
    [{ ok: true }, 503, { error: "access_store_unavailable" }],
    [undefined, 503, { error: "access_store_unavailable" }],
    [new Error("private"), 503, { error: "access_store_unavailable" }],
  ]) {
    outcome = value;
    const response = await handler.default(new Request("https://site.test/api/access/grants", {
      method: "DELETE", headers: { origin: "https://site.test", "content-type": "application/json" },
      body: JSON.stringify({ grantId: "synthetic-grant" }),
    }));
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), body);
  }
});

test("Gmail delivery requires an affirmative message receipt", async (t) => {
  const settings = {
    GMAIL_OAUTH_CLIENT_ID: "synthetic-client",
    GMAIL_OAUTH_CLIENT_SECRET: "synthetic-secret",
    GMAIL_OAUTH_REFRESH_TOKEN: "synthetic-refresh",
    GMAIL_SENDER_EMAIL: "sender@example.test",
    ACCESS_PUBLIC_ORIGIN: "https://example.test",
  };
  const previous = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  Object.assign(process.env, settings);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  let receipt = () => Response.json({ id: "synthetic-message-id" });
  let sent = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (String(url) === "https://oauth2.googleapis.com/token") {
      return Response.json({ access_token: "synthetic-access-token" });
    }
    assert.equal(String(url), "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    assert.equal(options.headers.Authorization, "Bearer synthetic-access-token");
    sent++;
    return receipt();
  });
  const send = () => sendAccessLink({ recipientEmail: "buyer@example.test", token: "synthetic-token" });
  await send();
  for (const response of [
    () => Response.json({}),
    () => Response.json({ id: "  " }),
    () => Response.json({ id: 12 }),
    () => new Response("invalid json", { status: 200 }),
  ]) {
    receipt = response;
    await assert.rejects(send, /gmail_send_unconfirmed/);
  }
  receipt = () => new Response("", { status: 503 });
  await assert.rejects(send, /gmail_send_failed/);
  assert.equal(sent, 6);
});

test("grant management enforces the real role policy for list, issue and revoke", async () => {
  let actor = null;
  const calls = [];
  const handler = await loadHandler("netlify/functions/access-grants.mjs", {
    validGrantCursor, getUser: async () => actor,
    canIssueOrRevokeGrants: identityPolicy.canIssueOrRevokeGrants,
    hasSameOrigin: accessHttp.hasSameOrigin, jsonResponse: accessHttp.jsonResponse,
    readJson: accessHttp.readJson, env: () => "synthetic-configured",
    accessMailIsConfigured: () => true,
    sendAccessLink: async ({ recipientEmail }) => { calls.push("mail"); assert.equal(recipientEmail, "buyer@example.test"); },
    listGrantPage: async before => { calls.push("list"); assert.equal(before, null); return {grants:[],nextCursor:null}; },
    issueGrant: async ({ id, recipientEmail, expiresAt, issuedBy }) => {
      calls.push("issue");
      assert.equal(issuedBy, actor.id);
      return { id, recipient_email: recipientEmail, scope: accessTokens.ACCESS_SCOPE, expires_at: expiresAt };
    },
    revokeGrant: async ({ grantId, revokedBy }) => {
      calls.push("revoke"); assert.equal(grantId, "synthetic-grant"); assert.equal(revokedBy, actor.id); return true;
    },
    ACCESS_SCOPE: accessTokens.ACCESS_SCOPE, ACCESS_TTL_SECONDS: 60,
    createId: () => "synthetic-grant", createOpaqueToken: accessTokens.createOpaqueToken,
    hashOpaqueToken: accessTokens.hashOpaqueToken, normalizeRecipientEmail: accessTokens.normalizeRecipientEmail,
  });
  const cases = [
    [null, 401], [{ id: "viewer", roles: ["buyer"] }, 403],
    [{ roles: ["admin"] }, 403], [{ id: "admin", roles: ["admin"] }, null],
    [{ id: "staff", app_metadata: { roles: ["staff"] } }, null],
  ];
  for (const [user, denied] of cases) {
    actor = user;
    for (const [method, success, expectedCalls, body] of [
      ["GET", 200, ["list"]], ["POST", 201, ["issue", "mail"], { email: "buyer@example.test" }],
      ["DELETE", 200, ["revoke"], { grantId: "synthetic-grant" }],
    ]) {
      calls.length = 0;
      const response = await handler.default(new Request("https://site.test/api/access/grants", {
        method, headers: { origin: "https://site.test", "content-type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }));
      assert.equal(response.status, denied ?? success, method + " " + (user?.id || "anonymous"));
      assert.deepEqual(calls, denied ? [] : expectedCalls, "authorization precedes storage and mail");
    }
  }
});
