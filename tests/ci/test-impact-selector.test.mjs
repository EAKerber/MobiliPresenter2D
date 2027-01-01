import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, mkdtempSync, mkdirSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { selectBundles } from '../../tools/ci/select-test-bundles.mjs';
import { definition } from '../../tools/ci/build-workflow-inventory.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const map = JSON.parse(readFileSync(path.join(root, 'tools/ci/test-impact-bundles.json'), 'utf8'));
const ids = (selection) => selection.selectedBundles.map((bundle) => bundle.id);
const allBundleIds = map.bundles.map((bundle) => bundle.id);
const generatedSources = JSON.parse(readFileSync(path.join(root, 'docs/architecture/cmp-001-component-inventory.json'), 'utf8')).generatedBundles;

test('crosswalk changes reach the existing static verification on PRs and integration', () => {
  const workflow = readFileSync(path.join(root, '.github/workflows/development-test-impact-plan.yml'), 'utf8');
  const push = workflow.split('  push:')[1].split('  pull_request:')[0];
  const pullRequest = workflow.split('  pull_request:')[1].split('permissions:')[0];
  for (const file of [
    'tools/ci/tst-002-access-boundary-crosswalk.json',
    'tools/ci/tst-002-buyer-boundary-crosswalk.json',
    'tools/ci/tst-002-shared-scene-crosswalk.json',
    'tools/ci/tst-002-v5-save-crosswalk.json',
    'tools/ci/tst-004-mask-assertion-crosswalk.json',
    'tools/ci/tst-004-public-navigation-crosswalk.json',
    'tests/ci/nav005-trigger-contract.test.cjs'
  ]) {
    assert.ok(push.includes("'" + file + "'"), 'Missing integration trigger: ' + file);
    assert.ok(pullRequest.includes("'tools/**'") && file.startsWith('tools/') ||
      pullRequest.includes("'tests/**'") && file.startsWith('tests/'), 'Missing PR trigger: ' + file);
  }
  const invocations = workflow.split(/\r?\n/).filter(line =>
    line.includes('run: node --test ') && line.includes('tests/ci/nav005-trigger-contract.test.cjs'));
  assert.equal(invocations.length, 2,
    'navigation crosswalk validation must run on both PRs and integration');
});

test('shared visual review reaches every browser consumer', () => {
  const selection = selectBundles(['tests/ci/visual-review.cjs'], map);
  assert.deepEqual(ids(selection), ['public-video-player', 'admin-hierarchy-editing', 'buyer-summary-pricing', 'configurator-flow-layout', 'shared-scene', 'configurator-keyboard']);
  assert.equal(selection.fallback.enabled, false);
  const workflows = selection.selectedBundles.flatMap(bundle => bundle.execution.map(item => item.workflow));
  for (const name of ['mobile-browser', 'admin-hierarchy-browser', 'summary-pricing-browser', 'flow-layout-browser', 'stone-browser', 'keyboard-browser']) {
    assert(workflows.includes('.github/workflows/' + name + '.yml'), name);
  }
  const flow = readFileSync(path.join(root, '.github/workflows/flow-layout-browser.yml'), 'utf8');
  assert.equal(flow.split("      - 'tests/ci/visual-review.cjs'").length - 1, 2);
});

test('public menu source selects the public navigation contract bundle', () => {
  const selection = selectBundles(['app/landing/header-menu.js'], map);
  assert.deepEqual(ids(selection), ['public-navigation', 'viewer-secondary-navigation']);
  assert.equal(selection.fallback.enabled, false);
  assert(selection.selectedBundles[0].execution.some((entry) => entry.commands.includes('node tests/ci/public-navigation-semantic-browser.mjs')));
});

test('shared video fullscreen source selects only its two-page browser contract', () => {
  const selection = selectBundles(['app/core/public-video-fullscreen.js'], map);
  assert.deepEqual(ids(selection), ['public-video-player']);
  assert.equal(selection.fallback.enabled, false);
  assert.deepEqual(selection.unknownPaths, []);
  const execution = selection.selectedBundles[0].execution[0];
  assert.equal(execution.workflow, '.github/workflows/mobile-browser.yml');
  assert(execution.commands.includes('node tests/home-hero-phone-geometry-browser.cjs /tmp/mobile-browser-review'));
});

test('home source markup keeps navigation and video contracts together', () => {
  const selection = selectBundles(['app/index.html'], map);
  assert.deepEqual(ids(selection), ['public-navigation', 'public-video-player', 'theme-shells']);
  assert.equal(selection.fallback.enabled, false);
});

test('mask source and mask regression tests select candidate asset assertions', () => {
  const selection = selectBundles(['app/assets/kitchen/masks/02.png', 'tests/test_mask_semantics.py'], map);
  assert.deepEqual(ids(selection), ['candidate-assets']);
  assert.equal(selection.fallback.enabled, false);
  assert(selection.selectedBundles[0].execution[0].commands.includes('python tests/validate-exposed-side-pixels.py'));
});

test('stone replay changes select both current asset gates and exact historical replay', () => {
  const selection = selectBundles(['tools/build_stone_backing.py', 'tests/test_stone_backing.py'], map);
  assert.deepEqual(ids(selection), ['candidate-assets']);
  assert.equal(selection.fallback.enabled, false);
  assert.deepEqual(selection.unknownPaths, []);
  const replay = selection.selectedBundles[0].execution.find((entry) => entry.scope.includes('d324eb0bdcf56be343712946189d3007e896f901'));
  assert(replay);
  assert(replay.commands.includes('python -m unittest tests.test_mask_semantics tests.test_stone_backing tests.test_stone_cleanplate tests.test_stone_surface_masks'));
});

test('Viewer price source selects V5 publication, save, and cross-browser assertions', () => {
  const selection = selectBundles(['app/data/mock-price-book.js'], map);
  assert.deepEqual(ids(selection), ['viewer-pricing']);
  assert.equal(selection.fallback.enabled, false);
  assert(selection.selectedBundles[0].execution[0].assertion.includes('ETag'));
});

test('Viewer navigation changes retain both navigation and pricing contracts', () => {
  const selection = selectBundles(['app/viewer/index.html'], map);
  assert.deepEqual(ids(selection), ['public-navigation', 'viewer-pricing', 'theme-shells', 'viewer-secondary-navigation']);
  assert.equal(selection.fallback.enabled, false);
});

test('changes to workflow or selector infrastructure select every known bundle', () => {
  const selection = selectBundles(['.github/workflows/candidate-assets.yml'], map);
  assert.deepEqual(ids(selection), allBundleIds);
  assert.equal(selection.fallback.enabled, true);
  assert(selection.fallback.reasons.includes('test-selection-or-ci-infrastructure-changed'));
});

test('candidate asset tool triggers are limited to files that the gate consumes', () => {
  const bundle = map.bundles.find((entry) => entry.id === 'candidate-assets');
  const workflowPath = path.join(root, '.github/workflows/candidate-assets.yml');
  const workflow = readFileSync(workflowPath, 'utf8');
  const toolPaths = bundle.paths.filter((entry) => entry.startsWith('tools/'));
  assert(toolPaths.length > 0);
  for (const toolPath of toolPaths) assert(workflow.includes(`'${toolPath}'`), `candidate-assets.yml must watch ${toolPath}`);
  assert(!workflow.includes("'tools/**'"), 'the broad tools trigger would run asset checks for unrelated CI tooling');
});

test('V5 normal-save maps to both its concurrency and configuration-boundary contracts', () => {
  const viewerPath = '.github/workflows/viewer-base-price-contract-gate.yml';
  const viewer = definition(readFileSync(path.join(root, viewerPath), 'utf8'), viewerPath, 'current-workflow-blob');
  for (const eventName of ['pull_request', 'push']) {
    const event = viewer.events.find(entry => entry.name === eventName);
    assert(event?.paths.includes('app/tools/v5-publication-preflight.js'), 'Viewer must watch the V5 digest on ' + eventName);
  }
  const selection = selectBundles(['app/tools/test-v5-normal-save.js', 'app/tools/v5-publication-preflight.js'], map);
  assert.deepEqual(ids(selection), ['v5-normal-save-concurrency', 'buyer-configuration-boundary']);
  assert.equal(selection.fallback.enabled, false);
  assert.deepEqual(selection.unknownPaths, []);
  assert(selection.selectedBundles.some((bundle) => bundle.execution.some((entry) =>
    entry.workflow === '.github/workflows/buyer-configuration-boundary.yml' &&
    entry.commands.includes('node app/tools/test-v5-normal-save.js')
  )));
});

test('published configuration handler selects Buyer and access boundaries', () => {
  const selection = selectBundles([
    'netlify/functions/configuration.mjs',
    'app/tools/test-v5-endpoint-safety.js'
  ], map);
  assert.deepEqual(ids(selection), ['buyer-configuration-boundary', 'access-surface']);
  assert.equal(selection.fallback.enabled, false);
  assert.deepEqual(selection.unknownPaths, []);
  assert(selection.selectedBundles[0].execution[0].commands.includes('node app/tools/test-published-configuration.js'));
  assert(selection.selectedBundles[0].execution[0].commands.includes('node app/tools/test-v5-endpoint-safety.js'));
});

test('Buyer endpoint access and DTO changes keep both authorization contracts reachable', () => {
  const selection = selectBundles([
    'netlify/access/private-endpoint.mjs',
    'tests/buyer-configuration-endpoint.test.mjs',
    'app/tools/test-published-buyer-projection.js'
  ], map);
  assert.deepEqual(ids(selection), ['buyer-configuration-boundary', 'access-surface']);
  assert.equal(selection.fallback.enabled, false);
  assert.deepEqual(selection.unknownPaths, []);
});

test('configuration rules select their Buyer, flow, scene and pricing consumers', () => {
  const selection = selectBundles(['app/core/configuration.js'], map);
  assert.equal(selection.fallback.enabled, false);
  for (const id of ['buyer-configuration-boundary', 'admin-initial-state-buyer-consumer',
    'buyer-summary-pricing', 'configurator-flow-layout', 'shared-scene']) {
    assert(ids(selection).includes(id), id);
  }
  const controller = selectBundles(['app/app.js'], map);
  assert(ids(controller).includes('configurator-flow-layout'));
  assert(ids(controller).includes('shared-scene'));
});

test('contract ownership changes select both Buyer and public projection verification', () => {
  const selection = selectBundles(['docs/architecture/inventories/dom-001-contract-ownership.json'], map);
  assert.equal(selection.fallback.enabled, false);
  assert.deepEqual(ids(selection), ['viewer-pricing', 'buyer-configuration-boundary']);
});

test('V5 normal-save test is excluded from unrelated broad app gates', () => {
  const unrelated = [
    '.github/workflows/app-build-purity.yml',
    '.github/workflows/candidate-assets.yml',
    '.github/workflows/variant-fidelity.yml',
    '.github/workflows/mobile-browser.yml',
    '.github/workflows/stone-browser.yml',
    '.github/workflows/summary-pricing-browser.yml',
    '.github/workflows/arc13-inventory-integrity.yml'
  ];
  for (const workflowPath of unrelated) {
    const workflow = readFileSync(path.join(root, workflowPath), 'utf8');
    const exclusions = workflow.match(/- '!app\/tools\/test-v5-normal-save\.js'/g) ?? [];
    assert.equal(exclusions.length, 2, `${workflowPath} must exclude the test from both push and pull_request fan-out`);
  }
});

test('unclassified historical paths trigger the conservative fallback', () => {
  const selection = selectBundles(['app/unknown/new-contract.js'], map);
  assert.deepEqual(ids(selection), allBundleIds);
  assert.deepEqual(selection.unknownPaths, ['app/unknown/new-contract.js']);
  assert(selection.fallback.reasons.includes('unclassified-path'));
});

test('empty or mixed known/unknown diffs do not narrow validation', () => {
  const empty = selectBundles([], map);
  const mixed = selectBundles(['app/landing/header-menu.js', 'architecture/new-contract.md'], map);
  assert.equal(empty.fallback.enabled, true);
  assert.deepEqual(ids(empty), allBundleIds);
  assert.equal(mixed.fallback.enabled, true);
  assert.deepEqual(ids(mixed), allBundleIds);
});

test('each bundle names at least one workflow, executable command, assertion, path, and risk', () => {
  for (const bundle of map.bundles) {
    assert(bundle.paths.length > 0, `${bundle.id} needs path coverage`);
    assert(bundle.risks.length > 0, `${bundle.id} needs a risk`);
    assert(bundle.execution.length > 0, `${bundle.id} needs an execution path`);
    for (const entry of bundle.execution) {
      assert(entry.workflow && entry.scope, `${bundle.id} needs a workflow and scope`);
      assert(entry.commands.length > 0, `${bundle.id} needs executable commands`);
      assert(entry.assertion, `${bundle.id} needs a named assertion`);
      const workflowPath = path.join(root, entry.workflow);
      assert(existsSync(workflowPath), `${bundle.id} references a missing workflow: ${entry.workflow}`);
      const workflow = readFileSync(workflowPath, 'utf8');
      for (const command of entry.commands) {
        const referencedFiles = command.match(/(?:tests|app\/tools|tools)\/[\w./-]+/g) ?? [];
        for (const referencedFile of referencedFiles) {
          assert(workflow.includes(referencedFile), `${bundle.id} maps a command that is absent from ${entry.workflow}: ${referencedFile}`);
        }
      }
    }
  }
});


