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

test('offline V5 migration and inspection guards remain reachable on both events', () => {
  const source = readFileSync(join(__dirname, '..', '..', '.github', 'workflows', 'buyer-configuration-boundary.yml'), 'utf8');
  const lines = source.split(/\r?\n/);
  const files = [
    'app/tools/test-v5-publication-inspection.js',
    'app/tools/test-v5-publication-migration.js',
    'app/tools/test-legacy-stage-repair.js'
  ];
  for (const event of ['pull_request', 'push']) {
    const start = lines.indexOf('  ' + event + ':');
    assert.notEqual(start, -1);
    let end = start + 1;
    while (end < lines.length && !/^  [^\s#]/.test(lines[end]) && !/^[^\s#]/.test(lines[end])) end++;
    for (const file of files) assert(lines.slice(start, end).includes("      - '" + file + "'"), event + ' must watch ' + file);
  }
  for (const file of files) assert(source.includes('node ' + file), 'missing execution of ' + file);
});

test('configuration boundary runs on code changes without repeating on readiness alone', () => {
  const source = readFileSync(join(__dirname, '..', '..', '.github', 'workflows',
    'buyer-configuration-boundary.yml'), 'utf8');
  const types = source.match(/^    types: \[([^\]]+)\]/m);
  assert.ok(types);
  assert.deepEqual(types[1].split(',').map(value => value.trim()), ['opened', 'reopened', 'synchronize']);
  assert.doesNotMatch(source, /pull_request\.draft|ready_for_review/);
  assert.match(source, /push:\s*\r?\n    branches: \[main, development\]/);
});

test('configuration gate watches the direct local imports of both protected endpoints', () => {
  const {posix} = require('node:path');
  const root = join(__dirname, '..', '..');
  const source = readFileSync(join(root, '.github/workflows/buyer-configuration-boundary.yml'), 'utf8');
  const endpoints = ['netlify/functions/configuration.mjs', 'netlify/functions/buyer-configuration.mjs'];
  const inputs = endpoints.flatMap(endpoint => [
    endpoint,
    ...Array.from(readFileSync(join(root, endpoint), 'utf8').matchAll(/from\s*["'](\.[^"']+)["']/g),
      match => posix.normalize(posix.join(posix.dirname(endpoint), match[1])))
  ]);
  for (const event of ['pull_request', 'push']) {
    const section = source.split('  ' + event + ':')[1]?.split(/\n  [a-z_]+:/)[0];
    assert.ok(section, 'missing ' + event);
    const patterns = Array.from(section.matchAll(/^      - '([^']+)'/gm), match => match[1]);
    for (const input of new Set(inputs)) {
      let covered = false;
      for (const pattern of patterns) {
        const negative = pattern.startsWith('!');
        const path = negative ? pattern.slice(1) : pattern;
        if (path === input || (path.endsWith('/**') && input.startsWith(path.slice(0, -2)))) covered = !negative;
      }
      assert.ok(covered, event + ' must watch protected endpoint input ' + input);
    }
  }
});

test('Viewer price gate executes shared scene and V5 contracts on changes to their inputs', () => {
  const source = readFileSync(join(__dirname, '..', '..', '.github', 'workflows',
    'viewer-base-price-contract-gate.yml'), 'utf8');
  const lines = source.split(/\r?\n/);
  const inputs = [
    'tests/core-configuration-boundaries.test.cjs',
    'app/core/scene-component.js', 'app/core/scene-geometry.js',
    'app/core/validation.js', 'app/core/visibility.js',
    'netlify/functions/buyer-configuration.mjs', 'netlify/functions/configuration.mjs'
  ];
  for (const event of ['pull_request', 'push']) {
    const start = lines.indexOf('  ' + event + ':');
    assert.notEqual(start, -1);
    let end = start + 1;
    while (end < lines.length && !/^  [^\s#]/.test(lines[end]) && !/^[^\s#]/.test(lines[end])) end++;
    for (const input of inputs) assert(lines.slice(start, end).includes("      - '" + input + "'"),
      event + ' must watch ' + input);
  }
  for (const input of ['tests/ci/v5-preflight-trigger-contract.test.cjs', 'tests/core-configuration-boundaries.test.cjs'])
    assert(lines.some(line => line.includes('run: node --test') && line.includes(input)), 'missing execution: ' + input);
});
