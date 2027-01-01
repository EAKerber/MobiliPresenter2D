import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("recorded gate sample distinguishes absent refs from unprotected refs", () => {
  const sample = JSON.parse(readFileSync("docs/architecture/ci/v10-live-gate-snapshot-20270101.json", "utf8"));
  assert.equal(sample.schema, "M2DLiveGateSnapshot/1");
  assert.ok(Number.isFinite(Date.parse(sample.observedAt)));
  assert.equal(sample.refs.length, 4);
  for (const ref of sample.refs) {
    if (ref.branchRead === "not_found") {
      assert.equal(ref.sha, undefined);
      continue;
    }
    assert.equal(ref.branchRead, "ok");
    assert.match(ref.sha, /^[a-f0-9]{40}$/);
    assert.equal(typeof ref.protected, "boolean");
    assert.equal(ref.rulesRead, "ok");
    assert.equal(ref.checksRead, "ok");
    assert.equal(ref.commitStatusRead, "ok");
    assert.ok(Array.isArray(ref.rules));
    assert.equal(ref.checkRuns.length, ref.checkRunsTotal);
    if (!ref.protected && ref.rules.length === 0) {
      assert.equal(ref.classicProtectionRead, "not_protected");
      assert.equal(ref.classicRequiredChecks, null);
    }
  }
});