test('impact-map commands resolve to workflow triggers, jobs, and executable steps', () => {
  for (const bundle of map.bundles) {
    for (const execution of bundle.execution) {
      const workflowSource = readFileSync(path.join(root, execution.workflow), 'utf8');
      const parsed = definition(workflowSource, execution.workflow, 'current-workflow-blob');
      const declaredEvents = new Set(parsed.events.map(({ name }) => name));
      for (const event of ['pull_request', 'push', 'workflow_dispatch', 'schedule']) {
        if (execution.scope.includes(event)) {
          assert(declaredEvents.has(event),
            bundle.id + ' claims ' + event + ' scope absent from ' + execution.workflow);
        }
      }

      for (const expectedCommand of execution.commands) {
        const routes = parsed.commands.filter(({ command }) => command.includes(expectedCommand));
        assert(routes.length > 0,
          bundle.id + ' maps a command that is not an executable run step in ' + execution.workflow + ': ' + expectedCommand);
        assert(routes.some((route) => route.jobId && Object.hasOwn(route, 'jobIf')
          && Object.hasOwn(route, 'if') && typeof route.sha256 === 'string' && route.sha256.length === 64),
        bundle.id + ' command route must retain its job, conditions, and command digest: ' + expectedCommand);
      }
      assert(execution.assertion,
        bundle.id + ' executable routes must remain connected to a named assertion');
    }
  }
});

const assertionCrosswalk = JSON.parse(readFileSync(
  path.join(root, 'tools/ci/tst-002-buyer-boundary-crosswalk.json'), 'utf8'
));

test('Related grant management evidence resolves to its executable workflow', () => {
  assert.equal(assertionCrosswalk.relatedAssertions.length, 1);
  for (const entry of assertionCrosswalk.relatedAssertions) {
    const source = readFileSync(path.join(root, entry.testFile), 'utf8');
    const workflow = readFileSync(path.join(root, entry.workflow), 'utf8');
    assert(source.includes('test("' + entry.test + '"'));
    assert(entry.anchors.length > 0);
    for (const anchor of entry.anchors) assert(source.includes(anchor), anchor);
    assert(workflow.includes('run: ' + entry.command));
    assert(workflow.includes("'" + entry.testFile + "'"));
  }
});

