import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reviewWorkflowEffects } from '../../tools/ci/workflow-effects.mjs';

test('effects retain the containing job and step conditions', () => {
  const source = `on:
  push:
jobs:
  guarded:
    if: github.event_name == 'push'
    steps:
      - name: Clean
        if: inputs.approved
        run: python tools/branch_hygiene_apply.py --apply
  other:
    steps:
      - name: Delete
        run: git push origin --delete old
      - name: Explain
        run: echo "netlify deploy"
`;
  const { effects } = reviewWorkflowEffects(source);
  assert.deepEqual(effects.map(({ kind, job, jobIf, stepIf }) => ({ kind, job, jobIf, stepIf })), [
    { kind: 'branch-cleanup', job: 'guarded', jobIf: "github.event_name == 'push'", stepIf: 'inputs.approved' },
    { kind: 'ref-deletion', job: 'other', jobIf: null, stepIf: null }
  ]);
});

test('actual cleanup and dispatch workflows retain distinct effects', () => {
  const read = name => readFileSync(new URL('../../.github/workflows/' + name, import.meta.url), 'utf8');
  const cleanup = reviewWorkflowEffects(read('branch-hygiene-merged-pr-cleanup.yml'));
  assert(cleanup.effects.some(e => e.kind === 'branch-cleanup' && e.job));
  const evidence = reviewWorkflowEffects(read('evidence-cleanup-apply.yml'));
  assert(evidence.effects.some(e => e.kind === 'evidence-cleanup'));
  assert(evidence.effects.some(e => e.kind === 'api-write'));
  assert.equal(cleanup.warnings.length, 0);
});
