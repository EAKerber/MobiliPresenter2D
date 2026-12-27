import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInventory, countDispatchOnlyWorkflows, definition, parseEvents, writeInventoryOutput } from '../../tools/ci/build-workflow-inventory.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function pathFilterIncludesFile(filters, target) {
  let included = false;
  const regexSpecial = new Set(['\\', '.', '^', '$', '|', '?', '+', '(', ')', '[', ']', '{', '}']);
  for (const filter of filters || []) {
    const excluded = filter.startsWith('!');
    const pattern = excluded ? filter.slice(1) : filter;
    let expression = '^';
    for (let index = 0; index < pattern.length; index += 1) {
      const character = pattern[index];
      if (character === '*' && pattern[index + 1] === '*') {
        if (pattern[index + 2] === '/') {
          expression += '(?:.*/)?';
          index += 2;
        } else {
          expression += '.*';
          index += 1;
        }
      } else if (character === '*') {
        expression += '[^/]*';
      } else if (character === '?') {
        expression += '[^/]';
      } else {
        expression += regexSpecial.has(character) ? '\\' + character : character;
      }
    }
    expression += '$';
    if (new RegExp(expression).test(target)) included = !excluded;
  }
  return included;
}test('inventory preserves exact run commands and derives operational signals from them', () => {
  const source = `name: Bounded branch operation
on:
  workflow_dispatch:
permissions:
  contents: write
jobs:
  apply:
    runs-on: ubuntu-latest
    steps:
      - name: Publish branch update
        run: git push origin HEAD
`;
  const workflow = definition(source, '.github/workflows/bounded.yml', 'blob-sha');
  assert.equal(workflow.commandCount, 1);
  assert.equal(workflow.commands[0].command, 'git push origin HEAD');
  assert.equal(workflow.commands[0].sha256.length, 64);
  assert(workflow.mutationSignals.includes('write permission declared'));
  assert(workflow.mutationSignals.includes('write/deploy command in run step'));
  assert.equal(workflow.classification, 'operational-or-write-capable');
});

test('dispatch-only count uses each workflow development definition pin', () => {
  const definitionBySha = new Map([
    ['manual', { events: [{ name: 'workflow_dispatch' }] }],
    ['push', { events: [{ name: 'push' }, { name: 'workflow_dispatch' }] }],
    ['pull', { events: [{ name: 'pull_request' }] }]
  ]);
  const workflows = [
    { path: 'manual.yml', developmentDefinition: 'manual' },
    { path: 'push.yml', developmentDefinition: 'push' },
    { path: 'pull.yml', developmentDefinition: 'pull' },
    { path: 'main-only.yml', developmentDefinition: null }
  ];
  assert.equal(countDispatchOnlyWorkflows(workflows, definitionBySha), 1);
});


