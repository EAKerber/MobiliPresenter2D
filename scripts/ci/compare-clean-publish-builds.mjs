import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
}

function runBuild(worktreeRoot) {
  execFileSync('npm', ['run', 'build'], {
    cwd: path.join(worktreeRoot, 'app'),
    stdio: 'inherit',
    env: process.env,
  });
  const changed = git(['status', '--porcelain', '--untracked-files=no', '--', 'app'], worktreeRoot);
  if (changed) {
    throw new Error('Build rewrote tracked app files:\n' + changed);
  }
}

function walkFiles(directory, output = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, output);
    } else if (entry.isFile()) {
      output.push(full);
    } else {
      throw new Error('Unsupported non-file publish entry: ' + full);
    }
  }
  return output;
}

function fileEntry(root, absolutePath, relativePath) {
  const bytes = fs.readFileSync(absolutePath);
  return {
    path: relativePath.split(path.sep).join('/'),
    bytes: bytes.length,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
  };
}

function collectManifest(root) {
  const scopes = [
    { name: 'publish', path: 'app', directory: true },
    { name: 'functions', path: 'netlify/functions', directory: true },
    { name: 'edge-functions', path: 'netlify/edge-functions', directory: true },
    { name: 'deploy-config', path: 'netlify.toml', directory: false },
    { name: 'deploy-plugins', path: 'netlify/plugins', directory: true },
  ];
  const result = {};
  for (const scope of scopes) {
    const absolute = path.join(root, scope.path);
    if (!fs.existsSync(absolute)) {
      throw new Error('Required deployment input is missing: ' + scope.path);
    }
    const files = scope.directory
      ? walkFiles(absolute).map(file => fileEntry(root, file, path.relative(root, file)))
      : [fileEntry(root, absolute, scope.path)];
    files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
    const canonical = JSON.stringify(files);
    result[scope.name] = {
      files,
      count: files.length,
      sha256: crypto.createHash('sha256').update(canonical).digest('hex'),
    };
  }
  return result;
}

const workflowRoot = process.cwd();
const sourceRoot = path.resolve(process.env.GIT023_SOURCE_ROOT || workflowRoot);
const targetSha = (process.env.GIT023_SOURCE_SHA || process.env.GITHUB_SHA || git(['rev-parse', 'HEAD'], sourceRoot)).toLowerCase();
const checkoutSha = git(['rev-parse', 'HEAD'], sourceRoot).toLowerCase();
if (checkoutSha !== targetSha) {
  throw new Error('Source checkout SHA does not match the requested build SHA: ' + checkoutSha + ' != ' + targetSha);
}
const workflowSha = (process.env.GIT023_WORKFLOW_SHA || git(['rev-parse', 'HEAD'], workflowRoot)).toLowerCase();
const outputDirectory = process.env.GIT023_ARTIFACT_DIR;
if (!outputDirectory) {
  throw new Error('GIT023_ARTIFACT_DIR is required for retaining the manifests.');
}

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'm2d-git023-'));
const cleanWorktree = path.join(tempRoot, 'independent-build');
let worktreeAdded = false;
try {
  const baseline = collectManifest(sourceRoot);
  git(['worktree', 'add', '--detach', cleanWorktree, targetSha], sourceRoot);
  worktreeAdded = true;
  runBuild(cleanWorktree);
  const independent = collectManifest(cleanWorktree);

  for (const name of Object.keys(baseline)) {
    if (baseline[name].sha256 !== independent[name].sha256) {
      throw new Error('Non-deterministic deployment input: ' + name
        + ' baseline=' + baseline[name].sha256
        + ' independent=' + independent[name].sha256);
    }
  }

  fs.mkdirSync(outputDirectory, { recursive: true });
  const report = {
    schema: 'M2D-GIT-023-clean-build-comparison/1',
    sourceSha: targetSha,
    sourceTree: git(['rev-parse', targetSha + '^{tree}'], sourceRoot),
    workflowSha,
    node: process.version,
    platform: process.platform,
    result: 'identical',
    baseline,
    independent,
  };
  fs.writeFileSync(path.join(outputDirectory, 'publish-build-comparison.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('Two clean builds are identical for publish/, functions, edge functions, deploy config, and plugins.');
  for (const [name, value] of Object.entries(baseline)) {
    console.log(name + ': ' + value.count + ' files; sha256=' + value.sha256);
  }
} finally {
  if (worktreeAdded) {
    git(['worktree', 'remove', '--force', cleanWorktree], sourceRoot);
  }
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