test('Buyer assertion crosswalk resolves each assurance to its source and reachable CI route', () => {
  assert.equal(assertionCrosswalk.schema, 'M2DAssertionContractCrosswalk/1');
  assert.equal(assertionCrosswalk.workItem, 'TST-002');
  assert.equal(assertionCrosswalk.status, 'partial');
  assert(assertionCrosswalk.scopeLimit.includes('does not claim full TST-002 coverage'));
  assert.equal(assertionCrosswalk.sourcePin.developmentSha, '8517b708c5b05693c1522894d410e28e8686c593');

  const execution = assertionCrosswalk.execution;
  const bundle = map.bundles.find((candidate) => candidate.id === assertionCrosswalk.slice);
  assert(bundle, 'the crosswalk slice must resolve to an impact bundle');
  assert(bundle.contract.includes('DOM-013'));
  assert(bundle.execution.some((entry) =>
    entry.workflow === execution.workflow && entry.commands.includes(execution.command)
  ), 'the impact bundle must identify the same executable route');

  const workflowSource = readFileSync(path.join(root, execution.workflow), 'utf8');
  const parsedWorkflow = definition(workflowSource, execution.workflow, 'current-workflow-blob');
  const triggerEvents = new Map(parsedWorkflow.events.map((event) => [event.name, event]));
  for (const eventName of execution.events) {
    const event = triggerEvents.get(eventName);
    assert(event, execution.workflow + ' must declare ' + eventName);
    assert.deepEqual(event.branches, execution.branches,
      execution.workflow + ' branch filter must match the crosswalk');
    assert(event.paths.includes(execution.pathFilter),
      execution.workflow + ' ' + eventName + ' paths must reach ' + execution.path);
  }

  const route = parsedWorkflow.commands.find((candidate) =>
    candidate.jobId === execution.job && candidate.command.includes(execution.command)
  );
  assert(route, 'the named job must execute the exact test command');
  assert.equal(route.jobIf, null, 'the mapped job must not be conditionally skipped');
  assert.equal(route.if, null, 'the mapped test step must not be conditionally skipped');
  assert.equal(route.sha256.length, 64);

  const ids = new Set();
  for (const assertion of assertionCrosswalk.assertions) {
    assert(!ids.has(assertion.assertionId), 'assertion IDs must be unique: ' + assertion.assertionId);
    ids.add(assertion.assertionId);
    assert(assertion.source.file && assertion.source.test);
    assert(assertion.contract.length && assertion.risk && assertion.consumer);
    assert(assertion.state && assertion.fixture && assertion.owner);
    assert(['E0', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6'].includes(assertion.evidence.level));
    assert.equal(assertion.evidence.level, 'E2');
    assert.equal(assertion.trigger.workflow, execution.workflow);
    assert.equal(assertion.trigger.job, execution.job);
    assert.equal(assertion.trigger.command, execution.command);
    assert.deepEqual(assertion.trigger.events, execution.events);
    assert.deepEqual(assertion.trigger.branches, execution.branches);
    assert.equal(assertion.trigger.path, execution.pathFilter);

    const sourcePath = path.join(root, assertion.source.file);
    assert(existsSync(sourcePath), assertion.assertionId + ' source file must exist');
    const source = readFileSync(sourcePath, 'utf8');
    assert(source.includes('test("' + assertion.source.test + '"'),
      assertion.assertionId + ' must resolve to its named runtime test');
    for (const anchor of assertion.source.anchors) {
      assert(source.includes(anchor), assertion.assertionId + ' source assertion anchor is missing: ' + anchor);
    }
  }
  assert.equal(ids.size, 8, 'this reviewed slice currently maps eight assertion groups');
});

const maskAssertionCrosswalk = JSON.parse(readFileSync(
  path.join(root, 'tools/ci/tst-004-mask-assertion-crosswalk.json'), 'utf8'
));

test('TST-004 mask assertions resolve to exact sources and the reachable asset gate', () => {
  assert.equal(maskAssertionCrosswalk.schema, 'M2DAssertionContractCrosswalk/1');
  assert.equal(maskAssertionCrosswalk.workItem, 'TST-004');
  assert.equal(maskAssertionCrosswalk.status, 'partial');
  assert(maskAssertionCrosswalk.scopeLimit.includes('does not complete TST-004'));

  const execution = maskAssertionCrosswalk.execution;
  const bundle = map.bundles.find((candidate) => candidate.id === maskAssertionCrosswalk.slice);
  assert(bundle, 'the mask slice must resolve to an impact bundle');
  assert(bundle.contract.includes('approved asset pixel/mask contracts'));
  assert.equal(bundle.execution[0].scope, execution.scope);

  const workflowSource = readFileSync(path.join(root, execution.workflow), 'utf8');
  const parsedWorkflow = definition(workflowSource, execution.workflow, 'current-workflow-blob');
  const triggerEvents = new Map(parsedWorkflow.events.map((event) => [event.name, event]));
  for (const [eventName, expected] of Object.entries(execution.routes)) {
    const event = triggerEvents.get(eventName);
    assert(event, execution.workflow + ' must declare ' + eventName);
    assert.deepEqual(event.branches, expected.branches,
      execution.workflow + ' ' + eventName + ' branch filter must match the crosswalk');
    if (expected.pathIncludes === null) {
      assert.equal(event.paths, null,
        execution.workflow + ' ' + eventName + ' must remain unfiltered by paths');
    } else {
      for (const pathFilter of expected.pathIncludes) {
        assert(event.paths.includes(pathFilter),
          execution.workflow + ' ' + eventName + ' must watch ' + pathFilter);
      }
    }
  }

  const route = parsedWorkflow.commands.find((candidate) =>
    candidate.jobId === execution.job && candidate.step === execution.step
  );
  assert(route, 'the named job must execute the mask validation step');
  assert.equal(route.jobIf, execution.jobCondition, 'the mapped job condition must be recorded');
  assert.equal(route.if, execution.stepCondition, 'the mapped step condition must be recorded');
  for (const command of execution.commands) {
    assert(route.command.includes(command), 'mask gate command is missing: ' + command);
  }
  assert(route.command.includes('if [ "$MASK_RC" -ne 0 ] || [ "$PIXEL_RC" -ne 0 ]; then'));

  const ids = new Set();
  for (const assertion of maskAssertionCrosswalk.assertions) {
    assert(!ids.has(assertion.assertionId), 'assertion IDs must be unique: ' + assertion.assertionId);
    ids.add(assertion.assertionId);
    assert(assertion.contract.length && assertion.risk && assertion.consumer.length);
    assert(assertion.state && assertion.fixture && assertion.owner);
    assert.equal(assertion.trigger.workflow, execution.workflow);
    assert.equal(assertion.trigger.job, execution.job);
    assert.equal(assertion.trigger.step, execution.step);
    assert.deepEqual(assertion.trigger.events, Object.keys(execution.routes));

    const sourcePath = path.join(root, assertion.source.file);
    assert(existsSync(sourcePath), assertion.assertionId + ' source file must exist');
    const source = readFileSync(sourcePath, 'utf8');
    if (assertion.source.test) {
      assert(source.includes('def ' + assertion.source.test + '('),
        assertion.assertionId + ' must resolve to its named Python test');
    }
    for (const anchor of assertion.source.anchors) {
      assert(source.includes(anchor), assertion.assertionId + ' source anchor is missing: ' + anchor);
    }
  }
  assert.equal(ids.size, 3, 'this reviewed slice maps three mask assertion groups');
  assert.equal(maskAssertionCrosswalk.runtimeEvidence.conclusion, 'success');
  assert.equal(maskAssertionCrosswalk.runtimeEvidence.job, execution.job);
});

const publicNavigationCrosswalk = JSON.parse(readFileSync(
  path.join(root, 'tools/ci/tst-004-public-navigation-crosswalk.json'), 'utf8'
));

test('TST-004 public navigation assertions resolve to exact reachable workflow routes', () => {
  assert.equal(publicNavigationCrosswalk.schema, 'M2DAssertionContractCrosswalk/1');
  assert.equal(publicNavigationCrosswalk.workItem, 'TST-004');
  assert.equal(publicNavigationCrosswalk.status, 'partial');
  assert(publicNavigationCrosswalk.scopeLimit.includes('does not map every setup/static command'));

  const bundle = map.bundles.find((candidate) => candidate.id === publicNavigationCrosswalk.slice);
  assert(bundle, 'the public navigation slice must resolve to an impact bundle');
  const browserExecutions = bundle.execution.filter((entry) => entry.commands.some((command) =>
    command.includes('tests/ci/public-navigation-semantic-browser.mjs') ||
    command.includes('tests/viewer-secondary-header-browser-gate.mjs')));
  assert.deepEqual(publicNavigationCrosswalk.executions.map((entry) => entry.workflow),
    browserExecutions.map((entry) => entry.workflow),
    'crosswalk routes must match the browser routes in the impact bundle');
  assert.equal(publicNavigationCrosswalk.executions.length, 3);
  assert.equal(publicNavigationCrosswalk.scenarioModel.count, 124);
  assert(publicNavigationCrosswalk.scenarioModel.statement.includes('Viewer depth-2 20-case contract is separate'));

  const routesById = new Map();
  for (const execution of publicNavigationCrosswalk.executions) {
    assert(!routesById.has(execution.id), 'execution IDs must be unique');
    routesById.set(execution.id, execution);
    const bundleExecution = bundle.execution.find((entry) => entry.workflow === execution.workflow);
    assert(bundleExecution, 'each execution must exist in the impact bundle');
    assert(bundleExecution.commands.includes(execution.command),
      execution.workflow + ' impact entry must map the same browser command');

    const source = readFileSync(path.join(root, execution.workflow), 'utf8');
    const parsed = definition(source, execution.workflow, 'current-workflow-blob');
    const eventMap = new Map(parsed.events.map((event) => [event.name, event]));
    for (const [eventName, expected] of Object.entries(execution.routes)) {
      const event = eventMap.get(eventName);
      assert(event, execution.workflow + ' must declare ' + eventName);
      assert.deepEqual(event.branches, expected.branches,
        execution.workflow + ' ' + eventName + ' branch filter must match the crosswalk');
      assert.deepEqual(event.types, expected.types,
        execution.workflow + ' ' + eventName + ' activity types must match the crosswalk');
      if (expected.pathIncludes === null) {
        assert.equal(event.paths, null,
          execution.workflow + ' ' + eventName + ' must remain unfiltered by paths');
      } else {
        const paths = expected.pathIncludes.flatMap(file => file === "tests/user-review-accessibility-browser.cjs"
          ? [file, "app/config/index.html", "app/app.js", "app/styles.css"] : [file]);
        assert.deepEqual(event.paths, paths,
          execution.workflow + ' ' + eventName + ' path filters must match exactly');
      }
    }

    const route = parsed.commands.find((candidate) =>
      candidate.jobId === execution.job && candidate.step === execution.step
    );
    assert(route, 'the named workflow step must exist');
    assert(route.command.includes(execution.command),
      execution.workflow + ' must execute the mapped browser command');
    assert.equal(route.jobIf, execution.jobCondition, 'the mapped job condition must be recorded');
    assert.equal(route.if, execution.stepCondition, 'the mapped step condition must be recorded');
  }

  const development = routesById.get('development-public-navigation');
  const production = routesById.get('main-nav005-public-header');
  assert.deepEqual(development.routes.pull_request.branches, ['development']);
  assert.deepEqual(production.routes.pull_request.branches, ['main']);
  assert.deepEqual(development.routes.push.branches, ['development']);
  assert(development.routes.pull_request.pathIncludes.includes('tests/ci/public-navigation-semantic-browser.mjs'),
    'the development PR route must watch the shared browser test');
  assert(development.routes.pull_request.pathIncludes.includes('architecture/generated/**'),
    'the development route still watches other generated artifacts');
  assert(development.routes.pull_request.pathIncludes.includes('!architecture/generated/primary-pages.manifest.json'),
    'the generated primary-page manifest is routed to its dedicated integrity check instead of the 124-case browser run');
  const inventoryWorkflow = definition(readFileSync(
    path.join(root, '.github/workflows/arc13-inventory-integrity.yml'), 'utf8'
  ), '.github/workflows/arc13-inventory-integrity.yml', 'current-workflow-blob');
  for (const eventName of ['pull_request', 'push']) {
    const event = inventoryWorkflow.events.find((candidate) => candidate.name === eventName);
    assert(event?.paths.includes('architecture/generated/primary-pages.manifest.json'),
      'ARC-13 must keep its exact manifest integrity trigger for ' + eventName);
  }
  assert(production.routes.pull_request.pathIncludes.includes('tests/ci/public-navigation-semantic-browser.mjs'),
    'the main PR route must watch the shared browser test');

  const browserSource = readFileSync(path.join(root, 'tests/ci/public-navigation-semantic-browser.mjs'), 'utf8');
  const assertionIds = new Set();
  for (const assertion of publicNavigationCrosswalk.assertions) {
    assert(!assertionIds.has(assertion.assertionId), 'assertion IDs must be unique');
    assertionIds.add(assertion.assertionId);
    assert(assertion.contract.length && assertion.risk && assertion.consumer.length);
    assert(assertion.state && assertion.fixture && assertion.owner);
    assert(assertion.executionIds.length > 0);
    for (const executionId of assertion.executionIds) {
      assert(routesById.has(executionId), assertion.assertionId + ' must resolve to a declared workflow route');
    }
    for (const anchor of assertion.source.anchors) {
      assert(browserSource.includes(anchor), assertion.assertionId + ' source assertion anchor is missing: ' + anchor);
    }
  }
  assert.equal(assertionIds.size, 9, 'this slice maps navigation plus separate local zoom and font groups');
  for (const id of ['public-browser-zoom', 'public-default-font']) {
    const row = publicNavigationCrosswalk.assertions.find(entry => entry.assertionId === id);
    assert.deepEqual(row.executionIds, ['development-public-navigation', 'main-nav005-public-header']);
    assert(row.fixture.includes('excluded from hosted WebKit'));
  }
  assert(browserSource.includes('if(HOSTED_WEBKIT || !requestedEngines.includes("chromium"))return;'));
  assert(browserSource.includes('The tabs.setZoom extension receipt is a separate local Chromium check'));
  assert.equal(publicNavigationCrosswalk.browserZoomAndFontReadback.pullRequest, 1593);
  const publication = publicNavigationCrosswalk.publicationReadback;
  assert.equal(publication.pullRequest, 1595);
  assert.equal(publication.context, 'production');
  assert.match(publication.deployId, /^[a-f0-9]{24}$/);
  const publishedBlob = execFileSync('git', ['rev-parse',
    publication.mainSha + ':tests/ci/public-navigation-semantic-browser.mjs'
  ], {cwd: root, encoding: 'utf8'}).trim();
  assert.equal(publishedBlob, publication.browserAssertionsBlobSha,
    'the production readback pins the published browser assertions');
  assert(browserSource.includes('header controls remain in viewport'));
  assert(browserSource.includes('expanded navigation remains in viewport'));

  const fullscreen = publicNavigationCrosswalk.assertions.find((entry) => entry.assertionId === 'development-public-video-fullscreen');
  assert.deepEqual(fullscreen.executionIds, ['development-public-navigation']);
  assert.equal(fullscreen.source.file, 'tests/ci/public-navigation-semantic-browser.mjs');
  const proof = publicNavigationCrosswalk.supplementalReadback;
  const blob = execFileSync('git', ['rev-parse', proof.developmentSha + ':' + fullscreen.source.file], {cwd: root, encoding: 'utf8'}).trim();
  assert.equal(blob, proof.browserAssertionsBlobSha, 'the supplemental proof pins the integrated development source');

  const viewer = publicNavigationCrosswalk.adjacentIndependentGate;
  assert.equal(viewer.scenarioCount, 20);
  assert.notEqual(viewer.workflow, development.workflow,
    'the depth-2 Viewer gate remains independent of the shared 124-case route');
  assert.notEqual(viewer.workflow, production.workflow,
    'the depth-2 Viewer gate remains independent of the production-bound shared route');
});

test('configuration boundary ignores only the unrelated shared UI copy catalog', () => {
  const workflowPath = '.github/workflows/buyer-configuration-boundary.yml';
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  const expectedConsumerPaths = [
    'app/tools/v5-publication-preflight.js',
    'app/tools/test-published-configuration.js',
    'app/tools/test-v5-normal-save.js',
    'app/tools/test-v5-endpoint-safety.js',
    'app/tools/test-published-buyer-projection.js',
    'netlify/functions/configuration.mjs',
    'netlify/functions/buyer-configuration.mjs',
    'tests/buyer-configuration-endpoint.test.mjs'
  ];
  for (const eventName of ['pull_request', 'push']) {
    const event = workflow.events.find((candidate) => candidate.name === eventName);
    assert(event, workflowPath + ' must retain ' + eventName);
    assert(event.paths.includes('app/core/**'), 'other core configuration contracts remain watched');
    assert(event.paths.includes('!app/core/ui-copy.js'), 'the copy catalog is excluded by exact path only');
    for (const consumerPath of expectedConsumerPaths) {
      assert(event.paths.includes(consumerPath), 'configuration boundary must still watch ' + consumerPath);
    }
  }
  for (const consumerPath of expectedConsumerPaths) {
    const source = readFileSync(path.join(root, consumerPath), 'utf8');
    assert.doesNotMatch(source, /ui-copy\.js/, consumerPath + ' does not consume the UI copy catalog');
  }
});

test('Admin and temporary-session access changes select their authorization boundary bundle', () => {
  const focusedPaths = [
    'app/core/private-navigation.js',
    'netlify/functions/access-grants.mjs',
    'tests/ci/access-surface-boundaries.test.mjs',
    'tests/access-session-browser.cjs',
    'tests/private-menu-logout-browser.cjs'
  ];
  const selection = selectBundles(focusedPaths, map);
  assert.deepEqual(ids(selection), ['buyer-configuration-boundary', 'access-surface']);
  assert.equal(selection.fallback.enabled, false);
  assert.deepEqual(selection.unknownPaths, []);

  const workflowPath = '.github/workflows/development-access-dto-boundary.yml';
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  for (const eventName of ['pull_request', 'push']) {
    const event = workflow.events.find((candidate) => candidate.name === eventName);
    assert(event, workflowPath + ' must retain ' + eventName);
    assert.deepEqual(event.branches, ['main', 'development']);
    for (const changedPath of focusedPaths) {
      assert(event.paths.includes(changedPath), workflowPath + ' must watch ' + changedPath);
    }
  }

  const routes = [
    ['authorization-contract', 'node --test tests/ci/access-surface-boundaries.test.mjs'],
    ['access-session-browser', 'node tests/access-session-browser.cjs'],
    ['access-session-browser', 'node tests/private-menu-logout-browser.cjs']
  ];
  for (const [jobId, command] of routes) {
    assert(selection.selectedBundles.find(bundle => bundle.id === 'access-surface').execution.some((entry) =>
      entry.workflow === workflowPath && entry.commands.includes(command)
    ), 'impact map must preserve the exact command for ' + jobId);
    assert(workflow.commands.some((entry) => entry.jobId === jobId && entry.command.includes(command)),
      workflowPath + ' must run the command in ' + jobId);
  }
});

test('Admin hierarchy edit and V5 round-trip changes select the existing browser gate', () => {
  const focusedPaths = [
    'app/core/hierarchy-editor.js',
    'tests/admin-v5-save-browser.cjs'
  ];
  const selection = selectBundles(focusedPaths, map);
  assert.deepEqual(ids(selection), ['admin-hierarchy-editing', 'admin-initial-state-buyer-consumer'],
    'the Admin V5 fixture feeds both hierarchy persistence and the Buyer consumer contract');
  assert.equal(selection.fallback.enabled, false);
  assert.deepEqual(selection.unknownPaths, []);

  const bundle = selection.selectedBundles.find(entry => entry.id === 'admin-hierarchy-editing');
  const workflowPath = '.github/workflows/admin-hierarchy-browser.yml';
  const execution = bundle.execution.find((entry) => entry.workflow === workflowPath);
  assert(execution, 'hierarchy round-trip maps to the existing Admin browser gate');
  assert(execution.commands.includes('node tests/admin-v5-save-browser.cjs'));

  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  for (const eventName of ['pull_request', 'push']) {
    const event = workflow.events.find((candidate) => candidate.name === eventName);
    assert(event, workflowPath + ' must retain ' + eventName);
    assert(event.paths.includes('app/admin/**'), workflowPath + ' must watch Admin hierarchy source');
    for (const changedPath of ['app/core/hierarchy-editor.js', 'app/core/administration-v5.js', 'tests/admin-v5-save-browser.cjs']) {
      assert(event.paths.includes(changedPath), workflowPath + ' must watch ' + changedPath);
    }
  }
  assert.deepEqual(workflow.events.find((event) => event.name === 'push').branches, ['main']);
  for (const command of execution.commands) {
    assert(workflow.commands.some((entry) => entry.command.includes(command)),
      workflowPath + ' must run mapped command: ' + command);
  }
});

test('Admin initial Configurator state maps to the Buyer saved-V5 consumer gate', () => {
  const selection = selectBundles(['tests/buyer-v5-browser.cjs'], map);
  assert(selection.selectedBundles.some(bundle => bundle.id === 'admin-initial-state-buyer-consumer'));
  assert.equal(selection.fallback.enabled, false);
  assert.deepEqual(selection.unknownPaths, []);
  const bundle = selection.selectedBundles.find(entry => entry.id === 'admin-initial-state-buyer-consumer');
  const workflowPath = '.github/workflows/flow-layout-browser.yml';
  const execution = bundle.execution.find(entry => entry.workflow === workflowPath);
  assert(execution, 'saved Admin state to Buyer maps to the existing Flow browser gate');
  assert(bundle.contract.includes('DOM-009 Admin-authored object content reaches the Buyer detail'));
  assert(execution.commands.includes('node tests/admin-v5-save-browser.cjs'));
  assert(execution.commands.includes('node tests/buyer-v5-browser.cjs /tmp/buyer-v5-review'));
  assert(bundle.paths.includes('app/styles.css'));
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  for (const eventName of ['pull_request', 'push']) {
    const event = workflow.events.find(candidate => candidate.name === eventName);
    assert(event, workflowPath + ' must retain ' + eventName);
    assert(event.paths.includes('tests/buyer-v5-browser.cjs'));
    assert(event.paths.includes('tests/admin-v5-save-browser.cjs'));
  }
  assert.deepEqual(workflow.events.find(event => event.name === 'push').branches, ['main']);
});

test('Admin and Identity policy changes retain their distinct access and configuration contracts', () => {
  const admin = selectBundles(['app/admin/admin.js'], map);
  assert.deepEqual(ids(admin), ['viewer-pricing', 'admin-hierarchy-editing', 'access-surface'],
    'Admin source has independent pricing, hierarchy, and authorization contracts');

  const policy = selectBundles(['netlify/access/identity-policy.mjs'], map);
  assert.deepEqual(ids(policy), ['buyer-configuration-boundary', 'access-surface'],
    'shared identity policy feeds both Buyer and broader session authorization contracts');
});


test('public navigation gates watch all directly observed editorial and shared-header consumers', () => {
  const sharedPaths = ["app/config/index.html","app/app.js","app/styles.css","app/core/ui-copy.js","app/landing/data.js","app/landing/landing.js","app/about/about.js","app/about/about.css","app/how-it-works/how-it-works.js","app/viewer/viewer.css","app/core/ui-theme.js","app/public-theme.css","app/ui-theme.css"];
  const publicBundle = map.bundles.find((entry) => entry.id === 'public-navigation');
  for (const changedPath of sharedPaths) {
    const selection = selectBundles([changedPath], map);
    assert(selection.selectedBundles.some((entry) => entry.id === publicBundle.id), changedPath + ' must map to navigation');
  }
  const viewerPath = '.github/workflows/development-viewer-nav005-semantic.yml';
  const viewerGate = definition(readFileSync(path.join(root, viewerPath), 'utf8'), viewerPath, 'current-workflow-blob');
  for (const eventName of ['pull_request', 'push']) {
    const event = viewerGate.events.find((entry) => entry.name === eventName);
    for (const changedPath of ["app/landing/header-menu.js","app/ui-theme.css","app/public-theme.css"]) {
      assert(event?.paths.includes(changedPath), 'depth-2 Viewer gate must watch ' + changedPath);
    }
  }
});


test('theme shell consumer paths select the real local V5 browser gate', () => {
  const bundle = map.bundles.find(entry => entry.id === 'theme-shells');
  for (const logo of ['app/branding/logo-light-splash-1548.png', 'app/branding/logo-dark-splash-1548.png']) {
    assert(bundle.paths.includes(logo), logo + ' must select the themed brand browser check');
  }
  const workflowPath = '.github/workflows/mobile-browser.yml';
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  for (const changedPath of bundle.paths.filter(value => value.startsWith('app/') || value.startsWith('tests/'))) {
    const selection = selectBundles([changedPath], map);
    assert(ids(selection).includes('theme-shells'), changedPath + ' must select theme shell evidence');
    assert.equal(selection.fallback.enabled, false, changedPath + ' is explicitly classified');
    for (const eventName of ['pull_request', 'push']) {
      const event = workflow.events.find(entry => entry.name === eventName);
      assert(event?.paths.includes(changedPath) || (changedPath.startsWith('app/') && event?.paths.includes('app/**')), changedPath + ' must trigger ' + eventName);
    }
  }
  const command = 'node tests/ui-theme-browser.cjs /tmp/mobile-browser-review';
  assert(workflow.commands.some(entry => entry.command.includes(command)), 'actual theme shell command is reachable');
});


test('private header consumers and shared theme/copy inputs retain access gate reachability', () => {
  const paths = ["app/config/index.html","app/admin.html","app/core/ui-copy.js","app/core/ui-theme.js","app/ui-theme.css","app/access/manage.html"];
  const workflowPath = '.github/workflows/development-access-dto-boundary.yml';
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  for (const changedPath of paths) {
    assert(ids(selectBundles([changedPath], map)).includes('access-surface'), changedPath + ' selects private header evidence');
    for (const eventName of ['pull_request', 'push']) {
      const event = workflow.events.find(entry => entry.name === eventName);
      assert(event?.paths.includes(changedPath) || (changedPath.startsWith('app/access/') && event?.paths.includes('app/access/**')), changedPath + ' triggers ' + eventName);
    }
  }
});

test('Buyer summary pricing changes select the local summary contract', () => {
  const workflowPath = '.github/workflows/summary-pricing-browser.yml';
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  for (const changedPath of ['app/app.js', 'app/core/pricing.js', 'app/core/pricing-contract.js', 'tests/summary-pricing-browser.cjs', 'tests/ci/config-target-preflight.cjs']) {
    const selection = selectBundles([changedPath], map);
    assert.equal(selection.fallback.enabled, false, changedPath);
    const bundle = selection.selectedBundles.find(entry => entry.id === 'buyer-summary-pricing');
    assert(bundle, changedPath + ' must select Buyer summary pricing');
    assert(bundle.execution.some(entry => entry.workflow === workflowPath && entry.commands.some(command => command.startsWith('node tests/summary-pricing-browser.cjs'))));
    for (const eventName of ['pull_request', 'push']) {
      const event = workflow.events.find(entry => entry.name === eventName);
      assert(event?.paths.includes(changedPath) || (changedPath.startsWith('app/') && event?.paths.includes('app/**')), changedPath + ' must reach ' + eventName);
    }
  }
});


test('flow and Viewer secondary changes resolve to their actual browser gates', () => {
  const cases = [
    {
      id: 'configurator-flow-layout',
      paths: ['app/core/flow-layout.js', 'app/core/flow-model.js', 'app/core/layout-profiles.js',
        'app/core/presentation-contract.js', 'app/data/presentation-policy-defaults.js',
        'tests/flow-layout-browser.cjs', 'tests/ci/nav-flow-responsive-crossbrowser.cjs'],
      workflow: '.github/workflows/flow-layout-browser.yml', pushBranch: 'main'
    },
    {
      id: 'viewer-secondary-navigation',
      paths: ['app/viewer/viewer.js', 'app/viewer/data.js', 'app/viewer/index.html',
        'app/viewer/viewer.css', 'tests/viewer-secondary-header-browser-gate.mjs',
        'app/landing/header-menu.js', 'app/core/ui-copy.js', 'app/core/ui-theme.js', 'app/ui-theme.css',
        'app/public-theme.css', 'architecture/fragments/primary-header.routes.json', 'tests/ui-theme-contract.cjs'],
      workflow: '.github/workflows/development-viewer-nav005-semantic.yml', pushBranch: 'development'
    }
  ];
  for (const row of cases) {
    const workflow = definition(readFileSync(path.join(root, row.workflow), 'utf8'), row.workflow, 'current-workflow-blob');
    const bundle = map.bundles.find(entry => entry.id === row.id);
    assert(bundle, row.id + ' must exist');
    const execution = bundle.execution.find(entry => entry.workflow === row.workflow);
    assert(execution, row.id + ' must reference its browser workflow');
    for (const changedPath of row.paths) {
      const selection = selectBundles([changedPath], map);
      assert.equal(selection.fallback.enabled, false, changedPath + ' must have a specific route');
      assert(selection.selectedBundles.some(entry => entry.id === row.id));
      for (const eventName of ['pull_request', 'push']) {
        const event = workflow.events.find(entry => entry.name === eventName);
        assert(event?.paths.includes(changedPath), row.workflow + ' must watch ' + changedPath);
        if (eventName === 'push') assert(event.branches.includes(row.pushBranch));
      }
    }
    for (const command of execution.commands) {
      assert(workflow.commands.some(step => step.command.includes(command)), row.workflow + ' must execute ' + command);
    }
  }
});

test('shared scene changes select the existing consumer browser gates', () => {
  const bundle = map.bundles.find(entry => entry.id === 'shared-scene');
  assert(bundle);
  for (const changedPath of bundle.paths) {
    const selection = selectBundles([changedPath], map);
    assert.equal(selection.fallback.enabled, false, changedPath);
    assert(ids(selection).includes(bundle.id), changedPath);
  }
  const stonePath = '.github/workflows/stone-browser.yml';
  const stone = definition(readFileSync(path.join(root, stonePath), 'utf8'), stonePath, 'current-workflow-blob');
  for (const eventName of ['pull_request', 'push']) {
    const event = stone.events.find(entry => entry.name === eventName);
    assert(event?.paths.includes('app/**'), 'Stone must cover all shared scene sources on ' + eventName);
  }
  const viewerPath = '.github/workflows/viewer-base-price-contract-gate.yml';
  const viewer = definition(readFileSync(path.join(root, viewerPath), 'utf8'), viewerPath, 'current-workflow-blob');
  for (const eventName of ['pull_request', 'push']) {
    const event = viewer.events.find(entry => entry.name === eventName);
    for (const source of ['app/core/scene-component.js', 'app/core/scene-component.css', 'app/core/scene-geometry.js'])
      assert(event?.paths.includes(source), 'Viewer must cover ' + source + ' on ' + eventName);
  }
  for (const execution of bundle.execution) {
    const workflow = definition(readFileSync(path.join(root, execution.workflow), 'utf8'), execution.workflow, 'current-workflow-blob');
    for (const command of execution.commands)
      assert(workflow.commands.some(step => step.command.includes(command)), execution.workflow + ' executes ' + command);
  }
});
test('image fallback selects the existing accessible browser and contract gates', () => {
  const bundle = map.bundles.find(entry => entry.id === 'public-image-fallback');
  assert(bundle);
  for (const changedPath of bundle.paths) {
    const selection = selectBundles([changedPath], map);
    assert.equal(selection.fallback.enabled, false);
    assert(ids(selection).includes(bundle.id), changedPath);
  }
  const execution = bundle.execution[0];
  const workflowSource = readFileSync(path.join(root, execution.workflow), 'utf8');
  assert.equal((workflowSource.match(/retention-days:/g) || []).length, 1);
  assert.match(workflowSource, /retention-days: 3\b/);
  const workflow = definition(workflowSource, execution.workflow, 'current-workflow-blob');
  for (const command of execution.commands)
    assert(workflow.commands.some(step => step.command.includes(command)), command);
  for (const eventName of ['pull_request', 'push']) {
    const event = workflow.events.find(entry => entry.name === eventName);
    for (const changedPath of bundle.paths)
      assert(event?.paths.includes(changedPath), changedPath + ' must trigger ' + eventName);
  }
});

test('renamed sources retain both old and new impact contracts', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'm2d-impact-rename-'));
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    git('init', '--quiet');
    git('config', 'user.name', 'Impact contract');
    git('config', 'user.email', 'impact@example.invalid');
    mkdirSync(path.join(dir, 'app/landing'), { recursive: true });
    mkdirSync(path.join(dir, 'app/core'), { recursive: true });
    writeFileSync(path.join(dir, 'app/landing/header-menu.js'), 'same content\n');
    git('add', '.'); git('commit', '--quiet', '-m', 'before');
    const base = git('rev-parse', 'HEAD');
    renameSync(path.join(dir, 'app/landing/header-menu.js'), path.join(dir, 'app/core/public-video-fullscreen.js'));
    git('add', '-A'); git('commit', '--quiet', '-m', 'after');
    const head = git('rev-parse', 'HEAD');
    const selection = JSON.parse(execFileSync(process.execPath, [
      path.join(root, 'tools/ci/select-test-bundles.mjs'), '--base', base, '--head', head
    ], { cwd: dir, encoding: 'utf8' }));
    assert.deepEqual(selection.changedPaths, ['app/core/public-video-fullscreen.js', 'app/landing/header-menu.js']);
    for (const id of ['public-navigation', 'viewer-secondary-navigation', 'public-video-player'])
      assert(ids(selection).includes(id), id);
    assert.equal(selection.fallback.enabled, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Configurator focus and copy changes select the reachable keyboard gate', () => {
  const workflowPath = '.github/workflows/keyboard-browser.yml';
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  for (const changedPath of ['app/app.js', 'app/config/index.html', 'app/styles.css',
    'app/core/keyboard-shortcuts.js', 'app/core/ui-copy.js',
    'tests/keyboard-browser.cjs', 'tests/ci/ux04-geometry-focus-v5.cjs']) {
    const selection = selectBundles([changedPath], map);
    const bundle = selection.selectedBundles.find(entry => entry.id === 'configurator-keyboard');
    assert(bundle, changedPath);
    assert(bundle.execution[0].commands.includes('node tests/keyboard-browser.cjs /tmp/keyboard-browser-review'));
    for (const eventName of ['pull_request', 'push']) {
      const event = workflow.events.find(entry => entry.name === eventName);
      assert(event?.paths.includes(changedPath), eventName + ' must watch ' + changedPath);
    }
  }
});

