const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

class Button extends EventTarget {
  constructor() { super(); this.dataset = {}; this.attributes = new Map(); }
  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name); }
  click() { this.dispatchEvent(new Event("click")); }
}

function makeTarget(properties = {}) {
  return Object.assign({
    children: [],
    append(node) {
      this.children.push(node);
      node.remove = () => { this.children = this.children.filter(child => child !== node); };
    }
  }, properties);
}

function fixture() {
  const root = new EventTarget();
  const document = new EventTarget();
  document.createElement = () => ({ textContent: "", setAttribute() {} });
  root.document = document;
  const opened = [];
  root.open = (...args) => opened.push(args);
  const source = fs.readFileSync(path.join(__dirname, "../core/public-video-fullscreen.js"), "utf8");
  vm.runInNewContext(source, { window: root, Promise });
  const button = new Button(), target = makeTarget();
  const copy = { open: "Abrir", close: "Sair", failure: "Falha" };
  const api = root.CasaPublicVideoFullscreen;
  const pageEvent = (name, persisted) => {
    const event = new Event(name);
    Object.defineProperty(event, "persisted", { value: persisted });
    root.dispatchEvent(event);
  };
  return { root, document, button, target, copy, api, opened, pageEvent };
}

test("repeated binding has one click handler and rebind releases the previous target", () => {
  const f = fixture();
  let first = 0, second = 0;
  f.target.requestFullscreen = () => { first++; };
  const replacement = makeTarget({ requestFullscreen() { second++; } });
  assert.equal(f.api.bind(f.button, f.target, f.copy), true);
  f.api.bind(f.button, f.target, f.copy);
  f.button.click();
  assert.equal(first, 1);
  f.api.bind(f.button, replacement, f.copy);
  f.button.click();
  assert.equal(first, 1);
  assert.equal(second, 1);
  f.document.fullscreenElement = replacement;
  f.document.dispatchEvent(new Event("fullscreenchange"));
  assert.equal(f.button.getAttribute("aria-label"), "Sair");
  assert.equal(f.button.getAttribute("aria-pressed"), "true");
  assert.equal(f.api.unbind(f.button), true);
  assert.equal(f.api.unbind(f.button), false);
  f.document.fullscreenElement = null;
  f.document.dispatchEvent(new Event("fullscreenchange"));
  f.button.click();
  assert.equal(second, 1);
  assert.equal(f.button.getAttribute("aria-label"), "Sair");
});

test("back/forward cache retains binding and resynchronizes on return", () => {
  const f = fixture();
  f.api.bind(f.button, f.target, f.copy);
  f.document.webkitFullscreenElement = f.target;
  f.document.dispatchEvent(new Event("webkitfullscreenchange"));
  assert.equal(f.button.getAttribute("title"), "Sair");
  f.pageEvent("pagehide", true);
  f.document.webkitFullscreenElement = null;
  f.pageEvent("pageshow", true);
  assert.equal(f.button.getAttribute("aria-label"), "Abrir");
  assert.equal(f.button.getAttribute("aria-pressed"), "false");
  f.pageEvent("pagehide", false);
  f.document.webkitFullscreenElement = f.target;
  f.document.dispatchEvent(new Event("webkitfullscreenchange"));
  assert.equal(f.button.getAttribute("title"), "Abrir");
  assert.equal(f.api.unbind(f.button), false);
});

test("prefixed exit and unsupported entry retain their respective behavior", async () => {
  const f = fixture();
  let exited = 0;
  f.document.webkitExitFullscreen = () => { exited++; return Promise.reject(new Error("denied")); };
  f.api.bind(f.button, f.target, f.copy, "https://example.test/video");
  f.button.click();
  assert.deepEqual(f.opened, [["https://example.test/video", "_blank", "noopener,noreferrer"]]);
  f.document.webkitFullscreenElement = f.target;
  f.button.click();
  assert.equal(exited, 1);
  await new Promise(resolve => setImmediate(resolve));
  f.document.webkitFullscreenElement = null;
  f.target.webkitRequestFullscreen = () => { throw new Error("denied"); };
  assert.doesNotThrow(() => f.button.click());
});

test("rejected requests announce failure and discard late results after unbind", async () => {
  const f = fixture();
  let reject;
  f.target.requestFullscreen = () => new Promise((_, fail) => { reject = fail; });
  f.api.bind(f.button, f.target, f.copy);
  const status = f.target.children[0];
  f.button.click();
  f.button.click();
  reject(new Error("denied"));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(status.textContent, "Falha");
  assert.equal(f.button.getAttribute("aria-pressed"), "false");
  f.button.click();
  f.api.unbind(f.button);
  reject(new Error("late"));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.target.children.length, 0);
  assert.equal(status.textContent, "");
});
test("fullscreen can exit and reopen after browser state changes before promises settle", async () => {
  const f = fixture();
  const operations = [];
  const deferred = () => {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    operations.push(resolve);
    return promise;
  };
  f.target.requestFullscreen = () => {
    f.document.fullscreenElement = f.target;
    return deferred();
  };
  f.document.exitFullscreen = () => {
    f.document.fullscreenElement = null;
    return deferred();
  };
  f.api.bind(f.button, f.target, f.copy);
  f.button.click();
  f.button.click();
  f.button.click();
  assert.equal(operations.length, 3, "changed browser state permits the next action");
  assert.equal(f.document.fullscreenElement, f.target);
  for (const resolve of operations) resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.target.children[0].textContent, "");
  f.api.unbind(f.button);
});
