import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareEvidence, readCommitIdentity } from '../../tools/ci/compare-offline-evidence.mjs';

const script = fileURLToPath(new URL('../../tools/ci/compare-offline-evidence.mjs', import.meta.url));
const workflow = '.github/workflows/test.yml';

function fixture(t) {
  const repo = mkdtempSync(path.join(os.tmpdir(), 'm2d-evidence-comparison-'));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'core.autocrlf=false',
    '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args],
  { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q');
  mkdirSync(path.join(repo, '.github/workflows'), { recursive: true });
  writeFileSync(path.join(repo, workflow), 'name: test\non: pull_request\n');
  writeFileSync(path.join(repo, 'source.txt'), 'original\n');
  git('add', '.'); git('commit', '-qm', 'initial');
  const head = git('rev-parse', 'HEAD');
  git('commit', '--allow-empty', '-qm', 'same tree');
  const same = git('rev-parse', 'HEAD');
  writeFileSync(path.join(repo, 'source.txt'), 'changed\n');
  git('add', '.'); git('commit', '-qm', 'changed source');
  const changed = git('rev-parse', 'HEAD');
  writeFileSync(path.join(repo, workflow), 'name: different\non: pull_request\n');
  git('add', '.'); git('commit', '-qm', 'changed workflow');
  const workflowChanged = git('rev-parse', 'HEAD');
  const request = { head, workflow, command: 'node --test tests/example.test.mjs',
    environmentSha256: 'a'.repeat(64), contextSha256: 'b'.repeat(64), scope: 'offline-tree' };
  const receipt = { ...request, conclusion: 'success', evidenceRef: 'fixture-run-1' };
  const resolve = (sha, file) => readCommitIdentity(repo, sha, file);
  return { repo, head, same, changed, workflowChanged, request, receipt, resolve };
}

test('identical tracked trees are review candidates only for declared offline-tree evidence', t => {
  const f = fixture(t);
  const result = compareEvidence(f.receipt, { ...f.request, head: f.same }, f.resolve);
  assert.equal(result.recommendation, 'candidate_for_review');
  assert.equal(result.advisoryOnly, true);
  assert.notEqual(result.identities.source.commit, result.identities.target.commit);
  assert.equal(result.identities.source.tree, result.identities.target.tree);
  const commitBound = compareEvidence({ ...f.receipt, scope: 'offline-commit' },
    { ...f.request, head: f.same, scope: 'offline-commit' }, f.resolve);
  assert.deepEqual(commitBound.reasons, ['commit_changed']);
});

test('source or workflow changes always require review', t => {
  const f = fixture(t);
  assert.deepEqual(compareEvidence(f.receipt, { ...f.request, head: f.changed }, f.resolve).reasons, ['tree_changed']);
  assert.deepEqual(compareEvidence(f.receipt, { ...f.request, head: f.workflowChanged }, f.resolve).reasons,
    ['workflow_changed', 'tree_changed']);
});

test('invocation, environment, event context and scope must match', t => {
  const f = fixture(t);
  for (const [field, value] of [['command', 'different'], ['environmentSha256', 'c'.repeat(64)],
    ['contextSha256', 'd'.repeat(64)], ['scope', 'offline-commit']]) {
    assert.deepEqual(compareEvidence(f.receipt, { ...f.request, [field]: value }, f.resolve).reasons,
      [`${field}_changed`]);
  }
  assert.equal(compareEvidence(f.receipt, { ...f.request, scope: 'hosted' }, f.resolve).recommendation, 'rerun_or_review');
});

test('missing provenance, failed runs, unknown commits and malformed paths fail closed', t => {
  const f = fixture(t);
  assert.deepEqual(compareEvidence({ ...f.receipt, conclusion: 'failure' }, f.request, f.resolve).reasons,
    ['successful_evidence_reference_required']);
  assert.deepEqual(compareEvidence({ ...f.receipt, evidenceRef: '' }, f.request, f.resolve).reasons,
    ['successful_evidence_reference_required']);
  assert.deepEqual(compareEvidence(f.receipt, { ...f.request, head: '0'.repeat(40) }, f.resolve).reasons,
    ['commit_or_workflow_unavailable']);
  assert.equal(compareEvidence(f.receipt, { ...f.request, workflow: '../test.yml' }, f.resolve).recommendation,
    'rerun_or_review');
  assert.equal(compareEvidence(f.receipt, { ...f.request, head: 'HEAD' }, f.resolve).recommendation,
    'rerun_or_review');
});

test('CLI emits a review result without changing the repository', t => {
  const f = fixture(t);
  const receipt = path.join(f.repo, 'receipt.json'), candidate = path.join(f.repo, 'candidate.json');
  writeFileSync(receipt, JSON.stringify(f.receipt));
  writeFileSync(candidate, JSON.stringify({ ...f.request, head: f.same }));
  const run = spawnSync(process.execPath, [script, f.repo, receipt, candidate], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(JSON.parse(run.stdout).recommendation, 'candidate_for_review');
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
});
