const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const workflows = [
  'arc13-inventory-integrity.yml',
  'development-arc03-prototype-semantic.yml',
  'development-public-menu-legacy-semantic.yml',
  'development-viewer-nav005-semantic.yml',
];

for (const name of workflows) {
  test(name + ' checks every revision without rerunning on review readiness', () => {
    const source = readFileSync(join(__dirname, '../../.github/workflows', name), 'utf8');
    assert.match(source, /types: \[opened, reopened, synchronize\]/);
    assert.doesNotMatch(source, /ready_for_review|pull_request\.draft|github\.event\.action/);
    assert.match(source, /^  push:/m);
  });
}

test("ARC-13 cancels superseded PR runs while preserving branch push validation", () => {
  const source = readFileSync(join(__dirname, "../../.github/workflows/arc13-inventory-integrity.yml"), "utf8");
  assert.ok(source.includes("group: arc13-inventory-${{ github.event.pull_request.number || github.ref }}"));
  assert.ok(source.includes("cancel-in-progress: ${{ github.event_name == 'pull_request' }}"));
});

test("NAV-005 checks each PR revision without repeating on readiness or running stale browsers", () => {
  const source = readFileSync(join(__dirname, "../../.github/workflows/nav005-public-header-browser.yml"), "utf8");
  assert.ok(source.includes("types: [opened, reopened, synchronize]"));
  assert.doesNotMatch(source, /ready_for_review|pull_request\.draft|github\.event\.action/);
  assert.ok(source.includes("group: nav005-public-header-${{ github.event.pull_request.number }}"));
  assert.ok(source.includes("cancel-in-progress: true"));
});
test("readiness checks run when any inspected workflow changes", () => {
  const source = readFileSync(join(__dirname, "../../.github/workflows/arc13-inventory-integrity.yml"), "utf8")
    .replace(/\r\n/g, "\n");
  const triggers = ["push", "pull_request"].map(name => {
    const match = source.match(new RegExp("^  " + name + ":\\n([\\s\\S]*?)(?=^  \\w+:|^permissions:)", "m"));
    assert.ok(match, name + " trigger exists");
    return match[1];
  });
  for (const name of [...workflows, "nav005-public-header-browser.yml"]) {
    for (const trigger of triggers) {
      assert.ok(trigger.includes("'.github/workflows/" + name + "'"), name + " triggers readiness verification");
    }
  }
  assert.ok(source.includes("node --test tests/ci/workflow-readiness-contract.test.cjs"));
});
