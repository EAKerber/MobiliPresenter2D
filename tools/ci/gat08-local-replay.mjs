// Local advisory replay. No workflow dispatch or network requests.
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
const root = path.resolve(process.argv[2] || '.');
const { selectBundles } = await import(pathToFileURL(path.join(root, 'tools/ci/select-test-bundles.mjs')));
const map = JSON.parse(readFileSync(path.join(root, 'tools/ci/test-impact-bundles.json'), 'utf8'));
const sourceHashes = Object.fromEntries(['tools/ci/select-test-bundles.mjs', 'tools/ci/test-impact-bundles.json'].map(f => [f, createHash('sha256').update(readFileSync(path.join(root, f))).digest('hex')]));
const cohort = ['access-surface', 'buyer-configuration-boundary', 'shared-scene'];
const cases = [
  ['access', ['netlify/access/identity-policy.mjs']],
  ['buyer', ['netlify/functions/buyer-configuration.mjs']],
  ['scene', ['app/data/scene-data.js']],
  ['unknown', ['unclassified/new-file.xyz']],
  ['ci', ['tools/ci/select-test-bundles.mjs']]
];
// Only literal node --test commands in this bounded cohort are executable.
// Browser, build, shell and non-test commands are deliberately excluded.
function files(bundles) {
  return [...new Set(bundles.flatMap(b => b.execution.flatMap(e => e.commands.flatMap(c => {
    const parts = c.split(/\s+/);
    return parts[0] === 'node' && parts[1] === '--test'
      ? parts.slice(2).filter(f => /^[a-zA-Z0-9_./-]+\.(?:mjs|cjs|js)$/.test(f) && existsSync(path.join(root, f))) : [];
  }))))].sort();
}
function run(testFiles) {
  if (!testFiles.length) return { files: 0, elapsedMs: 0, status: 0 };
  const start = performance.now();
  const result = spawnSync(process.execPath, ['--test', ...testFiles], { cwd: root, encoding: 'utf8', timeout: 120000 });
  return { files: testFiles.length, elapsedMs: Math.round(performance.now() - start), status: result.status,
    ...(result.status !== 0 ? { error: (result.stderr || result.stdout || result.error?.message || '').slice(-1200) } : {}) };
}
const baseline = files(map.bundles.filter(b => cohort.includes(b.id)));
const baselineRun = run(baseline);
const results = cases.map(([name, paths]) => {
  const selection = selectBundles(paths, map);
  const selected = files(selection.selectedBundles.filter(b => cohort.includes(b.id)));
  return { name, paths, fallback: selection.fallback, selectedBundleCount: selection.selectedBundles.length,
    selectedFiles: selected, omittedFromCohort: baseline.filter(f => !selected.includes(f)), run: run(selected) };
});
console.log(JSON.stringify({ schema: 'GAT08LocalReplay/1', node: process.version, sourceHashes, cohort, baseline,
  baselineRun, results, limitations: ['One local run per case, fixed order; timing includes process startup and cache effects.',
  'Only literal node --test file coverage within the stated cohort; no assertion equivalence or browser/build coverage claimed.',
  'Selector is advisory; existing CI jobs still run. No billed-minute or causal hosted savings measured.'] }, null, 2));
if ([baselineRun, ...results.map(r => r.run)].some(r => r.status !== 0)) process.exitCode = 1;
