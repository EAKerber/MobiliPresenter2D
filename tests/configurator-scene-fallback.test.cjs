"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../app/app.js"), "utf8");
function load(name, next, context) {
  const start = source.indexOf("  function " + name + "(");
  const end = source.indexOf("  function " + next + "(", start);
  assert.ok(start >= 0 && end > start);
  vm.runInNewContext(source.slice(start, end) + "\n;globalThis.run = " + name, context);
  return context.run;
}
test("missing scene assets show the fallback without stopping the configurator", () => {
  let covered = 0;
  const error = Object.assign(Error("missing mask"), { name: "SceneAssetUnavailableError" });
  const context = {
    scene: {}, sceneBase: {}, sceneLayers: {}, inlineMasks: {}, configuredEntity: () => {},
    sceneComponent: { renderLayers: () => { throw error; } },
    coverSceneForUnavailableImage: () => { covered++; }
  };
  const render = load("renderSceneFromData", "renderModuleControlsFromData", context);
  assert.doesNotThrow(render);
  assert.equal(covered, 1);
  context.sceneComponent.renderLayers = () => { throw Error("unexpected programming failure"); };
  assert.throws(render, /unexpected programming failure/);
});
test("a missing resolved mask covers the scene before any mask changes", () => {
  let covered = 0;
  const writes = [];
  const layer = id => ({
    dataset: { maskAsset: "old-" + id },
    closest: () => ({ dataset: { entityId: id } }),
    style: { setProperty: (...args) => writes.push(args) }
  });
  const layers = [layer("a"), layer("b")];
  const context = {
    sceneViewer: { dataset: {} }, finishLayers: layers,
    entitiesById: new Map([["a", "a"], ["b", "b"]]),
    finishes: { resolveMaskAsset: id => "new-" + id },
    inlineMasks: { "new-a": "data:a" },
    coverSceneForUnavailableImage: () => { covered++; }
  };
  const sync = load("syncFinishMasks", "syncFinishAppearance", context);
  sync({});
  assert.equal(covered, 1);
  assert.equal(writes.length, 0);
  assert.equal(layers[0].dataset.maskAsset, "old-a");
  context.inlineMasks["new-b"] = "data:b";
  sync({});
  assert.equal(writes.length, 2);
  assert.equal(layers[1].dataset.maskAsset, "new-b");
  context.sceneViewer.dataset.sceneImageUnavailable = "true";
  sync({});
  assert.equal(writes.length, 2);
});
test("scene failure preserves keyboard focus without moving unrelated focus", () => {
  const hotspot = {};
  const outside = {};
  const document = { activeElement: outside };
  const order = [];
  const sceneViewer = {
    dataset: {},
    focus: options => { assert.equal(options.preventScroll, true); order.push("focus"); document.activeElement = sceneViewer; },
    querySelectorAll: () => [{ set hidden(value) { if (value) order.push("hide"); } }],
    setAttribute: () => {}
  };
  const sceneHotspots = { contains: node => node === hotspot };
  const sceneImageFallback = { hidden: true };
  const context = { document, sceneViewer, sceneHotspots, sceneImageFallback, uiCopy: (_, fallback) => fallback };
  const cover = load("coverSceneForUnavailableImage", "handleSceneImageError", context);
  cover();
  assert.equal(document.activeElement, outside);
  assert.deepEqual(order, ["hide"]);
  assert.equal(sceneImageFallback.hidden, false);
  sceneImageFallback.hidden = true;
  document.activeElement = hotspot;
  order.length = 0;
  cover();
  assert.equal(document.activeElement, sceneViewer);
  assert.equal(sceneViewer.tabIndex, -1);
  assert.deepEqual(order, ["focus", "hide"]);
});
