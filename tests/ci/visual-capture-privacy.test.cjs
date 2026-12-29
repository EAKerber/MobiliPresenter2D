'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {sensitiveFields} = require('./visual-review.cjs');
const read = name => fs.readFileSync(path.resolve(__dirname, '../..', name), 'utf8');

test('visual masks include sensitive fields including revealed passwords', () => {
  const selector = sensitiveFields({locator: value => value});
  for (const field of ['input[type="password"]', 'input[type="email"]', 'input[type="tel"]',
    'input[autocomplete*="password" i]', 'textarea', '[contenteditable="true"]', '[data-sensitive]'])
    assert.ok(selector.includes(field), field);
});

for (const [script, workflow] of [
  ['flow-layout-browser', 'flow-layout-browser'], ['mobile-pip-main-browser', 'mobile-browser'],
  ['stone-browser', 'stone-browser'], ['summary-pricing-browser', 'summary-pricing-browser']
]) {
  test(script + ' masks every optional screenshot and runs the privacy contract', () => {
    const source = read('tests/' + script + '.cjs');
    const calls = source.match(/\.screenshot\([^\n]+/g) || [];
    if (calls.length) {
      for (const call of calls) assert.match(call, /mask: \[sensitiveFields\(/);
    } else {
      assert.match(source, /createVisualReview/);
      assert.match(source, /captureReview\(/);
      const helper = read('tests/ci/visual-review.cjs');
      assert.match(helper, /mask: \[sensitive\]/);
      assert.match(helper, /browserVersion: browser.version\(\)/);
      assert.match(helper, /dataSource, sourceSha:/);
    }
    const yaml = read('.github/workflows/' + workflow + '.yml');
    for (const input of ['tests/ci/visual-review.cjs', 'tests/ci/visual-capture-privacy.test.cjs'])
      assert.equal(yaml.split("      - '" + input + "'").length - 1, 2, input);
    assert.ok(yaml.includes('node --test tests/ci/visual-capture-privacy.test.cjs'));
  });
}