test('TST-001 pins stable development separately from the PR candidate', () => {
  const source = readFileSync(path.join(root, '.github/workflows/development-test-impact-plan.yml'), 'utf8');
  const workflow = definition(source, '.github/workflows/development-test-impact-plan.yml', 'blob-sha');
  const push = workflow.events.find(({ name }) => name === 'push');
  const pullRequest = workflow.events.find(({ name }) => name === 'pull_request');
  assert(push);
  assert(pullRequest);
  assert.deepEqual(push.branches, ['development']);
  assert.deepEqual(pullRequest.branches, ['development']);
  assert.match(source, /ref: \$\{\{ github\.event\.pull_request\.head\.sha \}\}/,
    'the checkout is the candidate tree, while the inventory separately reads the exact base SHA');
  assert(push.paths.includes('.github/workflows/**'));
  assert(push.paths.includes('tools/ci/build-workflow-inventory.mjs'));
  for (const source of ['tools/ci/select-test-bundles.mjs', 'tools/ci/test-impact-bundles.json',
    'tests/ci/workflow-inventory.test.mjs', 'tests/ci/test-impact-selector.test.mjs']) {
    assert(push.paths.includes(source), 'development push must observe ' + source);
  }
  assert.equal(workflow.events.some(({ name }) => name === 'workflow_dispatch'), false,
    'the development-only workflow must not advertise an inaccessible default-branch dispatch path');

  const inventory = workflow.jobs.find(({ id }) => id === 'inventory');
  assert(inventory);
  assert.equal(inventory.if, "github.event_name == 'push' || github.event_name == 'pull_request'");
  const capture = workflow.commands.find(({ jobId, step }) =>
    jobId === 'inventory' && step === 'Capture exact inventory refs and open PRs');
  assert(capture);
  assert.match(capture.command, /development_sha="\$GITHUB_SHA"/,
    'push inventories pin the exact development event SHA');
  assert.match(capture.command, /development_sha="\$BASE_SHA"/,
    'PR inventories pin stable development to the event base SHA');
  assert.match(capture.command, /candidate_sha="\$HEAD_SHA"/,
    'PR-head definitions remain a separate candidate layer');
  assert.match(capture.command, /candidate_tree=/);
  assert.match(capture.command, /isDraft/);
  assert.match(capture.command, /gh pr list --state open --limit 1000/);
  const generate = workflow.commands.find(({ jobId, step }) =>
    jobId === 'inventory' && step === 'Generate SHA-pinned workflow inventory');
  assert(generate);
  assert.match(generate.command, /--main-sha/);
  assert.match(generate.command, /--development-sha/);
  assert.match(generate.command, /--development-tree/);
  assert.match(generate.command, /--candidate-head-sha/);
  assert.match(generate.command, /--candidate-tree/);
  assert.match(generate.command, /--open-prs-json/);
  assert(inventory.actions.includes('actions/upload-artifact@v4'));
});

