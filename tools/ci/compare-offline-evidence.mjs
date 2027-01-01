#!/usr/bin/env node
// Advisory only. Never skips, cancels, or reports a GitHub check as successful.
// A receipt is supplied by an operator; this tool does not authenticate it.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const SHA = /^[0-9a-f]{40}$/;
const DIGEST = /^[0-9a-f]{64}$/;
const WORKFLOW = /^\.github\/workflows\/[A-Za-z0-9_.-]+\.ya?ml$/;
const fields = ['workflow', 'command', 'environmentSha256', 'contextSha256', 'scope'];

function validInput(value) {
  return value && typeof value === 'object' && typeof value.head === 'string' && SHA.test(value.head) &&
    typeof value.workflow === 'string' && WORKFLOW.test(value.workflow) && typeof value.command === 'string' &&
    value.command.length > 0 && value.command.length <= 4096 &&
    typeof value.environmentSha256 === 'string' && DIGEST.test(value.environmentSha256) &&
    typeof value.contextSha256 === 'string' && DIGEST.test(value.contextSha256) &&
    ['offline-tree', 'offline-commit'].includes(value.scope);
}

export function readCommitIdentity(repo, head, workflow) {
  if (!SHA.test(head) || !WORKFLOW.test(workflow)) throw new Error('Invalid commit or workflow');
  const git = (...args) => execFileSync('git', args, {
    cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1024 * 1024,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: '1' }
  }).trim();
  const commit = git('rev-parse', '--verify', '--end-of-options', `${head}^{commit}`);
  if (commit !== head) throw new Error('Expected an exact commit SHA');
  const tree = git('rev-parse', '--verify', `${head}^{tree}`);
  const workflowBlob = git('rev-parse', '--verify', `${head}:${workflow}`);
  if (git('cat-file', '-t', workflowBlob) !== 'blob') throw new Error('Workflow is not a file');
  return { commit, tree, workflowBlob };
}

export function compareEvidence(receipt, candidate, resolveIdentity) {
  const result = (reasons, identities = null) => ({
    schema: 'M2DOfflineEvidenceComparison/1', advisoryOnly: true,
    recommendation: reasons.length ? 'rerun_or_review' : 'candidate_for_review', reasons, identities,
    limitation: 'Operator-supplied receipt and fingerprints are not authenticated. Required checks still apply.'
  });
  if (!validInput(receipt) || !validInput(candidate)) return result(['invalid_or_non_offline_input']);
  if (receipt.conclusion !== 'success' || typeof receipt.evidenceRef !== 'string' || !receipt.evidenceRef.trim()) {
    return result(['successful_evidence_reference_required']);
  }
  const reasons = fields.filter(field => receipt[field] !== candidate[field]).map(field => `${field}_changed`);
  if (reasons.length) return result(reasons);
  let source, target;
  try {
    source = resolveIdentity(receipt.head, receipt.workflow);
    target = resolveIdentity(candidate.head, candidate.workflow);
  } catch {
    return result(['commit_or_workflow_unavailable']);
  }
  const identities = { source, target };
  if (source.workflowBlob !== target.workflowBlob) reasons.push('workflow_changed');
  if (receipt.scope === 'offline-commit' && source.commit !== target.commit) reasons.push('commit_changed');
  if (source.tree !== target.tree) reasons.push('tree_changed');
  return result(reasons, identities);
}

function main(args) {
  if (args.length !== 3) {
    process.stderr.write('Usage: compare-offline-evidence.mjs REPO RECEIPT.json CANDIDATE.json\n');
    return 2;
  }
  try {
    const [repo, receiptFile, candidateFile] = args;
    const read = file => JSON.parse(readFileSync(file, 'utf8'));
    const result = compareEvidence(read(receiptFile), read(candidateFile),
      (head, workflow) => readCommitIdentity(repo, head, workflow));
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return result.recommendation === 'candidate_for_review' ? 0 : 1;
  } catch (error) {
    process.stderr.write(`${JSON.stringify({ recommendation: 'rerun_or_review', error: error.message })}\n`);
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
