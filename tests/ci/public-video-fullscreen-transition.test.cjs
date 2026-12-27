"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

test("fullscreen can exit and reopen after the browser changes state before promises settle", async () => {
  const deferred = () => {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
  };
  const operations = [];
  const document = {
    fullscreenElement: null,
    createElement() { return { setAttribute() {}, remove() {}, textContent: "" }; },
    addEventListener() {}, removeEventListener() {},
    exitFullscreen() {
      const op = deferred(); operations.push(op);
      document.fullscreenElement = null;
      return op.promise;
    }
  };
  const listeners = {};
  const button = {
    dataset: {}, setAttribute() {},
    addEventListener(name, fn) { listeners[name] = fn; },
    removeEventListener(name) { delete listeners[name]; }
  };
  const target = {
    append() {},
    requestFullscreen() {
      const op = deferred(); operations.push(op);
      document.fullscreenElement = target;
      return op.promise;
    }
  };
  const window = { document, addEventListener() {}, removeEventListener() {} };
  vm.runInNewContext(fs.readFileSync(require.resolve("../../app/core/public-video-fullscreen.js"), "utf8"), { window });
  window.CasaPublicVideoFullscreen.bind(button, target, { open: "open", close: "close", failure: "failed" });
  const enter = listeners.click();
  const exit = listeners.click();
  const reopen = listeners.click();
  assert.equal(operations.length, 3, "state changes permit the next user action before old promises settle");
  assert.equal(document.fullscreenElement, target);
  for (const op of operations) op.resolve();
  await Promise.all([enter, exit, reopen]);
  window.CasaPublicVideoFullscreen.unbind(button);
  assert.equal(listeners.click, undefined);
});
