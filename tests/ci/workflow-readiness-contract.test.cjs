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
