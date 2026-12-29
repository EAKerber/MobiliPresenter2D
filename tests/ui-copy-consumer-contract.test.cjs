"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const catalog = require("../app/core/ui-copy.js");

// Literal calls only. Dynamic keys and authored data are covered by their
// consumer-specific behavior tests.
const consumers = [
  ["app/app.js", { uiCopy: "", finishCopy: "configurator.finishSwatches." }],
  ["app/core/private-navigation.js", { copy: "" }],
  ["app/core/ui-theme.js", { getCopy: "" }],
  ["app/access/access.js", { copy: "" }],
  ["app/access/manage.js", { accessCopy: "accessManagement." }],
  ["app/viewer/scene-adapters.js", { sceneCopy: "viewer.scene." }],
  ["app/viewer/technical-views.js", { copy: "viewer.technical." }],
  ["app/viewer/viewer.js", {
    viewerCopy: "viewer.state.", viewerText: "viewer.",
    viewerViewCopy: "viewer.views.", viewerSceneCopy: "viewer.scene."
  }],
  ["app/core/technical-drawings.js", { copy: "technicalDrawings." }]
];

for (const [source, wrappers] of consumers) {
  test(source + " literal copy fallbacks match the canonical catalog", () => {
    const text = fs.readFileSync(path.resolve(__dirname, "..", source), "utf8");
    const calls = [...text.matchAll(/\b([A-Za-z]+)\(\s*("(?:[^"\\]|\\.)*")\s*,\s*("(?:[^"\\]|\\.)*")(?=\s*[,\)])/g)];
    for (const [wrapper, prefix] of Object.entries(wrappers)) {
      const scoped = calls.filter(call => call[1] === wrapper);
      assert.ok(scoped.length, source + ": missing literal calls for " + wrapper);
      for (const [, , keyLiteral, fallbackLiteral] of scoped) {
        const key = prefix + JSON.parse(keyLiteral);
        const value = key.split(".").reduce((item, part) => item?.[part], catalog);
        assert.equal(typeof value, "string", source + ": " + key);
        assert.equal(value, JSON.parse(fallbackLiteral), source + ": " + key);
      }
    }
  });
}


test("public menu updates its accessible name in both states", () => {
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(__dirname, "../app/landing/header-menu.js"), "utf8");
  for (const withCatalog of [true, false]) {
    const events = {}, attributes = {}, documentEvents = {};
    const toggle = {
      closest: () => null,
      setAttribute: (key, value) => { attributes[key] = value; },
      getAttribute: key => attributes[key],
      addEventListener: (key, fn) => { events[key] = fn; },
      contains: () => false
    };
    const nav = { addEventListener() {}, contains: () => false, querySelector: () => null };
    const document = {
      body: { classList: { toggle() {} } }, activeElement: null,
      getElementById: id => id === "menuToggle" ? toggle : nav,
      addEventListener: (key, fn) => { documentEvents[key] = fn; }
    };
    const window = withCatalog ? { CASA_UI_THEME: {
      getCopy: (key, fallback) => key.split(".").reduce((v, k) => v?.[k], catalog) ?? fallback
    }} : {};
    vm.runInNewContext(source, { document, window, Element: class {} });
    events.click({ detail: 1 });
    assert.equal(attributes["aria-expanded"], "true");
    assert.equal(attributes["aria-label"], catalog.navigation.menu.close);
    documentEvents.keydown({ key: "Escape" });
    assert.equal(attributes["aria-expanded"], "false");
    assert.equal(attributes["aria-label"], catalog.navigation.menu.open);
  }
});

test("fullscreen controls use catalog labels and report failure without losing exit", async () => {
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(__dirname, "../app/core/public-video-fullscreen.js"), "utf8");
  const handlers = {}, buttonEvents = {}, attributes = {}, statuses = [];
  const document = {
    fullscreenElement: null,
    createElement: () => ({ setAttribute() {}, remove() {}, textContent: "" }),
    addEventListener: (key, fn) => { handlers[key] = fn; },
    removeEventListener() {},
    async exitFullscreen() { this.fullscreenElement = null; handlers.fullscreenchange(); }
  };
  const button = {
    dataset: {},
    setAttribute: (key, value) => { attributes[key] = value; },
    addEventListener: (key, fn) => { buttonEvents[key] = fn; },
    removeEventListener() {}
  };
  const target = {
    append: status => statuses.push(status),
    async requestFullscreen() { document.fullscreenElement = this; handlers.fullscreenchange(); }
  };
  const window = { document, addEventListener() {}, removeEventListener() {} };
  vm.runInNewContext(source, { window });
  const copy = catalog.video.fullscreen;
  assert.equal(window.CasaPublicVideoFullscreen.bind(button, target, copy), true);
  assert.equal(attributes["aria-label"], copy.open);
  await buttonEvents.click();
  assert.equal(attributes["aria-label"], copy.close);
  assert.equal(attributes["aria-pressed"], "true");
  await buttonEvents.click();
  assert.equal(attributes["aria-label"], copy.open);
  target.requestFullscreen = async () => { throw Error("denied"); };
  await buttonEvents.click();
  assert.equal(statuses[0].textContent, copy.failure);
  assert.equal(attributes["aria-pressed"], "false");
  assert.equal(window.CasaPublicVideoFullscreen.unbind(button), true);
});