test('Configurator static copy retains the reachable keyboard contract', () => {
  const selection = selectBundles(['app/config/static-copy.js'], map);
  assert.deepEqual(ids(selection), ['configurator-keyboard']);
  assert.equal(selection.fallback.enabled, false);
  const workflow = readFileSync(path.join(root, '.github/workflows/keyboard-browser.yml'), 'utf8');
  const trigger = "'app/config/static-copy.js'";
  assert.equal(workflow.split(trigger).length - 1, 2, 'PR and main push watch the binding');
});


test('flow browser watches the Configurator shell and its loaded scripts and styles', () => {
  const workflowPath = '.github/workflows/flow-layout-browser.yml';
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  const html = readFileSync(path.join(root, 'app/config/index.html'), 'utf8');
  assert(html.includes('<base href="/"'), 'resource paths are resolved at the application root');
  const resources = new Set(['app/config/index.html']);
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const url = new URL(match[1].replaceAll('&amp;', '&'), 'https://local.invalid/');
    if (url.origin !== 'https://local.invalid' || !/\.(js|css)$/.test(url.pathname)) continue;
    const resource = 'app' + url.pathname;
    const source = generatedSources[resource] || resource.replace(/\.bundle\.js$/, '.js');
    assert(existsSync(path.join(root, source)), 'loaded resource source must exist: ' + source);
    resources.add(source);
  }
  for (const eventName of ['pull_request', 'push']) {
    const event = workflow.events.find(candidate => candidate.name === eventName);
    assert(event, workflowPath + ' must retain ' + eventName);
    for (const source of resources) {
      assert(event.paths.includes(source), workflowPath + ' ' + eventName + ' must watch ' + source);
    }
  }
});


