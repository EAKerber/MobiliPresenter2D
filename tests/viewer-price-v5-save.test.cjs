"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const configuration = require("../app/core/configuration.js");
const v5Core = require("../app/core/administration-v5.js");
const flow = require("../app/core/flow-model.js");
const defaults = require("../app/data/configurator-settings.js");
const hierarchyDefaults = require("../app/data/hierarchy-defaults.js");
const catalog = require("../app/data/catalog-data.js");
const priceBook = require("../app/data/mock-price-book.js");
const scene = require("../app/data/scene-data.js");
const { savePublishedV5 } = require("../app/core/v5-normal-save.js");
const publicProjection = require("../app/core/public-module-projection.js");
const runtime = { configuration, v5Core, catalog, priceBook, scene };
function original() {
  const v3 = configuration.createDefaultAdministration(defaults, catalog, priceBook, scene);
  return v5Core.upgrade(v3, configuration, flow, catalog, priceBook, scene, hierarchyDefaults);
}
function store(value) {
  let current = structuredClone(value), etag = '"base"', writes = 0;
  return {
    get writes() { return writes; },
    get current() { return structuredClone(current); },
    async getWithMetadata() { return { data: JSON.stringify(current), etag }; },
    async setJSON(_key, next, options) {
      assert.equal(options.onlyIfMatch, etag);
      current = structuredClone(next); etag = '"next-' + (++writes) + '"';
      return { modified: true, etag };
    }
  };
}
test("V5 accepts absent flag and preserves explicit OFF/ON across normalization", () => {
  const base = original();
  assert.equal(v5Core.validate(base,configuration,catalog,priceBook,scene).length,0);
  assert.equal(Object.hasOwn(v5Core.normalize(base),"viewerPricePublication"),false);
  for (const state of [true,false]) {
    const candidate={...base,viewerPricePublication:{enabled:state}};
    assert.deepEqual(v5Core.validate(candidate,configuration,catalog,priceBook,scene),[]);
    assert.deepEqual(v5Core.normalize(candidate).viewerPricePublication,{enabled:state});
    if (state) assert.notEqual(v5Core.publicationSignature(base),v5Core.publicationSignature(candidate), "ON changes publication authority");
    else assert.equal(v5Core.publicationSignature(base),v5Core.publicationSignature(candidate), "OFF is the legacy default");
  }
  for (const flag of [null,{enabled:1},{enabled:true,debug:true},"yes",[]]) {
    assert.ok(v5Core.validate({...base,viewerPricePublication:flag},configuration,catalog,priceBook,scene).some((e)=>e.includes("viewer price publication")), "reject "+JSON.stringify(flag));
  }
});
test("V5 publish ON then OFF — conditional write, readback and public response", async () => {
  const initial=original(), s=store(initial);
  const enabled={...structuredClone(initial),viewerPricePublication:{enabled:true}};
  const saved=await savePublishedV5({store:s,payload:enabled,runtime});
  assert.equal(saved.ok,true,JSON.stringify(saved));
  assert.equal(s.writes,1);
  assert.equal(s.current.viewerPricePublication.enabled,true);
  const publicOn=publicProjection.project(s.current,catalog,scene);
  assert.equal(publicOn.schemaVersion,publicProjection.PRICED_SCHEMA);
  const expected=priceBook.pricing.roles.itemBase["module-01"].cents;
  assert.equal(publicOn.modules.find(m=>m.id==="module-01").basePriceCents,expected);
  assert.equal(JSON.stringify(publicOn).includes("handleChoiceTotal"),false);
  const disabled={...structuredClone(s.current),viewerPricePublication:{enabled:false}};
  const savedOff=await savePublishedV5({store:s,payload:disabled,runtime});
  assert.equal(savedOff.ok,true,JSON.stringify(savedOff));
  const publicOff=publicProjection.project(s.current,catalog,scene);
  assert.equal(publicOff.schemaVersion,publicProjection.SCHEMA);
  assert.equal(JSON.stringify(publicOff).includes("basePriceCents"),false);
});
test("invalid flag cannot be saved with an otherwise-valid V5 document",async()=>{
 const initial=original(), s=store(initial);
 const payload={...structuredClone(initial),viewerPricePublication:{enabled:"true"}};
 const result=await savePublishedV5({store:s,payload,runtime});
 assert.equal(result.ok,false);
 assert.equal(result.code,"invalid_v5_configuration");
 assert.equal(s.writes,0);
});

