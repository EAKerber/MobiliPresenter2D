import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const url = process.env.M2D_TEST_POSTGRES_URL;

test("temporary access lifecycle against an isolated PostgreSQL database", { skip: !url }, async (t) => {
  const target = new URL(url);
  assert.equal(target.protocol, "postgresql:");
  assert.ok(["127.0.0.1", "localhost"].includes(target.hostname), "only loopback databases are allowed");
  assert.match(target.pathname, /^\/m2d_test_[a-z0-9_]+$/, "use a disposable test database");
  assert.ok(target.port && Number(target.port) > 0, "an explicit port is required");
  assert.equal(target.search, "", "connection options are controlled by the test");
  const { default: pg } = await import("pg");
  const OriginalPool = pg.Pool;
  const owner = new OriginalPool({ connectionString: url, ssl: false });
  const runtimePools = [];
  const previousUrl = process.env.DATABASE_URL;
  const previousGateSecret = process.env.ACCESS_GATE_SECRET;
  t.after(async () => {
    await Promise.all(runtimePools.map((pool) => pool.end()));
    await owner.end();
    pg.Pool = OriginalPool;
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
    if (previousGateSecret === undefined) delete process.env.ACCESS_GATE_SECRET;
    else process.env.ACCESS_GATE_SECRET = previousGateSecret;
  });
  const existing = await owner.query("SELECT to_regnamespace('access_control') AS schema");
  assert.equal(existing.rows[0].schema, null, "test database must be empty");
  const migration = await readFile(new URL("../netlify/access/migrations/20261012202813_temporary_access_v1.sql", import.meta.url), "utf8");
  await owner.query(migration);
  // The disposable database may lack Supabase's API roles. Create them only
  // inside a transaction and roll back both roles and synthetic fixture writes.
  const validation = await owner.connect();
  try {
    await validation.query("BEGIN");
    await validation.query(`DO $roles$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    END $roles$;`);
    const boundary = await readFile(new URL("./sql/md006-access-lifecycle-rollback.sql", import.meta.url), "utf8");
    await validation.query(boundary);
  } finally {
    try { await validation.query("ROLLBACK"); } finally { validation.release(); }
  }
  const leftover = await owner.query(
    "SELECT count(*)::int AS count FROM access_control.access_grants WHERE issued_by_identity_id = $1",
    ["md006-synthetic"],
  );
  assert.equal(leftover.rows[0].count, 0, "rollback-only proof must leave no synthetic grants");

  // Only the test adapter disables TLS for the loopback service.
  pg.Pool = class extends OriginalPool {
    constructor(options) {
      super({ ...options, ssl: false, options: "-c role=access_runtime" });
      runtimePools.push(this);
    }
  };
  process.env.DATABASE_URL = url;
  const store = await import("../netlify/access/postgres-store.mjs");
  const tokens = await import("../netlify/access/tokens.mjs");
  async function issue() {
    const token = tokens.createOpaqueToken();
    const id = tokens.createId();
    await store.issueGrant({
      id, recipientEmail: "buyer@example.test", tokenHash: tokens.hashOpaqueToken(token),
      issuedBy: "synthetic-admin", expiresAt: new Date(Date.now() + 3600000),
    });
    return { id, token };
  }
  const grant = await issue();
  const results = await Promise.all([
    store.redeemGrant({ grantToken: grant.token }),
    store.redeemGrant({ grantToken: grant.token }),
  ]);
  assert.equal(results.filter((result) => result.ok).length, 1);
  const session = results.find((result) => result.ok).sessionToken;
  assert.equal((await store.findActiveSession(session)).recipient_email, "buyer@example.test");
  const stored = await owner.query("SELECT token_hash FROM access_control.access_sessions WHERE grant_id = $1", [grant.id]);
  assert.equal(stored.rowCount, 1);
  assert.equal(stored.rows[0].token_hash, tokens.hashOpaqueToken(session));
  assert.equal(await store.revokeGrant({ grantId: grant.id, revokedBy: "synthetic-admin" }), true);
  assert.equal(await store.findActiveSession(session), null);
  assert.equal((await store.redeemGrant({ grantToken: grant.token })).ok, false);

  const logout = await issue();
  const redeemed = await store.redeemGrant({ grantToken: logout.token });
  assert.equal(redeemed.ok, true);
  assert.equal(await store.revokeSession(redeemed.sessionToken), true);
  assert.equal(await store.findActiveSession(redeemed.sessionToken), null);

  // A grant can expire while redemption waits for a concurrent row lock.
  const waiting = await issue();
  const locker = await owner.connect();
  let pending;
  try {
    await locker.query("BEGIN");
    const deadline = await locker.query(
      "UPDATE access_control.access_grants SET expires_at = clock_timestamp() + interval '3 seconds' WHERE id = $1 RETURNING expires_at",
      [waiting.id],
    );
    pending = store.redeemGrant({ grantToken: waiting.token });
    let blocked = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      const state = await owner.query(
        "SELECT 1 FROM pg_stat_activity WHERE application_name = 'mobilipresenter2d-access' AND wait_event_type = 'Lock'",
      );
      if (state.rowCount) { blocked = true; break; }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.equal(blocked, true, "redemption must wait for the grant lock");
    await locker.query("SELECT pg_sleep(GREATEST(0, EXTRACT(EPOCH FROM ($1::timestamptz - clock_timestamp()))) + 0.1)", [deadline.rows[0].expires_at]);
    await locker.query("COMMIT");
    assert.equal((await pending).ok, false, "expiry must be checked after acquiring the lock");
  } finally {
    await locker.query("ROLLBACK");
    locker.release();
    if (pending) await pending;
  }
  const expired = await issue();
  await owner.query("UPDATE access_control.access_grants SET created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' WHERE id = $1", [expired.id]);
  assert.equal((await store.redeemGrant({ grantToken: expired.token })).ok, false);
  assert.equal(await store.findActiveSession("invalid"), null);
  // Exercise the real HTTP handlers and database with synthetic identity/mail providers.
  const handlerUrl = new URL("../netlify/functions/access-grants.mjs", import.meta.url);
  let actor = null;
  let deliveredToken;
  let deliveryFails = false;
  const providers = {
    getUser: async () => actor,
    accessMailIsConfigured: () => true,
    sendAccessLink: async ({ token }) => {
      if (deliveryFails) throw new Error("synthetic delivery failure");
      deliveredToken = token;
    },
  };
  globalThis.__m2dAccessProviders = providers;
  let grants;
  try {
    let source = await readFile(handlerUrl, "utf8");
    source = source.replace('import { getUser } from "@netlify/identity";',
      'const { getUser, accessMailIsConfigured, sendAccessLink } = globalThis.__m2dAccessProviders;');
    source = source.replace('import { accessMailIsConfigured, sendAccessLink } from "../access/gmail.mjs";', "");
    source = source.replace(/from "(\.\.\/access\/[^"]+)";/g,
      (_match, relative) => 'from "' + new URL(relative, handlerUrl).href + '";');
    grants = (await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"))).default;
  } finally {
    delete globalThis.__m2dAccessProviders;
  }
  const redeemHttp = (await import("../netlify/functions/access-redeem.mjs")).default;
  const statusHttp = (await import("../netlify/functions/access-session-status.mjs")).default;
  const logoutHttp = (await import("../netlify/functions/access-session-logout.mjs")).default;
  // Run the actual Buyer handler against the real runtime-role session store.
  // Only Identity and Blob storage are synthetic. No production store is available.
  const { createLocalBuyerFixture } = await import("./ci/local-buyer-config-fixture.mjs");
  const fixture = createLocalBuyerFixture();
  let blobOpens = 0;
  let blobReads = 0;
  globalThis.__m2dBuyerSessionProviders = {
    getUser: async () => null,
    getStore: () => { throw new Error("production store forbidden"); },
    getDeployStore: (options) => {
      assert.deepEqual(options, { name: "configurator-settings", consistency: "strong" });
      blobOpens++;
      return { getWithMetadata: async (key, options) => {
        assert.equal(key, "published");
        assert.deepEqual(options, { type: "text", consistency: "strong" });
        blobReads++;
        return { data: JSON.stringify(fixture.administration), etag: '"synthetic-v5"' };
      } };
    },
  };
  let buyerHttp;
  try {
    const handlerUrl = new URL("../netlify/functions/buyer-configuration.mjs", import.meta.url);
    let source = await readFile(handlerUrl, "utf8");
    const blobImport = 'import { getDeployStore, getStore } from "@netlify/blobs";';
    const identityImport = 'import { getUser } from "@netlify/identity";';
    assert.ok(source.includes(blobImport) && source.includes(identityImport));
    source = source.replace(blobImport, 'const { getDeployStore, getStore, getUser } = globalThis.__m2dBuyerSessionProviders;')
      .replace(identityImport, "")
      .replace(/from "(\.\.?\/[^"]+)";/g, (_match, relative) => 'from "' + new URL(relative, handlerUrl).href + '";');
    buyerHttp = (await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"))).default;
  } finally {
    delete globalThis.__m2dBuyerSessionProviders;
  }
  // Compose the real edge gate and internal check with the runtime-role store.
  // The edge-to-function transport and Identity provider stay local.
  const checkHttp = (await import("../netlify/functions/access-check.mjs")).default;
  const gateUrl = new URL("../netlify/edge-functions/access-gate.mjs", import.meta.url);
  const gateSecret = "synthetic-local-gate-secret";
  process.env.ACCESS_GATE_SECRET = gateSecret;
  let edgeSecret = gateSecret;
  let checkCalls = 0;
  let nextCalls = 0;
  globalThis.__m2dEdgeProviders = {
    getUser: async () => null,
    Netlify: { env: { get: (name) => name === "ACCESS_GATE_SECRET" ? edgeSecret : undefined } },
    fetch: async (url, options) => {
      assert.equal(String(url), "https://example.test/.netlify/functions/access-check");
      assert.equal(options.cache, "no-store");
      checkCalls++;
      return checkHttp(new Request(url, options));
    },
  };
  let gate;
  try {
    let source = await readFile(gateUrl, "utf8");
    const identityImport = 'import { getUser } from "@netlify/identity";';
    assert.ok(source.includes(identityImport));
    source = source.replace(identityImport, 'const { getUser, Netlify, fetch } = globalThis.__m2dEdgeProviders;')
      .replace(/from "(\.\.\/access\/[^"]+)";/g,
        (_match, relative) => 'from "' + new URL(relative, gateUrl).href + '";');
    gate = (await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"))).default;
  } finally {
    delete globalThis.__m2dEdgeProviders;
  }
  const gateRequest = (sessionCookie) => gate(
    new Request("https://example.test/config/", { headers: sessionCookie ? { cookie: sessionCookie } : {} }),
    { next: async () => { nextCalls++; return new Response("private page"); } },
  );
  const origin = "https://example.test";
  const request = (path, method, body, cookie, requestOrigin = origin) => new Request(origin + path, {
    method, headers: {
      origin: requestOrigin, "content-type": "application/json", ...(cookie ? { cookie } : {}),
    }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  assert.equal((await grants(request("/api/access/grants", "POST", { email: "buyer@example.test" }))).status, 401);
  actor = { id: "synthetic-admin", roles: ["admin"] };
  assert.equal((await grants(request("/api/access/grants", "POST", { email: "buyer@example.test" }, null, "https://other.test"))).status, 403);
  const created = await grants(request("/api/access/grants", "POST", { email: "buyer@example.test" }));
  assert.equal(created.status, 201);
  const { grantId } = await created.json();
  assert.ok(tokens.hashOpaqueToken(deliveredToken));
  const persisted = await owner.query("SELECT token_hash FROM access_control.access_grants WHERE id = $1", [grantId]);
  assert.equal(persisted.rows[0].token_hash, tokens.hashOpaqueToken(deliveredToken));
  assert.equal((await redeemHttp(request("/api/access/redeem", "POST", { token: deliveredToken }, null, "https://other.test"))).status, 403);
  // Two independent HTTP requests race through the actual runtime-role store.
  const attempts = await Promise.all([0, 1].map(() =>
    redeemHttp(request("/api/access/redeem", "POST", { token: deliveredToken }))));
  assert.deepEqual(attempts.map((result) => result.status).sort(), [200, 400]);
  const response = attempts.find((result) => result.status === 200);
  const rejected = attempts.find((result) => result.status === 400);
  assert.equal(rejected.headers.get("set-cookie"), null);
  const sessions = await owner.query(
    "SELECT count(*)::int AS count FROM access_control.access_sessions WHERE grant_id = $1", [grantId],
  );
  assert.equal(sessions.rows[0].count, 1, "concurrent HTTP redemption creates one session");
  assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
  const setCookie = response.headers.get("set-cookie");
  for (const flag of ["HttpOnly", "Secure", "SameSite=Lax"]) assert.ok(setCookie.includes(flag));
  const cookie = setCookie.split(";")[0];
  const allowedPage = await gateRequest(cookie);
  assert.equal(allowedPage.status, 200, "a redeemed session passes the real edge check");
  assert.equal(allowedPage.headers.get("cache-control"), "private, no-store, max-age=0");
  assert.equal(nextCalls, 1);
  const invalidPage = await gateRequest(tokens.ACCESS_COOKIE_NAME + "=invalid");
  assert.equal(invalidPage.status, 302);
  assert.equal(invalidPage.headers.get("location"), "https://example.test/access/");
  assert.equal(nextCalls, 1, "invalid sessions cannot reach the private page");
  edgeSecret = undefined;
  const beforeMissingSecret = checkCalls;
  assert.equal((await gateRequest(cookie)).status, 503, "missing edge secret fails closed");
  assert.equal(checkCalls, beforeMissingSecret);
  edgeSecret = "wrong-local-secret";
  assert.equal((await gateRequest(cookie)).status, 503, "a rejected internal check fails closed");
  assert.equal(nextCalls, 1);
  edgeSecret = gateSecret;
  const status = () => statusHttp(request("/api/access/session/status", "POST", undefined, cookie));
  assert.deepEqual(await (await status()).json(), { authenticated: true, email: "buyer@example.test", accessType: "temporary" });
  const buyer = (sessionCookie) => buyerHttp(
    request("/api/buyer-configuration", "GET", undefined, sessionCookie),
    { deploy: { context: "deploy-preview" } },
  );
  const buyerResponse = await buyer(cookie);
  assert.equal(buyerResponse.status, 200, "redeemed database session opens the Buyer projection");
  assert.equal(buyerResponse.headers.get("cache-control"), "no-store, max-age=0");
  assert.deepEqual(await buyerResponse.json(), fixture.payload, "only the validated Buyer projection is returned");
  assert.equal(blobOpens, 1);
  assert.equal(blobReads, 1);
  assert.equal((await buyer(tokens.ACCESS_COOKIE_NAME + "=invalid")).status, 401);
  assert.equal(blobOpens, 1, "invalid sessions are denied before opening Blob storage");
  assert.equal((await redeemHttp(request("/api/access/redeem", "POST", { token: deliveredToken }))).status, 400);
  const loggedOut = await logoutHttp(request("/api/access/session/logout", "POST", undefined, cookie));
  assert.equal(loggedOut.status, 200);
  assert.match(loggedOut.headers.get("set-cookie"), /Max-Age=0/);
  assert.deepEqual(await (await status()).json(), { authenticated: false });
  assert.equal((await buyer(cookie)).status, 401, "logged-out database sessions cannot read Buyer data");
  assert.equal((await gateRequest(cookie)).status, 302, "logout immediately closes the private page");
  assert.equal(nextCalls, 1);
  assert.equal(blobOpens, 1, "logout denial precedes Blob access");
  assert.equal(blobReads, 1);
  const revoked = await grants(request("/api/access/grants", "DELETE", { grantId }));
  assert.equal(revoked.status, 200);
  assert.deepEqual(await revoked.json(), { ok: true, grantId });
  assert.equal((await grants(request("/api/access/grants", "DELETE", { grantId }))).status, 404);
  // Staff can administer temporary grants without acquiring Admin privileges.
  // A customer role cannot list, issue or revoke grants.
  actor = { id: "synthetic-customer", roles: ["buyer"] };
  assert.equal((await grants(request("/api/access/grants", "GET"))).status, 403);
  assert.equal((await grants(request("/api/access/grants", "POST", { email: "staff-buyer@example.test" }))).status, 403);
  assert.equal((await grants(request("/api/access/grants", "DELETE", { grantId }))).status, 403);
  actor = { id: "synthetic-staff", app_metadata: { roles: ["staff"] } };
  const staffCreated = await grants(request("/api/access/grants", "POST", { email: "staff-buyer@example.test" }));
  assert.equal(staffCreated.status, 201);
  const staffResult = await staffCreated.json();
  const staffToken = deliveredToken;
  assert.equal(JSON.stringify(staffResult).includes(staffToken), false);
  const staffList = await grants(request("/api/access/grants", "GET"));
  assert.equal(staffList.status, 200);
  const listed = (await staffList.json()).grants;
  assert.ok(listed.some((item) => item.id === staffResult.grantId && item.issued_by_identity_id === "synthetic-staff"));
  assert.equal(JSON.stringify(listed).includes(staffToken), false);
  assert.equal(JSON.stringify(listed).includes(tokens.hashOpaqueToken(staffToken)), false);
  const staffRedeem = await redeemHttp(request("/api/access/redeem", "POST", { token: staffToken }));
  assert.equal(staffRedeem.status, 200);
  const staffCookie = staffRedeem.headers.get("set-cookie").split(";")[0];
  const staffStatus = () => statusHttp(request("/api/access/session/status", "POST", undefined, staffCookie));
  assert.equal((await (await staffStatus()).json()).authenticated, true);
  assert.equal((await buyer(staffCookie)).status, 200, "a Staff-issued grant opens the Buyer projection");
  assert.equal((await gateRequest(staffCookie)).status, 200, "a Staff-issued grant opens the private page");
  assert.equal(nextCalls, 2);
  assert.equal(blobOpens, 2);
  const staffRevoke = await grants(request("/api/access/grants", "DELETE", { grantId: staffResult.grantId }));
  assert.equal(staffRevoke.status, 200);
  assert.deepEqual(await (await staffStatus()).json(), { authenticated: false });
  assert.equal((await buyer(staffCookie)).status, 401, "revocation invalidates Buyer access immediately");
  assert.equal((await gateRequest(staffCookie)).status, 302, "revocation immediately closes the private page");
  assert.equal(nextCalls, 2);
  assert.equal(blobOpens, 2, "revocation denial precedes Blob access");
  assert.equal(blobReads, 2);
  const staffStored = await owner.query("SELECT revoked_by_identity_id FROM access_control.access_grants WHERE id = $1", [staffResult.grantId]);
  assert.equal(staffStored.rows[0].revoked_by_identity_id, "synthetic-staff");
  actor = { id: "synthetic-admin", roles: ["admin"] };
  deliveryFails = true;
  assert.equal((await grants(request("/api/access/grants", "POST", { email: "failure@example.test" }))).status, 502);
  const failed = await owner.query(
    "SELECT revoked_at FROM access_control.access_grants WHERE recipient_email = $1", ["failure@example.test"],
  );
  assert.equal(failed.rowCount, 1);
  assert.ok(failed.rows[0].revoked_at, "failed delivery must revoke the issued grant");
});
