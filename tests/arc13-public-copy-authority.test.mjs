import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { currentId } = require('./arc13-v10-test-helpers.cjs');
const catalog = require('../app/core/ui-copy.js');
const inventory = require('../architecture/arc13/ui-text-candidates.json');
const overlay = require('../docs/architecture/arc13/loc002-public-catalog-authority-reviewed-overlay-2026-12-22.json');
const review = require('../docs/architecture/arc13/loc002-public-catalog-authority-review-2026-12-22.json');
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const resolve = pointer => pointer.split('/').slice(1).reduce((value, key) => value?.[key], catalog);

test('public catalog review pins each source value and its receipt', () => {
  const bytes = Buffer.from(readFileSync(new URL('../' + overlay.sourceReview, import.meta.url), 'utf8').replace(/\r\n/g, '\n'));
  const blob = createHash('sha1').update('blob ' + bytes.length + String.fromCharCode(0)).update(bytes).digest('hex');
  assert.equal(blob, overlay.sourceReviewBlob);
  for (const [pointer, decision] of Object.entries(review.decisions)) {
    const value = resolve(pointer);
    assert.equal(typeof value, 'string', pointer);
    assert.equal(digest(value), decision.valueSha256, pointer);
    assert.ok(decision.rationale, pointer);
  }
});

test('each compiled public catalog occurrence has its own reviewed disposition', () => {
  const sources = new Set(Object.keys(overlay.pinnedSources));
  const entries = inventory.entries.filter(e => sources.has(e.source) && e.authoring?.origin?.kind === 'catalog-key' && e.authoring.origin.path === 'app/core/ui-copy.js');
  const overlayPath = 'docs/architecture/arc13/loc002-public-catalog-authority-reviewed-overlay-2026-12-22.json';
  const byId = new Map(overlay.items.map(item => [currentId(overlayPath, item.id), item]).filter(([id]) => id));
  assert.equal(byId.size, overlay.items.filter(item => currentId(overlayPath, item.id)).length);
  const currentIds = new Set(entries.map(entry => entry.id));
  for (const id of byId.keys()) assert.ok(currentIds.has(id), 'Missing carried catalog occurrence ' + id);
  const newOccurrences = [];
  for (const entry of entries) {
    const pointer = entry.authoring.origin.pointer;
    const item = byId.get(entry.id);
    assert.equal(resolve(pointer).trim(), entry.value.trim(), pointer);
    if (!item) {
      assert.equal(entry.classification, 'unreviewed', entry.id);
      newOccurrences.push([entry.source, entry.sink, pointer].join('|'));
      continue;
    }
    const decision = review.decisions[pointer];
    assert.ok(decision, pointer);
    const category = review.accessibilitySinks.includes(entry.sink) ? 'aria-accessibility'
      : review.editorialSinks.includes(entry.sink) ? 'editorial-seo' : decision.classification;
    assert.equal(item.disposition.classification, category, pointer);
    assert.equal(item.disposition.state, 'reviewed');
    assert.ok(item.disposition.rationale.includes(pointer), pointer);
  }
  assert.deepEqual(newOccurrences.sort(), [
    ['text:h2', 'heading'], ['text:label', 'searchLabel'], ['text:button', 'search'],
    ['text:label', 'campaign'], ['text:label', 'room'], ['text:a', 'viewer'], ['text:a', 'configure']
  ].map(([sink, key]) => ['app/index.html', sink, '/publicPages/home/campaignBrowser/' + key].join('|')).sort(),
  'New campaign browser copy remains outside historical approval');
});
