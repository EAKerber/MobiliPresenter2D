const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

for (const workflow of ['buyer-configuration-boundary.yml', 'viewer-base-price-contract-gate.yml']) {
  test(workflow + ' watches the shared V5 preflight on both events', () => {
    const source = readFileSync(join(__dirname, '..', '..', '.github', 'workflows', workflow), 'utf8');
    const lines = source.split(/\r?\n/);
    for (const event of ['pull_request', 'push']) {
      const start = lines.indexOf('  ' + event + ':');
      assert.notEqual(start, -1, 'missing ' + event);
      let end = start + 1;
      while (end < lines.length && !/^  [^\s#]/.test(lines[end]) && !/^[^\s#]/.test(lines[end])) end++;
      const section = lines.slice(start, end);
      for (const path of ['app/tools/v5-publication-preflight.js', 'tests/ci/v5-preflight-trigger-contract.test.cjs']) {
        assert(section.includes("      - '" + path + "'"), event + ' must watch ' + path);
      }
    }
    assert(source.includes('node --test tests/ci/v5-preflight-trigger-contract.test.cjs'));
  });
}