test('Admin and flow browsers watch the Admin resources used by their save contract', () => {
  const html = readFileSync(path.join(root, 'app/admin.html'), 'utf8');
  const resources = new Set(['app/admin.html']);
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const url = new URL(match[1].replaceAll('&amp;', '&'), 'https://local.invalid/');
    if (url.origin !== 'https://local.invalid' || !/\.(js|css)$/.test(url.pathname)) continue;
    const resource = 'app' + url.pathname;
    const source = generatedSources[resource] || resource.replace(/\.bundle\.js$/, '.js');
    assert(existsSync(path.join(root, source)), 'loaded resource source must exist: ' + source);
    resources.add(source);
  }
  const admin = readFileSync(path.join(root, 'app/admin/admin.js'), 'utf8');
  for (const match of admin.matchAll(/from ["'](\.[^"']+)["']/g)) {
    resources.add(path.posix.normalize(path.posix.join('app/admin', match[1])));
  }
  for (const workflowPath of ['.github/workflows/admin-hierarchy-browser.yml', '.github/workflows/flow-layout-browser.yml']) {
    const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
    for (const eventName of ['pull_request', 'push']) {
      const event = workflow.events.find(candidate => candidate.name === eventName);
      assert(event, workflowPath + ' must retain ' + eventName);
      for (const source of resources) {
        assert(event.paths.includes(source) || (source.startsWith('app/admin/') && event.paths.includes('app/admin/**')),
          workflowPath + ' ' + eventName + ' must watch ' + source);
      }
    }
  }
});


test('local Buyer browser gates watch the fixture imported by their server', () => {
  const fixture = 'tests/ci/local-buyer-config-fixture.mjs';
  const server = 'tests/ci/local-buyer-config-server.mjs';
  const source = readFileSync(path.join(root, fixture), 'utf8');
  const dependencies = [fixture, server, ...[...source.matchAll(/from ["'](\.[^"']+)["']/g)]
    .map(match => path.posix.normalize(path.posix.join(path.posix.dirname(fixture), match[1])))];
  for (const name of ['flow-layout-browser', 'keyboard-browser', 'mobile-browser', 'stone-browser', 'summary-pricing-browser', 'development-ux04-geometry']) {
    const workflowPath = '.github/workflows/' + name + '.yml';
    const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
    const events = name.startsWith('development-') ? ['push'] : ['pull_request', 'push'];
    for (const eventName of events) {
      const event = workflow.events.find(candidate => candidate.name === eventName);
      assert(event, workflowPath + ' must retain ' + eventName);
      // The historical UX-04 gate scopes product sources separately.
      const required = name.startsWith('development-') ? [fixture, server] : dependencies;
      for (const dependency of required) {
        assert(event.paths.includes(dependency) || event.paths.some(pattern => pattern.endsWith('/**') && dependency.startsWith(pattern.slice(0, -3) + '/')),
          workflowPath + ' ' + eventName + ' must watch ' + dependency);
      }
    }
  }
});


test('keyboard browser watches the Configurator shell and loaded resources', () => {
  const workflowPath = '.github/workflows/keyboard-browser.yml';
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  const html = readFileSync(path.join(root, 'app/config/index.html'), 'utf8');
  assert(html.includes('<base href="/"'), 'resource paths are resolved at the application root');
  const resources = new Set(['app/config/index.html']);
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const url = new URL(match[1].replaceAll('&amp;', '&'), 'https://local.invalid/');
    if (url.origin !== 'https://local.invalid' || !/\.(js|css)$/.test(url.pathname)) continue;
    const resource = 'app' + url.pathname;
    const source = generatedSources[resource] || resource.replace(/\.bundle\.js$/, '.js');
    assert(existsSync(path.join(root, source)), 'loaded resource source must exist: ' + source);
    resources.add(source);
  }
  for (const eventName of ['pull_request', 'push']) {
    const event = workflow.events.find(candidate => candidate.name === eventName);
    assert(event, workflowPath + ' must retain ' + eventName);
    for (const source of resources)
      assert(event.paths.includes(source), workflowPath + ' ' + eventName + ' must watch ' + source);
  }
});


test('reviewed copy and execution evidence select bounded contracts without global fallback', () => {
  const selection = selectBundles([
    'architecture/arc13/ui-text-candidates.json',
    'docs/architecture/arc13/loc008-residual-consumers-reviewed-overlay-2026-12-22.json',
    'tools/arc13/scan-js-sinks.mjs',
    'tests/arc13-residual-consumers.test.cjs',
    'docs/architecture/inventories/md-002-arc-obligation-matrix-2026-12-03.json',
    'docs/architecture/plan-v0.9-execution-register.json'
  ], map);
  assert.equal(selection.fallback.enabled, false);
  assert.deepEqual(selection.unknownPaths, []);
  assert(ids(selection).includes('interface-copy-inventory'));
  assert(ids(selection).includes('execution-register'));
  assert(selection.advisoryOnly);
});

test('register-only changes do not select unrelated pricing and unknown paths still fall back', () => {
  const register = 'docs/architecture/plan-v0.9-execution-register.json';
  const selection = selectBundles([register], map);
  assert.deepEqual(ids(selection), ['execution-register']);
  assert.equal(selection.fallback.enabled, false);
  const unknown = selectBundles([register, 'app/unclassified-new-consumer.js'], map);
  assert.equal(unknown.fallback.enabled, true);
  assert.deepEqual(ids(unknown), allBundleIds);
  assert.deepEqual(unknown.unknownPaths, ['app/unclassified-new-consumer.js']);
});


test('MD-002 matrix changes reach their exact-source validation on PRs and development pushes', () => {
  const workflowPath = '.github/workflows/development-test-impact-plan.yml';
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  const matrix = 'docs/architecture/inventories/md-002-arc-obligation-matrix-2026-12-03.json';
  for (const eventName of ['pull_request', 'push']) {
    const event = workflow.events.find(entry => entry.name === eventName);
    assert(event?.paths.includes(matrix), eventName + ' must validate matrix-only changes');
  }
  assert(workflow.commands.some(route =>
    route.command.includes('node --test tests/md002-arc-obligation-matrix.test.mjs') && route.jobId === 'inventory'));
});

test('shared V5 preflight and configuration tests select their reachable contract bundles', () => {
  for (const file of ['tests/ci/v5-preflight-trigger-contract.test.cjs', 'tests/core-configuration-boundaries.test.cjs']) {
    const selection = selectBundles([file], map);
    assert.deepEqual(ids(selection), ['viewer-pricing', 'buyer-configuration-boundary']);
    assert.equal(selection.fallback.enabled, false);
    assert.deepEqual(selection.unknownPaths, []);
  }
});

test('Admin publication feedback selects its existing hierarchy gate', () => {
  const selection = selectBundles(['tests/admin-publication-feedback.test.cjs'], map);
  assert.deepEqual(ids(selection), ['admin-hierarchy-editing']);
  assert.equal(selection.fallback.enabled, false);
});

test('V5 persistence and retired migration sources select their offline safety gates', () => {
  const normal = selectBundles(['app/core/v5-normal-save.js'], map);
  assert.deepEqual(ids(normal), ['v5-normal-save-concurrency', 'buyer-configuration-boundary']);
  assert.equal(normal.fallback.enabled, false);
  for (const file of [
    'app/core/v5-publication-inspection.js',
    'app/core/v5-publication-migration.js',
    'app/core/legacy-stage-repair.js',
    'app/tools/test-v5-publication-inspection.js',
    'app/tools/test-v5-publication-migration.js',
    'app/tools/test-legacy-stage-repair.js'
  ]) {
    const selection = selectBundles([file], map);
    assert.deepEqual(ids(selection), ['buyer-configuration-boundary'], file);
    assert.equal(selection.fallback.enabled, false);
  }
});
test('core runtime changes select the workflows that actually watch each source', () => {
  const sources = ['browser-compat', 'fingerprint', 'scene-state-signature', 'finishes', 'item-capabilities',
    'published-configuration', 'runtime-contracts', 'state', 'stone',
    'technical-drawings', 'validation', 'visibility'];
  const workflows = {
    'configurator-flow-layout': '.github/workflows/flow-layout-browser.yml',
    'configurator-keyboard': '.github/workflows/keyboard-browser.yml',
    'admin-hierarchy-editing': '.github/workflows/admin-hierarchy-browser.yml',
    'public-navigation': '.github/workflows/development-public-navigation-semantic.yml',
    'buyer-configuration-boundary': '.github/workflows/development-cp-public-dto-parity.yml',
    'viewer-pricing': '.github/workflows/viewer-base-price-contract-gate.yml'
  };
  for (const source of sources) {
    const file = `app/core/${source}.js`;
    const selection = selectBundles([file], map);
    assert.equal(selection.fallback.enabled, false, file);
    assert.deepEqual(selection.unknownPaths, [], file);
    assert(ids(selection).includes('configurator-flow-layout'), file);
    assert(ids(selection).includes('configurator-keyboard'), file);
    for (const [bundle, workflow] of Object.entries(workflows)) {
      if (!ids(selection).includes(bundle)) continue;
      const trigger = readFileSync(path.join(root, workflow), 'utf8');
      assert(trigger.includes(`'${file}'`), `${workflow} must watch ${file}`);
      const selected = selection.selectedBundles.find((entry) => entry.id === bundle);
      assert(selected.execution.some((entry) => entry.workflow === workflow), bundle);
    }
  }
});
test('the shared scene regression test selects its actual consumer contracts', () => {
  const file = 'app/viewer/scene-adapters.test.mjs';
  const selection = selectBundles([file], map);
  assert.equal(selection.fallback.enabled, false);
  assert(ids(selection).includes('shared-scene'));
  assert(ids(selection).includes('viewer-pricing'));
  const workflow = readFileSync(path.join(root, '.github/workflows/viewer-base-price-contract-gate.yml'), 'utf8');
  assert(workflow.includes("'app/viewer/**'"));
  assert(workflow.includes('app/viewer/scene-adapters.test.mjs'));
});

test('keyboard lifecycle regressions select the Configurator keyboard contract', () => {
  const selection = selectBundles(['tests/ci/keyboard-shortcut-lifecycle.test.cjs'], map);
  assert.deepEqual(ids(selection), ['configurator-keyboard']);
  assert.equal(selection.fallback.enabled, false);
  assert(selection.selectedBundles[0].execution[0].commands.includes('node --test tests/ci/keyboard-shortcut-lifecycle.test.cjs'));
});

test('shared core assertions trigger the development parity gate', () => {
  const workflowPath = '.github/workflows/development-cp-public-dto-parity.yml';
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  const push = workflow.events.find((event) => event.name === 'push');
  assert(push.branches.includes('development'));
  assert(push.paths.includes('app/tools/test-core.js'));
  assert(readFileSync(path.join(root, workflowPath), 'utf8').includes('node app/tools/test-core.js'));
  const selection = selectBundles(['app/tools/test-core.js'], map);
  assert(ids(selection).includes('buyer-configuration-boundary'));
  assert.equal(selection.fallback.enabled, false);
});

test('shared hierarchy defaults select every dependent contract without global fallback', () => {
  const selection = selectBundles(['app/data/hierarchy-defaults.js'], map);
  assert.deepEqual(ids(selection).sort(), ["admin-hierarchy-editing","admin-initial-state-buyer-consumer","configurator-flow-layout","configurator-keyboard","shared-scene","viewer-pricing"]);
  assert.equal(selection.fallback.enabled, false);
  assert.deepEqual(selection.unknownPaths, []);
  const contracts = [
    ['admin-hierarchy-editing', '.github/workflows/admin-hierarchy-browser.yml', 'node tests/admin-hierarchy-browser.cjs /tmp/admin-hierarchy-review'],
    ['admin-initial-state-buyer-consumer', '.github/workflows/flow-layout-browser.yml', 'node tests/admin-v5-save-browser.cjs'],
    ['configurator-flow-layout', '.github/workflows/flow-layout-browser.yml', 'node tests/flow-layout-browser.cjs /tmp/flow-layout-review'],
    ['configurator-keyboard', '.github/workflows/keyboard-browser.yml', 'node tests/keyboard-browser.cjs /tmp/keyboard-browser-review'],
    ['viewer-pricing', '.github/workflows/viewer-base-price-contract-gate.yml', 'node tests/viewer-base-price-browser-gate.mjs'],
    ['shared-scene', '.github/workflows/viewer-base-price-contract-gate.yml', 'node tests/viewer-base-price-browser-gate.mjs']
  ];
  for (const [bundleId, workflowPath, command] of contracts) {
    const bundle = selection.selectedBundles.find((entry) => entry.id === bundleId);
    assert(bundle.execution.some((entry) => entry.workflow === workflowPath && entry.commands.includes(command)),
      bundleId + ' retains its existing execution contract');
    const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
    for (const eventName of ['pull_request', 'push']) {
      const event = workflow.events.find((entry) => entry.name === eventName);
      assert(event?.paths.includes('app/data/hierarchy-defaults.js'), workflowPath + ' must watch hierarchy defaults on ' + eventName);
    }
  }
});