test('TST-001 fixture keeps main, exact development, and candidate workflow definitions distinct', () => {
  const repoRoot = mkdtempSync(path.join(tmpdir(), 'tst001-ref-fixture-'));
  const git = (args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' }).trim();
  const writeWorkflow = (name, content) => {
    const file = path.join(repoRoot, '.github', 'workflows', name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `name: ${name}
on:
  push:
    branches: [development]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - name: Verify fixture
        run: echo ${content}
`);
  };
  try {
    git(['init', '-b', 'main']);
    git(['config', 'user.name', 'TST-001 fixture']);
    git(['config', 'user.email', 'tst001@example.invalid']);
    writeWorkflow('shared.yml', 'main');
    writeWorkflow('main-only.yml', 'main-only');
    git(['add', '.']);
    git(['commit', '-m', 'fixture main']);
    const mainSha = git(['rev-parse', 'HEAD']);

    git(['checkout', '-b', 'development']);
    writeWorkflow('shared.yml', 'development');
    rmSync(path.join(repoRoot, '.github', 'workflows', 'main-only.yml'));
    writeWorkflow('development-only.yml', 'development-only');
    git(['add', '-A']);
    git(['commit', '-m', 'fixture development']);
    const developmentSha = git(['rev-parse', 'HEAD']);
    const expectedDevelopmentTree = git(['rev-parse', 'HEAD^{tree}']);

    git(['checkout', '-b', 'candidate']);
    rmSync(path.join(repoRoot, '.github', 'workflows', 'development-only.yml'));
    writeWorkflow('shared.yml', 'candidate');
    writeWorkflow('candidate-only.yml', 'candidate-only');
    git(['add', '.']);
    git(['commit', '-m', 'fixture candidate']);
    const candidateHeadSha = git(['rev-parse', 'HEAD']);
    const expectedCandidateTree = git(['rev-parse', 'HEAD^{tree}']);

    const inventory = buildInventory({
      mainSha,
      developmentSha,
      expectedDevelopmentTree,
      candidateHeadSha,
      expectedCandidateTree,
      candidatePrNumber: 42,
      candidateIsDraft: true,
      openPrs: [{ number: 42, isDraft: true, headRefOid: candidateHeadSha }],
      repoRoot
    });
    assert.equal(inventory.source.developmentSha, developmentSha);
    assert.equal(inventory.source.candidateHeadSha, candidateHeadSha);
    assert.equal(inventory.source.candidateIsDraft, true);
    assert.equal(inventory.summary.mainWorkflowCount, 2);
    assert.equal(inventory.summary.developmentWorkflowCount, 2);
    assert.deepEqual(inventory.summary.mainOnly, ['.github/workflows/main-only.yml']);
    assert.deepEqual(inventory.summary.developmentOnly, ['.github/workflows/development-only.yml']);
    assert.deepEqual(inventory.prHeadCandidate.workflows.map(({ path: file, change }) => [file, change]), [
      ['.github/workflows/candidate-only.yml', 'added'],
      ['.github/workflows/development-only.yml', 'removed'],
      ['.github/workflows/shared.yml', 'modified']
    ]);
    assert.equal(inventory.prHeadCandidate.workflows.find(({ path: file }) =>
      file.endsWith('/shared.yml')).developmentDefinition !==
      inventory.prHeadCandidate.workflows.find(({ path: file }) =>
        file.endsWith('/shared.yml')).candidateDefinition, true);
    assert.throws(() => buildInventory({
      mainSha, developmentSha, expectedDevelopmentTree: 'incorrect-tree', repoRoot
    }), /Development tree mismatch/);
    const pushInventory = buildInventory({ mainSha, developmentSha, expectedDevelopmentTree, repoRoot });
    assert.equal(pushInventory.prHeadCandidate, null);
  } finally {
    rmSync(repoRoot, { recursive: true, force: true });
  }
});

test('inventory artifacts have bounded retention and logs contain only a receipt', () => {
  const workflow = readFileSync(path.join(root, '.github/workflows/development-test-impact-plan.yml'), 'utf8');
  assert(!workflow.includes('cat artifacts/tst-001-workflow-inventory.json'));
  assert.match(workflow, /tst-001-workflow-inventory-\$\{\{ github\.event_name \}\}-\$\{\{ github\.run_id \}\}-\$\{\{ steps\.refs\.outputs\.development_sha \}\}/);
  assert.match(workflow, /retention-days: 3/);
  const retention = workflow.slice(workflow.indexOf('id: retention'));
  assert.match(retention, /git diff --quiet "\$BASE_SHA" "\$HEAD_SHA"/);
  assert.match(retention, /'\.github\/\*\*' 'tools\/\*\*' 'tests\/\*\*'/);
  assert.match(retention, /full=false/);
  assert.match(retention, /failure\(\) \|\| steps\.retention\.outputs\.full == 'true'/);
  assert.match(workflow, /node tools\/ci\/build-workflow-inventory\.mjs "\$\{inventory_args\[@\]\}"/);

});

test('inventory output retains exact JSON while the receipt identifies its bytes', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'tst001-receipt-'));
  try {
    const output = path.join(directory, 'inventory.json');
    const expected = { schema: 'M2DTSTWorkflowInventory/2', commands: ['test'], label: 'Módulos' };
    const receipt = writeInventoryOutput(output, expected);
    const inventory = readFileSync(output);
    assert.deepEqual(JSON.parse(inventory), expected);
    assert.equal(receipt.schema, expected.schema);
    assert.equal(receipt.bytes, inventory.length);
    assert.equal(receipt.sha256, createHash('sha256').update(inventory).digest('hex'));
    assert.deepEqual(Object.keys(receipt).sort(), ['bytes', 'schema', 'sha256']);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('glass browser test changes reach both push and pull request gates', () => {
  const workflow = readFileSync(path.join(root, '.github/workflows/mobile-browser.yml'), 'utf8');
  const push = workflow.slice(workflow.indexOf('  push:'), workflow.indexOf('  pull_request:'));
  const pullRequest = workflow.slice(workflow.indexOf('  pull_request:'), workflow.indexOf('  workflow_dispatch:'));
  assert(push.includes("'tests/exposed-sides-glass.cjs'"));
  assert(pullRequest.includes("'tests/exposed-sides-glass.cjs'"));
});


test('configuration endpoint changes reach the app build purity gate on push and pull request', () => {
  const workflowPath = '.github/workflows/app-build-purity.yml';
  const workflow = definition(
    readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'blob-sha'
  );
  for (const eventName of ['push', 'pull_request']) {
    const event = workflow.events.find(({ name }) => name === eventName);
    assert(event, `${workflowPath} must declare ${eventName}`);
    assert(pathFilterIncludesFile(event.paths, 'netlify/functions/configuration.mjs'),
      `${workflowPath} must run when netlify/functions/configuration.mjs changes on ${eventName}`);
  }
});


test('read-only output, comments, and identifiers do not become mutation signals', () => {
  const source = [
    'name: Read-only receipt',
    'on:',
    '  workflow_dispatch:',
    'permissions:',
    '  contents: read',
    'jobs:',
    '  inspect:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - name: Print historical context',
    '        run: |',
    '          # Do not delete branch refs from this read-only report.',
    '          echo "branch deletion is only historical context"',
    '          node -e "const deleteBranchPlan = false;"',
  ].join('\n');
  const workflow = definition(source, '.github/workflows/read-only.yml', 'blob-sha');
  assert.deepEqual(workflow.mutationSignals, []);
  assert.equal(workflow.classification, 'manual-or-event-driven');
});

test('split expected-negative HTTP probes preserve status flow without hiding other writes', () => {
  const source = readFileSync(path.join(root, '.github/workflows/public-routing-before-clerk.yml'), 'utf8');
  const workflow = definition(source, '.github/workflows/public-routing-before-clerk.yml', 'blob-sha');
  const command = workflow.commands.find(({ step }) => step === 'Public projection and negative endpoint checks').command;
  const probe = workflow.negativeHttpMethodProbes.find(({ method }) => method === 'PUT');
  assert(probe, 'the expected 405 assertion must be linked to the PUT status variable');
  assert.equal(probe.variable, 'put_status');
  assert.equal(probe.expectedStatus, 405);
  assert.match(command, /put_status=\$\(curl[^\n]*-X PUT/);
  assert.match(command, /test "\$put_status" = 405/);
  assert.match(command, /test "\$raw_status" = 400/);
  assert.match(command, /-X POST[^\n]*\/api\/access\/session/);
  assert.deepEqual(workflow.mutationSignals, ['write/deploy command in run step'],
    'the unrelated POST request remains conservatively flagged');

  const realWrite = definition([
    'name: Write endpoint', 'on:', '  workflow_dispatch:', 'jobs:', '  apply:',
    '    runs-on: ubuntu-latest', '    steps:', '      - name: Send update',
    '        run: |', '          result=$(curl -sS -o /dev/null -w \'%{http_code}\' -X PUT https://example.invalid/state)',
    '          test "$result" = 200',
  ].join('\n'), '.github/workflows/write.yml', 'write-blob');
  assert.deepEqual(realWrite.negativeHttpMethodProbes, []);
  assert.deepEqual(realWrite.mutationSignals, ['write/deploy command in run step'],
    'a successful PUT remains classified as a write signal');
});


test('folded workflow run steps preserve their executable shell command', () => {
  const source = readFileSync(path.join(root, '.github/workflows/candidate-assets.yml'), 'utf8');
  const workflow = definition(source, '.github/workflows/candidate-assets.yml', 'blob-sha');
  const command = workflow.commands.find(({ step }) => step === 'Unit-test current candidate contracts');
  assert(command);
  assert.equal(command.command,
    'python -m unittest tests/test_candidate_asset_gates.py tests/test_candidate_asset_sets.py tests/test_candidate_delta_authoring.py tests/test_candidate_authoring_provenance.py tests/test_perspective_editorial_gate.py tests/test_gap_parallelism_gate.py tests/test_gap_pixel_gate.py tests/test_faucet_edge.py');
});


test('executed public contract tests trigger their owning workflows', () => {
  const contracts = {
    'development-arc03-prototype-semantic.yml': [
      'tests/arc03c-source-authority.test.mjs', 'tests/public-cutover-contract.cjs'
    ],
    'development-public-menu-legacy-semantic.yml': [
      'tests/arc03c-source-authority.test.mjs', 'tests/public-cutover-contract.cjs',
      'tests/ci/public-navigation-semantic-browser.mjs', 'app/landing/header-menu.js'
    ],
    'development-pr-roster-transition.yml': [
      'tests/public-module-projection.test.cjs', 'app/tools/test-public-modules-endpoint.js',
      'app/viewer/scene-adapters.test.mjs'
    ]
  };
  for (const [workflow, files] of Object.entries(contracts)) {
    const source = readFileSync(path.join(root, '.github/workflows', workflow), 'utf8');
    const events = parseEvents(source).events;
    for (const eventName of ['pull_request', 'push']) {
      const event = events.find(item => item.name === eventName);
      assert.ok(event, workflow + ': ' + eventName);
      for (const file of files) {
        assert.ok(source.includes(file), workflow + ': missing command for ' + file);
        assert.ok(pathFilterIncludesFile(event.paths, file), workflow + ': ' + eventName + ' misses ' + file);
      }
    }
  }
});

test('ARC-13 source authority reaches its executable gate on both integration paths', () => {
  const file = '.github/workflows/arc13-inventory-integrity.yml';
  const target = 'tests/arc13-source-authority.test.cjs';
  const workflow = definition(readFileSync(path.join(root, file), 'utf8'), file, 'blob-sha');
  for (const eventName of ['pull_request', 'push']) {
    const event = workflow.events.find(({ name }) => name === eventName);
    assert(event, eventName);
    assert(pathFilterIncludesFile(event.paths, target), eventName + ': source authority test is unreachable');
  }
  assert(workflow.commands.some(({ command }) => command.split(/\s+/).includes(target)
    && /^node\s+--test\s/.test(command)), 'source authority test must execute');
});

test('private access boundaries and logout recovery reach their owning gates', () => {
  const file = '.github/workflows/development-access-dto-boundary.yml';
  const workflow = definition(readFileSync(path.join(root, file), 'utf8'), file, 'blob-sha');
  const contracts = {
    'tests/ci/access-surface-boundaries.test.mjs': 'node --test',
    'tests/private-menu-logout-browser.cjs': 'node'
  };
  const sources = [
    'app/core/private-navigation.js', 'app/core/ui-copy.js',
    'app/access/index.html', 'app/access/manage.html', 'app/admin.html', 'app/config/index.html'
  ];
  for (const eventName of ['push', 'pull_request']) {
    const event = workflow.events.find(({ name }) => name === eventName);
    assert(event, eventName);
    assert(event.branches.includes('development'), eventName + ': development is required');
    for (const target of [...Object.keys(contracts), ...sources]) {
      assert(pathFilterIncludesFile(event.paths, target), eventName + ' misses ' + target);
    }
  }
  for (const [target, runner] of Object.entries(contracts)) {
    assert(workflow.commands.some(({ command, jobId }) =>
      jobId !== 'access-postgres-lifecycle' && command.split('\n').some(line =>
        line.trim() === runner + ' ' + target)),
    target + ' must execute in the access gate');
  }
});

test('consumer copy fallback and its sources reach the ARC-13 gate', () => {
  const file = '.github/workflows/arc13-inventory-integrity.yml';
  const target = 'tests/ui-copy-consumer-contract.test.cjs';
  const workflow = definition(readFileSync(path.join(root, file), 'utf8'), file, 'blob-sha');
  const sources = [
    'app/app.js', 'app/core/private-navigation.js', 'app/core/ui-theme.js',
    'app/core/ui-copy.js', 'app/access/access.js', 'app/access/manage.js',
    'app/viewer/scene-adapters.js', 'app/viewer/technical-views.js',
    'app/viewer/viewer.js', 'app/core/technical-drawings.js'
  ];
  for (const name of ['pull_request', 'push']) {
    const event = workflow.events.find(item => item.name === name);
    assert(event && event.branches.includes('development') && event.branches.includes('main'), name);
    for (const source of [target, ...sources]) {
      assert(pathFilterIncludesFile(event.paths, source), name + ' misses ' + source);
    }
  }
  assert(workflow.commands.some(({ command }) =>
    /^node\s+--test\s/.test(command) && command.split(/\s+/).includes(target)),
    'consumer fallback test must execute');
});
