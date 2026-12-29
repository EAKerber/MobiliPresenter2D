'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

test('Admin evidence helpers and policy tests trigger on both events', () => {
  const workflow = read('.github/workflows/admin-hierarchy-browser.yml');
  const lines = workflow.split(/\r?\n/);
  const inputs = ['tests/ci/visual-review.cjs', 'tests/ci/admin-visual-evidence-contract.test.cjs',
    'tools/visual_evidence_receipt.py', 'tools/test_visual_evidence_receipt.py'];
  for (const event of ['push', 'pull_request']) {
    const start = lines.indexOf('  ' + event + ':');
    assert.notEqual(start, -1);
    let end = start + 1;
    while (end < lines.length && !/^  [^\s#]/.test(lines[end]) && !/^[^\s#]/.test(lines[end])) end++;
    const section = lines.slice(start, end);
    for (const input of inputs) assert.ok(section.includes("      - '" + input + "'"), event + ': ' + input);
  }
  assert.ok(workflow.includes('node --test tests/ci/admin-visual-evidence-contract.test.cjs'));
  assert.ok(workflow.includes('python3 -B -m unittest discover -s tools -p test_visual_evidence_receipt.py'));
});

test('Admin visual images require explicit review and expire sooner than receipts', () => {
  const workflow = read('.github/workflows/admin-hierarchy-browser.yml');
  const steps = workflow.split(/^      - /m).filter(step => step.includes('uses: actions/upload-artifact@v4'));
  assert.equal(steps.length, 2);
  assert.ok(steps[0].includes('admin-hierarchy-receipt.json'));
  assert.ok(steps[0].includes('retention-days: 14'));
  assert.ok(steps[1].includes("github.event_name == 'workflow_dispatch' && inputs.publish_review"));
  assert.ok(steps[1].includes('retention-days: 3'));
  assert.ok(workflow.includes("github.event_name == 'workflow_dispatch' && inputs.publish_review && '1' || '0'"));
  assert.ok(read('tests/admin-hierarchy-browser.cjs').includes('process.env.M2D_ADMIN_CAPTURE_REVIEW === "1"'));
});