test('scene fallback regression selects the existing summary browser gate', () => {
  const selection = selectBundles(['tests/configurator-scene-fallback.test.cjs'], map);
  assert.deepEqual(ids(selection), ['buyer-summary-pricing']);
  assert.equal(selection.fallback.enabled, false);
  const execution = selection.selectedBundles[0].execution.find(entry => entry.workflow === '.github/workflows/summary-pricing-browser.yml');
  assert(execution?.commands.includes('node --test tests/configurator-scene-fallback.test.cjs'));
  const workflowPath = execution.workflow;
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  for (const eventName of ['pull_request', 'push']) {
    const event = workflow.events.find(entry => entry.name === eventName);
    assert(event?.paths.includes('tests/configurator-scene-fallback.test.cjs'));
  }
});


test('TST-018 keeps current asset validation separate from immutable historical replay', () => {
  const workflowPath = '.github/workflows/candidate-assets.yml';
  const source = readFileSync(path.join(root, workflowPath), 'utf8');
  const workflow = definition(source, workflowPath, 'current-workflow-blob');
  const current = workflow.commands.filter(entry => entry.jobId === 'current-asset-gates');
  const replay = workflow.commands.filter(entry => entry.jobId === 'historical-stone-replay');
  assert(current.some(entry => entry.command.includes('tests/test_candidate_authoring_provenance.py')));
  assert(current.some(entry => entry.command.includes('python -m unittest tests.test_mask_semantics')
    && entry.command.includes('python tests/validate-exposed-side-pixels.py')));
  assert(replay.some(entry => entry.command.includes('python -m unittest tests.test_mask_semantics tests.test_stone_backing tests.test_stone_cleanplate tests.test_stone_surface_masks')));
  assert(source.includes('ref: d324eb0bdcf56be343712946189d3007e896f901'), 'historical source is immutable');
  assert(source.includes('ref: ${{ github.event.pull_request.head.sha || github.sha }}'), 'replay uses the candidate head');
  assert(replay.some(entry => entry.command.includes('historicalSourceSha') && entry.command.includes('overlays')));
  assert(!current.some(entry => entry.command.includes('historicalSourceSha')), 'historical receipts do not certify current assets');
  for (const eventName of ['pull_request', 'push']) {
    const event = workflow.events.find(entry => entry.name === eventName);
    for (const file of ['tools/build_stone_backing.py', 'tests/test_stone_backing.py',
      'tests/test_stone_cleanplate.py', 'tests/test_stone_surface_masks.py']) {
      assert(event?.paths.includes(file), eventName + ' must reach replay for ' + file);
    }
  }
});


test('TST-002 access assertions resolve to the authorized boundary and reachable CI job', () => {
  const crosswalk = JSON.parse(readFileSync(path.join(root, 'tools/ci/tst-002-access-boundary-crosswalk.json'), 'utf8'));
  assert.equal(crosswalk.schema, 'M2DAssertionContractCrosswalk/1');
  assert.equal(crosswalk.workItem, 'TST-002');
  assert.equal(crosswalk.status, 'partial');
  assert(crosswalk.scopeLimit.includes('does not claim full TST-002 coverage'));
  const execution = crosswalk.execution;
  const bundle = map.bundles.find(candidate => candidate.id === crosswalk.slice);
  assert(bundle?.execution.some(entry => entry.workflow === execution.workflow && entry.commands.includes(execution.command)));
  const workflow = definition(readFileSync(path.join(root, execution.workflow), 'utf8'), execution.workflow, 'current-workflow-blob');
  for (const eventName of execution.events) {
    const event = workflow.events.find(candidate => candidate.name === eventName);
    assert(event, eventName);
    assert.deepEqual(event.branches, execution.branches);
    assert(event.paths.includes(execution.pathFilter), eventName + ' must reach the source test');
  }
  const route = workflow.commands.find(candidate => candidate.jobId === execution.job && candidate.command.includes(execution.command));
  assert(route, 'the exact source test must execute in the named job');
  assert.equal(route.jobIf, null);
  assert.equal(route.if, null);
  const ids = new Set();
  for (const assertion of crosswalk.assertions) {
    assert(!ids.has(assertion.assertionId), assertion.assertionId);
    ids.add(assertion.assertionId);
    assert(assertion.contract.length && assertion.risk && assertion.consumer && assertion.fixture);
    assert.equal(assertion.evidence.level, 'E2');
    const source = readFileSync(path.join(root, assertion.source.file), 'utf8');
    const start = source.indexOf('test("' + assertion.source.test + '"');
    assert(start >= 0, assertion.source.test);
    const end = source.indexOf('\ntest(', start + 1);
    const body = source.slice(start, end < 0 ? undefined : end);
    for (const anchor of assertion.source.anchors) assert(body.includes(anchor), assertion.assertionId + ': ' + anchor);
  }
  assert.equal(ids.size, 6);
});


test('TST-002 V5 save assertions resolve to the reachable conditional-write gate', () => {
  const crosswalk = JSON.parse(readFileSync(path.join(root, 'tools/ci/tst-002-v5-save-crosswalk.json'), 'utf8'));
  assert.equal(crosswalk.schema, 'M2DAssertionContractCrosswalk/1');
  assert.equal(crosswalk.workItem, 'TST-002');
  assert(crosswalk.scopeLimit.includes('does not claim full TST-002 coverage'));
  const execution = crosswalk.execution;
  const bundle = map.bundles.find(candidate => candidate.id === crosswalk.slice);
  assert(bundle?.execution.some(entry => entry.workflow === execution.workflow && entry.commands.includes(execution.command)));
  const workflow = definition(readFileSync(path.join(root, execution.workflow), 'utf8'), execution.workflow, 'current-workflow-blob');
  for (const eventName of execution.events) {
    const event = workflow.events.find(candidate => candidate.name === eventName);
    assert(event, eventName);
    assert.deepEqual(event.branches, execution.branches);
    assert(event.paths.includes(execution.pathFilter), eventName);
  }
  const route = workflow.commands.find(candidate => candidate.jobId === execution.job && candidate.command.includes(execution.command));
  assert(route);
  assert.equal(route.jobIf, null);
  assert.equal(route.if, null);
  const authRoute = workflow.commands.find(candidate => candidate.jobId === execution.job &&
    candidate.command.includes('node app/tools/test-v5-endpoint-safety.js'));
  assert(authRoute && !authRoute.jobIf && !authRoute.if, 'V5 authorization assertions execute');
  for (const eventName of execution.events) {
    const event = workflow.events.find(candidate => candidate.name === eventName);
    assert(event.paths.includes('app/tools/test-v5-endpoint-safety.js'), eventName + ': authorization test trigger');
  }
  assert.equal(crosswalk.assertions.find(row => row.assertionId === 'SAVE.AUTH').source.file,
    'app/tools/test-v5-endpoint-safety.js');
  const ids = new Set();
  for (const assertion of crosswalk.assertions) {
    assert(!ids.has(assertion.assertionId));
    ids.add(assertion.assertionId);
    assert(assertion.contract.length && assertion.risk && assertion.fixture && assertion.consumer);
    assert.equal(assertion.evidence.level, 'E2');
    const source = readFileSync(path.join(root, assertion.source.file), 'utf8');
    const start = source.indexOf(assertion.source.scope);
    assert(start >= 0, assertion.source.scope);
    const end = source.indexOf(assertion.source.end, start + assertion.source.scope.length);
    assert(end > start, assertion.source.end);
    const body = source.slice(start, end);
    for (const anchor of assertion.source.anchors) assert(body.includes(anchor), assertion.assertionId + ': ' + anchor);
  }
  assert.equal(ids.size, 6);
});


test('TST-002 crosswalk-only changes reach selector validation on development pushes', () => {
  const workflowPath = '.github/workflows/development-test-impact-plan.yml';
  const source = readFileSync(path.join(root, workflowPath), 'utf8');
  const workflow = definition(source, workflowPath, 'current-workflow-blob');
  const push = workflow.events.find(event => event.name === 'push');
  assert(push?.branches.includes('development'));
  for (const file of [
    'tools/ci/tst-002-access-boundary-crosswalk.json',
    'tools/ci/tst-002-v5-save-crosswalk.json',
    'tools/ci/tst-002-shared-scene-crosswalk.json',
    'tests/ci/test-impact-selector.test.mjs'
  ]) assert(push.paths.includes(file), file);
  assert(source.includes("if: github.event_name == 'push'\n        run: node --test tests/ci/test-impact-selector.test.mjs"));
});

test('TST-002 shared scene assertions reach the actual Viewer contract workflow', () => {
  const crosswalk = JSON.parse(readFileSync(path.join(root, 'tools/ci/tst-002-shared-scene-crosswalk.json'), 'utf8'));
  assert.equal(crosswalk.workItem, 'TST-002');
  assert.equal(crosswalk.status, 'partial');
  const execution = crosswalk.execution;
  const bundle = map.bundles.find(candidate => candidate.id === crosswalk.slice);
  assert(bundle?.execution.some(entry => entry.workflow === execution.workflow && entry.commands.includes(execution.command)));
  const workflow = definition(readFileSync(path.join(root, execution.workflow), 'utf8'), execution.workflow, 'current-workflow-blob');
  for (const name of execution.events) {
    const event = workflow.events.find(candidate => candidate.name === name);
    assert(event, name);
    assert.deepEqual([...event.branches].sort(), [...execution.branches].sort());
    assert(event.paths.includes(execution.pathFilter), name);
    assert(event.paths.includes('app/viewer/**'), name);
  }
  const route = workflow.commands.find(candidate => candidate.command.includes(execution.command));
  assert(route, 'the full scene unit command must run');
  assert.equal(route.jobIf, null);
  assert.equal(route.if, null);
  assert.equal(new Set(crosswalk.assertions.map(row => row.assertionId)).size, 4);
  for (const row of crosswalk.assertions) {
    const source = readFileSync(path.join(root, row.source.file), 'utf8');
    const start = source.indexOf('test("' + row.source.test + '"');
    assert(start >= 0, row.source.test);
    const end = source.indexOf(String.fromCharCode(10) + 'test(', start + 1);
    const body = source.slice(start, end < 0 ? undefined : end);
    for (const anchor of row.source.anchors) assert(body.includes(anchor), row.assertionId + ': ' + anchor);
    assert(row.contract.length && row.risk && row.consumer);
  }
  const browser = crosswalk.browserExecution;
  const browserWorkflow = definition(readFileSync(path.join(root, browser.workflow), 'utf8'), browser.workflow, 'current-workflow-blob');
  for (const name of browser.events) {
    const event = browserWorkflow.events.find(candidate => candidate.name === name);
    assert(event?.paths.includes('app/**'), 'shared scene CSS must trigger ' + name);
    if (event.branches) assert.deepEqual([...event.branches], browser.branches);
  }
  const browserRoute = browserWorkflow.commands.find(candidate => candidate.command.includes(browser.command));
  assert(browserRoute, 'shared scene browser proof must execute');
  assert.equal(browserRoute.jobIf, null);
  const browserSource = readFileSync(path.join(root, browser.source), 'utf8');
  assert.equal(new Set(crosswalk.browserAssertions.map(row => row.assertionId)).size, crosswalk.browserAssertions.length);
  assert(crosswalk.browserAssertions.length > 0);
  for (const row of crosswalk.browserAssertions) {
    assert(row.contract.length && row.consumers.length && row.risk);
    for (const anchor of row.anchors) assert(browserSource.includes(anchor), row.assertionId + ': ' + anchor);
  }
});

test('published configuration retry selects its reachable browser recovery contract', () => {
  const bundle = map.bundles.find(entry => entry.id === 'buyer-configuration-boundary');
  const command = 'node tests/buyer-v5-browser.cjs /tmp/buyer-v5-review';
  const workflowPath = '.github/workflows/flow-layout-browser.yml';
  assert(bundle.execution.some(entry => entry.workflow === workflowPath && entry.commands.includes(command)));
  for (const source of ['app/app.js', 'app/config/index.html', 'app/core/ui-copy.js', 'tests/buyer-v5-browser.cjs']) {
    assert(ids(selectBundles([source], map)).includes(bundle.id), source);
  }
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  for (const eventName of ['pull_request', 'push']) {
    const event = workflow.events.find(entry => entry.name === eventName);
    assert(event?.paths.includes('app/app.js'), eventName);
    assert(event.paths.includes('tests/buyer-v5-browser.cjs'), eventName);
  }
  const route = workflow.commands.find(entry => entry.command.includes(command));
  assert(route && !route.if && !route.jobIf);
  const browser = readFileSync(path.join(root, 'tests/buyer-v5-browser.cjs'), 'utf8');
  for (const assertion of ['failed retry retains focus', 'configurationRetry', 'invalidPricePage.locator', 'a pending retry cannot be submitted twice', 'Verificando a configuração publicada…']) {
    assert(browser.includes(assertion), assertion);
  }
});