test("V5 rollback restores the previous publication through a new conditional revision", async () => {
  const initial = original(), s = store(initial);
  const moduleId = initial.stages.find(stage => stage.kind === "modules")
    .groups[0].sections[0].itemIds[0];
  const edited = structuredClone(initial);
  edited.objects[moduleId].title += " revisado";
  edited.viewerPricePublication = { enabled: true };
  const saved = await savePublishedV5({ store: s, payload: edited, runtime });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  const exposed = publicProjection.project(s.current, catalog, scene);
  assert.equal(exposed.schemaVersion, publicProjection.PRICED_SCHEMA);
  assert.notEqual(exposed.modules.find(m => m.id === moduleId).title, initial.objects[moduleId].title);

  // Restore the captured content using the current revision and normal validation.
  const restoration = { ...structuredClone(initial), revision: s.current.revision };
  const restored = await savePublishedV5({ store: s, payload: restoration, runtime });
  assert.equal(restored.ok, true, JSON.stringify(restored));
  assert.equal(s.writes, 2);
  assert.equal(restored.value.revision, initial.revision + 2);
  assert.deepEqual({ ...restored.value, revision: initial.revision }, v5Core.normalize(initial));
  assert.deepEqual(publicProjection.project(s.current, catalog, scene),
    publicProjection.project(initial, catalog, scene));
  // A previously delivered public response cannot be recalled by restoring storage.
  assert.equal(exposed.schemaVersion, publicProjection.PRICED_SCHEMA);
  assert.ok(exposed.modules.some(module => Number.isSafeInteger(module.basePriceCents)));
});

test("V5 rollback preserves an intervening edit and refuses an ETag race", async () => {
  const initial = original(), s = store(initial);
  const enabled = await savePublishedV5({
    store: s, payload: { ...structuredClone(initial), viewerPricePublication: { enabled: true } }, runtime
  });
  assert.equal(enabled.ok, true);
  const stale = { ...structuredClone(initial), revision: s.current.revision };
  const competing = { ...structuredClone(s.current), viewerPricePublication: { enabled: false } };
  const racingStore = {
    getWithMetadata: () => s.getWithMetadata(),
    async setJSON() {
      const result = await savePublishedV5({ store: s, payload: competing, runtime });
      assert.equal(result.ok, true);
      return { modified: false };
    }
  };
  const rejected = await savePublishedV5({ store: racingStore, payload: stale, runtime });
  assert.equal(rejected.code, "source_etag_conflict");
  assert.equal(s.writes, 2);
  assert.equal(s.current.viewerPricePublication.enabled, false);
  assert.equal(s.current.revision, initial.revision + 2);
  const staleRetry = await savePublishedV5({ store: s, payload: stale, runtime });
  assert.equal(staleRetry.code, "revision_conflict");
  assert.equal(s.writes, 2);
});

test("two concurrent V5 editors cannot both publish the same revision", async () => {
  const initial = original();
  let current = structuredClone(initial), etag = '"base"', reads = 0, writes = 0;
  let release;
  const bothRead = new Promise(resolve => { release = resolve; });
  const conditionalStore = {
    async getWithMetadata() {
      const snapshot = { data: JSON.stringify(current), etag };
      if (++reads <= 2) {
        if (reads === 2) release();
        await bothRead;
      }
      return snapshot;
    },
    async setJSON(_key, next, { onlyIfMatch }) {
      // The fixture models an atomic provider compare-and-set.
      if (onlyIfMatch !== etag) return { modified: false };
      current = structuredClone(next);
      etag = '"write-' + (++writes) + '"';
      return { modified: true, etag };
    }
  };
  const on = { ...structuredClone(initial), viewerPricePublication: { enabled: true } };
  const off = { ...structuredClone(initial), viewerPricePublication: { enabled: false } };
  const results = await Promise.all([on, off].map(payload =>
    savePublishedV5({ store: conditionalStore, payload, runtime })));
  assert.equal(writes, 1);
  assert.equal(current.revision, initial.revision + 1);
  assert.equal(results.filter(result => result.ok).length, 1);
  assert.equal(results.find(result => !result.ok).code, "source_etag_conflict");
  assert.deepEqual(results.find(result => result.ok).value, v5Core.normalize(current));
});

test("a lost write response is not retried or reported as verified", async () => {
  const initial = original();
  let writes = 0;
  const uncertainStore = {
    async getWithMetadata() { return { data: JSON.stringify(initial), etag: '"base"' }; },
    async setJSON() { ++writes; throw new Error("response lost after possible write"); }
  };
  await assert.rejects(savePublishedV5({ store: uncertainStore, payload: initial, runtime }), /response lost/);
  assert.equal(writes, 1);
});

test("matching ETag cannot hide a different V5 readback", async () => {
  const initial = original();
  let reads = 0;
  const corruptedStore = {
    async getWithMetadata() {
      const value = structuredClone(initial);
      if (++reads > 1) {
        value.revision++;
        value.viewerPricePublication = { enabled: false };
      }
      return { data: JSON.stringify(value), etag: reads === 1 ? '"base"' : '"new"' };
    },
    async setJSON() { return { modified: true, etag: '"new"' }; }
  };
  const payload = { ...structuredClone(initial), viewerPricePublication: { enabled: true } };
  const result = await savePublishedV5({ store: corruptedStore, payload, runtime });
  assert.equal(result.ok, false);
  assert.equal(result.code, "readback_digest_mismatch");
});
