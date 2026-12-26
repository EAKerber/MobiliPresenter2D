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
  t.after(async () => {
    await Promise.all(runtimePools.map((pool) => pool.end()));
    await owner.end();
    pg.Pool = OriginalPool;
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
  });
  const existing = await owner.query("SELECT to_regnamespace('access_control') AS schema");
  assert.equal(existing.rows[0].schema, null, "test database must be empty");
  const migration = await readFile(new URL("../netlify/access/migrations/20261012202813_temporary_access_v1.sql", import.meta.url), "utf8");
  await owner.query(migration);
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
});
