const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const workflow = name => readFileSync(join(__dirname, "../../.github/workflows", name), "utf8");

test("ARC-13 cancels superseded PR runs but preserves push validation", () => {
  const source = workflow("arc13-inventory-integrity.yml");
  assert.ok(source.includes("group: arc13-inventory-${{ github.event.pull_request.number || github.ref }}"));
  assert.ok(source.includes("cancel-in-progress: ${{ github.event_name == 'pull_request' }}"));
  assert.match(source, /^  push:/m);
  assert.ok(source.includes("node --test tests/ci/admin-static-copy.test.cjs tests/ci/public-gate-concurrency.test.cjs"));
});

test("NAV-005 runs each revision without readiness reruns or stale browsers", () => {
  const source = workflow("nav005-public-header-browser.yml");
  assert.ok(source.includes("types: [opened, reopened, synchronize]"));
  assert.doesNotMatch(source, /ready_for_review|pull_request\.draft|github\.event\.action/);
  assert.ok(source.includes("group: nav005-public-header-${{ github.event.pull_request.number }}"));
  assert.ok(source.includes("cancel-in-progress: true"));
});
