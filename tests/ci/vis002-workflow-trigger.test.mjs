import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { definition } from '../../tools/ci/build-workflow-inventory.mjs';

const workflows = [
  ['.github/workflows/development-public-contrast-semantic.yml', ['pull_request', 'push']],
  ['.github/workflows/development-vis002-context-audit.yml', ['push']]
];

test('VIS-002 audits run when their imported lifecycle validator or trigger test changes', () => {
  for (const [workflow, events] of workflows) {
    const source = readFileSync(workflow, 'utf8');
    const parsed = definition(source, workflow, 'working-tree');
    for (const name of events) {
      const event = parsed.events.find(entry => entry.name === name);
      assert(event?.branches?.includes('development'), workflow + ' ' + name);
      for (const input of ['scripts/vis002c-pin-lifecycle.mjs', 'tests/ci/vis002-context-pin.test.mjs',
        'tests/ci/vis002-workflow-trigger.test.mjs', 'tools/ci/build-workflow-inventory.mjs', workflow]) {
        assert(event.paths?.includes(input), workflow + ' ' + name + ' misses ' + input);
      }
    }
    assert(source.includes('node --test tests/ci/vis002-context-pin.test.mjs tests/ci/vis002-workflow-trigger.test.mjs'),
      workflow + ' must run the trigger contract');
  }
});