test('Home video styles select the existing playback browser contract', () => {
  const selection = selectBundles(['app/landing/landing.css'], map);
  const video = selection.selectedBundles.find(bundle => bundle.id === 'public-video-player');
  assert(video?.execution.some(entry => entry.workflow === '.github/workflows/mobile-browser.yml'
    && entry.commands.includes('node tests/home-hero-phone-geometry-browser.cjs /tmp/mobile-browser-review')));
});

test("Admin visual retention policy changes select their executable gate", () => {
  const selected = selectBundles(["tests/test_visual_evidence_retention.py", "tools/visual_evidence_receipt.py"], map);
  const admin = selected.selectedBundles.find(bundle => bundle.id === "admin-hierarchy-editing");
  const workflowPath = ".github/workflows/admin-hierarchy-browser.yml";
  const command = "python3 -B -m unittest discover -s tests -p test_visual_evidence_retention.py";
  assert(admin?.execution.some(entry => entry.workflow === workflowPath && entry.commands.includes(command)));
  const workflow = definition(readFileSync(path.join(root, workflowPath), "utf8"), workflowPath, "current-workflow-blob");
  for (const eventName of ["pull_request", "push"]) {
    const event = workflow.events.find(entry => entry.name === eventName);
    assert(event?.paths.includes("tests/test_visual_evidence_retention.py"), eventName);
    assert(event.paths.includes("tools/visual_evidence_receipt.py"), eventName);
  }
  const route = workflow.commands.find(entry => entry.command.includes(command));
  assert(route && !route.if && !route.jobIf);
});

test('Viewer browser fixture dependencies select both navigation gates and pricing', () => {
  for (const source of ['app/core/public-module-projection.js', 'app/data/catalog-data.js', 'app/data/scene-data.js']) {
    const selection = selectBundles([source], map);
    for (const id of ['public-navigation', 'viewer-pricing', 'viewer-secondary-navigation']) {
      assert(ids(selection).includes(id), source + ' must select ' + id);
    }
    const viewer = selection.selectedBundles.find(bundle => bundle.id === 'viewer-secondary-navigation');
    assert(viewer.execution.some(entry => entry.workflow === '.github/workflows/nav005-public-header-browser.yml' &&
      entry.commands.includes('node tests/viewer-secondary-header-browser-gate.mjs')));
    assert(viewer.execution.some(entry => entry.workflow === '.github/workflows/development-viewer-nav005-semantic.yml'));
  }
});


test('Every declared impact command remains executable in its current workflow', () => {
  const conditional = new Map([
    ['.github/workflows/development-public-navigation-semantic.yml|node tests/ci/resolve-exact-netlify-preview.mjs',
      "github.event_name == 'pull_request' && github.event.pull_request.draft == false"],
    ['.github/workflows/development-test-impact-plan.yml|node --test tests/ci/test-impact-selector.test.mjs tests/ci/workflow-inventory.test.mjs tests/md002-arc-obligation-matrix.test.mjs tests/ci/integration-contract.test.mjs tests/css01-uncertainty-classification.test.mjs',
      "github.event_name == 'pull_request'"],
    ['.github/workflows/development-m2d-ops-live-snapshot.yml|python -m unittest discover -s tools/m2d_ops/tests -v',
      "${{ github.event_name == 'pull_request' }}"]
  ]);
  const watched = (event, file) => {
    if (event.pathIgnores?.includes(file)) return false;
    if (!event.paths) return true;
    let included = false;
    for (const pattern of event.paths) {
      const negative = pattern.startsWith('!');
      const value = negative ? pattern.slice(1) : pattern;
      const matches = value === file || (value.endsWith('*') && file.startsWith(value.replace(/\*+$/, '')));
      if (matches) included = !negative;
    }
    return included;
  };
  for (const bundle of map.bundles) for (const execution of bundle.execution) {
    const file = execution.workflow;
    const workflow = definition(readFileSync(path.join(root, file), 'utf8'), file, 'current-workflow-blob');
    const events = workflow.events.filter(event => ['push', 'pull_request'].includes(event.name));
    assert(events.length, file + ' must have an automatic event');
    for (const event of events) assert(watched(event, file), file + ' must watch itself on ' + event.name);
    for (const command of execution.commands) {
      const route = workflow.commands.find(item => item.command.includes(command));
      assert(route, bundle.id + ': ' + file + ': ' + command);
      const source = command.match(/(?:^|\s)((?:tests|app|tools|scripts|netlify)\/[\w./-]+\.(?:mjs|cjs|js|py))/)?.[1];
      if (source && existsSync(path.join(root, source)))
        assert(events.some(event => watched(event, source)), file + ' must watch ' + source);
      const condition = route.if || route.jobIf;
      if (condition) assert.equal(condition, conditional.get(file + '|' + command), file + ': ' + command);
    }
  }
});

test('Buyer lifecycle changes trigger the composed authorization gate on both destinations', () => {
  const workflowPath = '.github/workflows/buyer-configuration-boundary.yml';
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  const sources = [
    'netlify/functions/access-grants.mjs',
    'netlify/functions/access-redeem.mjs',
    'netlify/functions/access-session-status.mjs',
    'tests/access-buyer-grant-lifecycle.test.mjs',
    'tests/ci/cp-public-session-contract.test.mjs',
    'docs/reconciliation/cp-public/legacy/email/netlify/lib/buyer-session-core.cjs'
  ];
  for (const source of sources) {
    assert(ids(selectBundles([source], map)).includes('buyer-configuration-boundary'), source);
    assert(existsSync(path.join(root, source)), source);
    for (const name of ['pull_request', 'push']) {
      const event = workflow.events.find(entry => entry.name === name);
      assert(event?.paths.includes(source), name + ': ' + source);
      assert.deepEqual([...event.branches].sort(), ['development', 'main']);
    }
  }
  const route = workflow.commands.find(entry => entry.command.includes('node --test tests/access-buyer-grant-lifecycle.test.mjs'));
  assert(route && !route.if && !route.jobIf);
  assert(route.command.includes('tests/ci/cp-public-session-contract.test.mjs'));
  const crosswalk = JSON.parse(readFileSync(path.join(root, 'tools/ci/tst-002-access-boundary-crosswalk.json'), 'utf8'));
  const proof = crosswalk.adminStaffProof;
  assert(proof && proof.contract.includes('MD-006') && proof.risk && proof.fixture);
  assert.equal(proof.evidence.level, 'E2');
  assert.equal(proof.execution.workflow, workflowPath);
  assert.equal(proof.execution.job, 'configuration-boundaries');
  assert.equal(proof.source.file, 'tests/access-buyer-grant-lifecycle.test.mjs');
  const source = readFileSync(path.join(root, proof.source.file), 'utf8');
  const start = source.indexOf('test("' + proof.source.test + '"');
  assert(start >= 0, proof.source.test);
  const end = source.indexOf('\ntest(', start + 1);
  const body = source.slice(start, end < 0 ? undefined : end);
  for (const item of proof.source.anchors) assert(body.includes(item), item);
  const execution = workflow.commands.find(entry => entry.jobId === proof.execution.job && entry.command.includes(proof.execution.command));
  assert(execution && !execution.if && !execution.jobIf);
  for (const name of proof.execution.events) {
    const event = workflow.events.find(entry => entry.name === name);
    assert(event && event.paths.includes(proof.source.file), name);
    assert.deepEqual([...event.branches].sort(), [...proof.execution.branches].sort());
  }
});

test('TST-002/TST-004 Buyer carousel styles reach the browser contract', () => {
  const selection = selectBundles(['app/styles.css'], map);
  const bundle = selection.selectedBundles.find(entry => entry.id === 'buyer-configuration-boundary');
  assert(bundle, 'shared styles must select Buyer browser coverage');
  const workflowPath = '.github/workflows/flow-layout-browser.yml';
  const command = 'node tests/buyer-v5-browser.cjs /tmp/buyer-v5-review';
  assert(bundle.execution.some(entry => entry.workflow === workflowPath && entry.commands.includes(command)));
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  for (const name of ['pull_request', 'push']) {
    const event = workflow.events.find(entry => entry.name === name);
    assert(event?.paths.includes('app/styles.css'), name);
    assert(event.paths.includes('tests/buyer-v5-browser.cjs'), name);
  }
  assert.deepEqual(workflow.events.find(entry => entry.name === 'push').branches, ['main']);
  const route = workflow.commands.find(entry => entry.command.includes(command));
  assert(route && !route.if && !route.jobIf);
  const browser = readFileSync(path.join(root, 'tests/buyer-v5-browser.cjs'), 'utf8');
  for (const anchor of ['carousel target at ', 'carousel targets do not overlap at ',
    'reduced motion removes the indicator transition', 'forcedColors: "active"']) {
    assert(browser.includes(anchor), anchor);
  }
});


test('TST-004 shared runtime data retains every explicitly triggered existing gate', () => {
  const cases = {
    'app/data/configurator-settings.js': [
      'admin-hierarchy-browser', 'development-access-dto-boundary', 'flow-layout-browser',
      'keyboard-browser', 'public-routing-before-clerk', 'viewer-base-price-contract-gate'
    ],
    'app/data/mask-data.js': [
      'development-public-navigation-semantic', 'flow-layout-browser', 'keyboard-browser',
      'nav005-public-header-browser', 'viewer-base-price-contract-gate'
    ],
    'app/data/stone-data.js': ['flow-layout-browser', 'keyboard-browser']
  };
  for (const [source, workflows] of Object.entries(cases)) {
    const selection = selectBundles([source], map);
    assert.equal(selection.fallback.enabled, false, source);
    const selected = new Set(selection.selectedBundles.flatMap(bundle => bundle.execution.map(entry => entry.workflow)));
    for (const name of workflows) {
      const workflowPath = '.github/workflows/' + name + '.yml';
      assert(selected.has(workflowPath), source + ' must retain ' + name);
      const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
      assert(workflow.events.some(event => ['pull_request', 'push'].includes(event.name) &&
        event.paths?.includes(source)), name + ' must explicitly watch ' + source);
    }
  }
});

test('TST-004 asset inputs select the current and historical gates with their receipt checks', () => {
  const workflowPath = '.github/workflows/candidate-assets.yml';
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  const inputs = [
    'app/data/technical-data.json', 'app/data/mask-data.js', 'app/data/stone-data.js',
    'app/data/scene-data.js', 'app/core/state.js', 'app/core/visibility.js',
    'app/core/validation.js', 'app/core/fingerprint.js', 'app/HOT_SWAP_VALIDATION.json',
    'app/reports/hot-swap-integration.json', 'tools/visual_evidence_receipt.py',
    'tools/test_visual_evidence_receipt.py'
  ];
  for (const input of inputs) {
    assert(existsSync(path.join(root, input)), input);
    const selection = selectBundles([input], map);
    assert.equal(selection.fallback.enabled, false, input);
    const bundle = selection.selectedBundles.find(entry => entry.id === 'candidate-assets');
    assert(bundle, input + ' must select candidate assets');
    assert(bundle.execution.some(entry => entry.workflow === workflowPath &&
      entry.commands.includes('python -m unittest tests.test_mask_semantics')), input);
    for (const name of ['pull_request', 'push']) {
      const event = workflow.events.find(entry => entry.name === name);
      assert(event, name);
      assert(event.paths.includes(input) || (input.startsWith('app/') && event.paths.includes('app/**')),
        name + ': ' + input);
      assert(!event.paths.includes('!' + input), name + ': excluded ' + input);
    }
  }
  const receipt = workflow.commands.find(entry =>
    entry.command.includes('python3 -m unittest discover -s tools -p test_visual_evidence_receipt.py'));
  assert(receipt && !receipt.if && !receipt.jobIf, 'receipt privacy tests must execute');
});

test('TST-002 access database proof reaches the disposable PostgreSQL gate', () => {
  const crosswalk = JSON.parse(readFileSync(path.join(root, 'tools/ci/tst-002-access-boundary-crosswalk.json'), 'utf8'));
  const proof = crosswalk.databaseProof;
  assert(proof && proof.assertionId === 'GRANTS.POSTGRES.ROLLBACK');
  assert(proof.contract.includes('MD-006') && proof.risk && proof.fixture);
  const sql = readFileSync(path.join(root, proof.source.file), 'utf8');
  for (const anchor of proof.source.anchors) assert(sql.includes(anchor), anchor);
  const runner = readFileSync(path.join(root, proof.runner), 'utf8');
  assert(runner.includes('./sql/md006-access-lifecycle-rollback.sql'));
  assert(runner.includes('await validation.query(boundary)'));
  assert(runner.includes('await validation.query("ROLLBACK")'));
  const staff = proof.staffLifecycle;
  assert(staff && staff.source.file === proof.runner && staff.risk && staff.fixture);
  for (const anchor of staff.source.anchors) assert(runner.includes(anchor), anchor);
  const race = proof.httpRace;
  assert(race && race.source.file === proof.runner && race.risk && race.fixture);
  for (const anchor of race.source.anchors) assert(runner.includes(anchor), anchor);
  const buyer = proof.buyerSessionProjection;
  assert(buyer && buyer.source.file === proof.runner && buyer.risk && buyer.fixture);
  for (const anchor of buyer.source.anchors) assert(runner.includes(anchor), anchor);
  const bundle = map.bundles.find(candidate => candidate.id === crosswalk.slice);
  assert(bundle?.execution.some(entry => entry.workflow === crosswalk.execution.workflow && entry.commands.includes(proof.command)));
  const workflow = definition(readFileSync(path.join(root, crosswalk.execution.workflow), 'utf8'), crosswalk.execution.workflow, 'current-workflow-blob');
  for (const eventName of proof.events) {
    const event = workflow.events.find(candidate => candidate.name === eventName);
    assert(event?.paths.includes(proof.pathFilter), eventName + ' must reach the SQL proof');
    assert(event.paths.includes(proof.runner), eventName + ' must reach the runner');
    assert(event.paths.includes('tests/ci/local-buyer-config-fixture.mjs'), eventName + ' must reach the Buyer fixture');
  }
  const route = workflow.commands.find(candidate => candidate.jobId === proof.job && candidate.command.includes(proof.command));
  assert(route, 'the PostgreSQL lifecycle command must run in the named job');
  assert.equal(route.jobIf, null);
  assert.equal(route.if, null);
});


test('TST-002 critical bundle assertions resolve to existing sources and executable workflows', () => {
  const coverage = map.assertionCoverage;
  assert(coverage.scope && coverage.rows.length > 0);
  const glob = (file, pattern) => {
    let expression = '^';
    for (let i = 0; i < pattern.length; i++) {
      const c = pattern[i];
      if (c === '*' && pattern[i + 1] === '*') {
        if (pattern[i + 2] === '/') { expression += '(?:.*/)?'; i += 2; }
        else { expression += '.*'; i++; }
      } else if (c === '*') expression += '[^/]*';
      else {
        if ("\\^$+?.()|{}[]".includes(c)) expression += '\\';
        expression += c;
      }
    }
    return new RegExp(expression + '$').test(file);
  };
  const triggers = (event, file) => {
    if (event.pathIgnores?.some(pattern => glob(file, pattern))) return false;
    if (!event.paths) return true;
    let included = false;
    for (const pattern of event.paths) {
      const negative = pattern.startsWith('!');
      if (glob(file, negative ? pattern.slice(1) : pattern)) included = !negative;
    }
    return included;
  };
  const ids = new Set();
  const covered = new Set();
  for (const row of coverage.rows) {
    assert(!ids.has(row.id), row.id);
    ids.add(row.id);
    covered.add(row.bundle);
    const bundle = map.bundles.find(item => item.id === row.bundle);
    assert(bundle, row.id);
    assert.deepEqual(row.contract, bundle.contract, row.id);
    assert.deepEqual(row.consumer, bundle.consumer, row.id);
    for (const field of ['risk', 'state', 'fixture', 'owner', 'anchor']) assert(row[field], row.id + ': ' + field);
    assert(['E1', 'E2', 'E3'].includes(row.evidence) && typeof row.negative === 'boolean', row.id);
    assert(existsSync(path.join(root, row.owner)), row.id + ': owner');
    assert(readFileSync(path.join(root, row.source), 'utf8').includes(row.anchor), row.id + ': assertion');
    assert(bundle.execution.some(e => e.workflow === row.workflow && e.commands.includes(row.command)), row.id + ': bundle');
    const workflow = definition(readFileSync(path.join(root, row.workflow), 'utf8'), row.workflow, 'current-workflow-blob');
    assert(workflow.events.some(e => ['pull_request', 'push'].includes(e.name) &&
      triggers(e, row.source) && triggers(e, row.owner)), row.id + ': source and owner trigger');
    assert(workflow.commands.some(c => c.command.includes(row.command)), row.id + ': executable command');
  }
  for (const [bundleId, file] of Object.entries(coverage.existingCrosswalks)) {
    covered.add(bundleId);
    const crosswalk = JSON.parse(readFileSync(path.join(root, file), 'utf8'));
    assert.equal(crosswalk.workItem, 'TST-002', bundleId);
    assert(crosswalk.status === 'partial', bundleId);
  }
  covered.add('execution-register'); // Operational validation has its own matrix tests.
  assert.deepEqual([...covered].sort(), map.bundles.map(b => b.id).sort());
});

test('TST-004 CSS readback follows its synthetic Buyer fixture and transitive imports', () => {
  const workflowPath = '.github/workflows/development-css00-readback.yml';
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  const seen = new Set();
  function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(path.join(root, file), 'utf8');
    for (const match of source.matchAll(/(?:from\s*|import\s*\(\s*)["'](\.[^"']+\.(?:mjs|js|cjs))["']/g)) {
      const dependency = path.posix.normalize(path.posix.join(path.posix.dirname(file), match[1]));
      assert(existsSync(path.join(root, dependency)), dependency);
      visit(dependency);
    }
  }
  visit('tests/css-03-module-number-browser.cjs');
  assert(seen.has('tests/ci/local-buyer-config-fixture.mjs'));
  for (const name of ['pull_request', 'push']) {
    const event = workflow.events.find(entry => entry.name === name);
    assert(event, name);
    for (const file of seen) assert(event.paths?.includes(file), name + ' misses ' + file);
  }
  const execution = workflow.commands.find(entry => entry.command.includes('node tests/css-03-module-number-browser.cjs'));
  assert(execution && !execution.if && !execution.jobIf, 'CSS geometry readback must execute');
});

test('CSS painted uncertainty inputs select the executable flow gate', () => {
  const workflow = readFileSync(path.join(root, '.github/workflows/flow-layout-browser.yml'), 'utf8');
  for (const file of [
    'tests/css01-uncertainty-classification.test.mjs',
    'docs/architecture/css-01-uncertain-cases-2026-12-02.json',
    'docs/architecture/evidence/css-01-painted-readback-2026-12-30.json.gz',
  ]) {
    const selection = selectBundles([file], map);
    const bundle = selection.selectedBundles.find(entry => entry.id === 'configurator-flow-layout');
    assert(bundle, file);
    assert.equal(workflow.split(`      - '${file}'`).length - 1, 2, file);
    assert(bundle.execution.some(entry => entry.workflow === '.github/workflows/flow-layout-browser.yml'
      && entry.commands.includes('node --test tests/css01-uncertainty-classification.test.mjs')), file);
  }
  assert(workflow.includes('node --test tests/css01-uncertainty-classification.test.mjs'));
});

test('TST-004 current scene signature reaches the V5 and keyboard browser gates', () => {
  const source = 'app/core/scene-state-signature.js';
  const config = readFileSync(path.join(root, 'app/config/index.html'), 'utf8');
  assert(config.includes('core/scene-state-signature.js?'), 'current startup dependency');
  const selection = selectBundles([source], map);
  assert.equal(selection.fallback.enabled, false);
  for (const [bundleId, workflowName, command] of [
    ['configurator-flow-layout', 'flow-layout-browser', 'node tests/buyer-v5-browser.cjs /tmp/buyer-v5-review'],
    ['configurator-keyboard', 'keyboard-browser', 'node tests/keyboard-browser.cjs']
  ]) {
    const workflowPath = `.github/workflows/${workflowName}.yml`;
    const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
    const bundle = selection.selectedBundles.find(entry => entry.id === bundleId);
    assert(bundle?.execution.some(entry => entry.workflow === workflowPath), bundleId);
    for (const name of ['pull_request', 'push']) {
      const event = workflow.events.find(entry => entry.name === name);
      assert(event?.paths?.includes(source), workflowName + ' ' + name);
    }
    assert(workflow.commands.some(entry => entry.command.includes(command) && !entry.if && !entry.jobIf),
      workflowName + ' executable browser check');
  }
});


test('TST-004 Home and Admin focus assertions retain their existing browser routes', () => {
  const expected = [
    ['HOME.VIDEO.FOCUS.LOADING', 'public-video-player', 'tests/home-hero-phone-geometry-browser.cjs'],
    ['HOME.VIDEO.FOCUS.PLAYING', 'public-video-player', 'tests/home-hero-phone-geometry-browser.cjs'],
    ['HOME.VIDEO.FOCUS.RETRY', 'public-video-player', 'tests/home-hero-phone-geometry-browser.cjs'],
    ['HOME.VIDEO.FOCUS.PRESERVE', 'public-video-player', 'tests/home-hero-phone-geometry-browser.cjs'],
    ['ADMIN.RULE.FOCUS.DEPENDENCY', 'admin-hierarchy-editing', 'tests/admin-v5-save-browser.cjs'],
    ['ADMIN.RULE.FOCUS.EVENT', 'admin-hierarchy-editing', 'tests/admin-v5-save-browser.cjs']
  ];
  for (const [id, bundle, source] of expected) {
    const row = map.assertionCoverage.rows.find(entry => entry.id === id);
    assert(row, id);
    assert.equal(row.bundle, bundle, id);
    assert.equal(row.source, source, id);
    assert.equal(row.evidence, 'E3', id);
  }
});

test('v1 register evidence resolves and progress reflects recorded states', () => {
  const register = JSON.parse(readFileSync(
    path.join(root, 'docs/architecture/plan-v1.0-execution-register.json'), 'utf8'));
  const ids = new Set();
  const counts = Object.fromEntries(Object.keys(register.progress).map(state => [state, 0]));
  for (const item of register.items) {
    assert(!ids.has(item.id), 'Duplicate ID: ' + item.id);
    ids.add(item.id);
    assert(Object.hasOwn(counts, item.state), 'Unknown state: ' + item.id);
    counts[item.state]++;
    assert(item.evidence.length > 0, 'Missing evidence: ' + item.id);
    for (const evidence of item.evidence) {
      assert(existsSync(path.join(root, evidence)), item.id + ': ' + evidence);
    }
  }
  assert.deepEqual(counts, register.progress);
  for (const [id, evidence] of [
    ['OPS-08', 'tools/m2d_ops/tests/test_build_budget.py'],
    ['OPS-07', 'tools/m2d_ops/tests/test_promotion_review.py'],
    ['GAT-08', 'docs/architecture/inventories/v10-actions-cost-sample.json'],
    ['GAT-11', 'tools/m2d_ops/tests/test_promotion_review.py']
  ]) {
    assert(register.items.find(item => item.id === id)?.evidence.includes(evidence), id + ': ' + evidence);
  }
});

test('scene context changes reach the existing scene lab and contract gates', () => {
  const workflowPath = '.github/workflows/v10-campaign-commercial-contracts.yml';
  const workflow = definition(readFileSync(path.join(root, workflowPath), 'utf8'), workflowPath, 'current-workflow-blob');
  const paths = [
    'app/core/scene-context.js', 'app/data/laundry-study.js', 'tests/scene-context.test.mjs',
    'tests/scene-capability-matrix.test.mjs', 'docs/architecture/scene-v10-capability-matrix.json',
    'tests/ci/scene-lab-browser.cjs', 'tests/fixtures/scene-lab/lab.js'
  ];
  const sceneScope = readFileSync(path.join(root, workflowPath), 'utf8').split('git diff --quiet "$BASE" "$HEAD" -- app/viewer')[1];
  assert(sceneScope, 'scene browser change detection');
  for (const file of paths) {
    const selection = selectBundles([file], map);
    assert.equal(selection.fallback.enabled, false, file);
    const bundle = selection.selectedBundles.find(item => item.id === 'shared-scene');
    assert(bundle?.execution.some(entry => entry.workflow === workflowPath
      && entry.commands.includes('node tests/ci/scene-lab-browser.cjs')), file);
    const watched = file.startsWith('app/data/') ? 'app/data/**'
      : file.startsWith('tests/fixtures/scene-lab/') ? 'tests/fixtures/scene-lab/**' : file;
    for (const name of ['pull_request', 'push']) {
      assert(workflow.events.find(event => event.name === name)?.paths?.includes(watched), name + ': ' + file);
    }
    const browserPath = file.startsWith('tests/fixtures/scene-lab/') ? 'tests/fixtures/scene-lab'
      : file.startsWith('app/data/') ? 'app/data' : file;
    assert(sceneScope.split('then')[0].includes(browserPath), 'browser scope: ' + file);
  }
  const browserStep = readFileSync(path.join(root, workflowPath), 'utf8')
    .split('- name: Verify scene switching and mask isolation in local browser')[1];
  assert(browserStep?.includes("if: steps.browser_scope.outputs.scene == 'true'")
    && workflow.commands.some(entry => entry.command === 'node tests/ci/scene-lab-browser.cjs'),
  'scene browser executes when scene scope changes');
});
