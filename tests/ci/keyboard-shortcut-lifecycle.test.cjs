"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");

function fixture(withDetail = false, menuOpen = false) {
  const documentEvents = new Map(), windowEvents = new Map(), timers = new Map(), clicks = [];
  class Element {
    closest(selector) { return selector === "textarea, select" ? this : null; }
  }
  const buttons = [1, 10].map(number => ({
    closest: () => ({ querySelector: () => ({ textContent: String(number) }) }),
    click: () => clicks.push(number)
  }));
  const document = {
    body: { classList: { contains: () => withDetail } },
    addEventListener: (name, callback) => documentEvents.set(name, callback),
    getElementById: () => null,
    querySelector: selector => selector === "[data-private-menu]:not([hidden])" && menuOpen ? {}
      : selector === "#moduleDetail [data-close-module-detail]" && withDetail
      ? Object.assign(new Element(), { hidden: false, getClientRects: () => [1], click: () => clicks.push("close") }) : null,
    querySelectorAll: selector => selector === "#moduleList [data-select-entity]" ? buttons : []
  };
  const window = { addEventListener: (name, callback) => windowEvents.set(name, callback) };
  let nextTimer = 0;
  const source = readFileSync(resolve(__dirname, "../../app/core/keyboard-shortcuts.js"), "utf8");
  runInNewContext(source, {
    window, document, Element, Date, getComputedStyle: () => ({ display: "block", visibility: "visible" }),
    setTimeout(callback) { const id = ++nextTimer; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); }
  });
  const key = (type, value, ctrlKey = false) => documentEvents.get(type)({
    key: value, ctrlKey, preventDefault() {}
  });
  return { documentEvents, windowEvents, timers, clicks, Element, key };
}

test("a complete Control chord selects the requested module", () => {
  const f = fixture();
  f.key("keydown", "Control");
  f.key("keydown", "1", true);
  f.key("keydown", "0", true);
  f.key("keyup", "Control");
  assert.deepEqual(f.clicks, [10]);
});

test("interrupted chords cannot select or arm a later shortcut", () => {
  for (const interruption of ["blur", "pagehide", "text-focus"]) {
    const f = fixture();
    f.key("keydown", "Control");
    f.key("keydown", "1", true);
    f.key("keydown", "0", true);
    if (interruption === "text-focus") f.documentEvents.get("focusin")({ target: new f.Element() });
    else f.windowEvents.get(interruption)();
    f.key("keyup", "Control");
    assert.deepEqual(f.clicks, [], interruption);
    f.key("keydown", "1");
    assert.deepEqual(f.clicks, [1], interruption + " must not arm a numeric buffer");
    assert.equal(f.timers.size, 0);
  }
});

test("leaving the page cancels an already scheduled numeric selection", () => {
  const f = fixture();
  f.key("keydown", "Control");
  f.key("keyup", "Control");
  f.key("keydown", "1");
  assert.equal(f.timers.size, 1);
  f.windowEvents.get("pagehide")();
  assert.equal(f.timers.size, 0);
  assert.deepEqual(f.clicks, []);
});

test("Escape disarms the numeric shortcut even before a digit is entered", () => {
  const f = fixture();
  f.key("keydown", "Control");
  f.key("keyup", "Control");
  f.key("keydown", "Escape");
  f.key("keydown", "1");
  assert.deepEqual(f.clicks, [1]);
  assert.equal(f.timers.size, 0);
});

test("Escape belongs to an active text field and closes detail only outside it", () => {
  const f = fixture(true);
  let prevented = false;
  f.documentEvents.get("keydown")({ key: "Escape", target: new f.Element(), preventDefault() { prevented = true; } });
  assert.deepEqual(f.clicks, []);
  assert.equal(prevented, false);
  f.documentEvents.get("keydown")({ key: "Escape", preventDefault() { prevented = true; } });
  assert.deepEqual(f.clicks, ["close"]);
  assert.equal(prevented, true);
});

test("an open navigation menu owns Escape before module details", () => {
  const f = fixture(true, true);
  let prevented = false;
  f.documentEvents.get("keydown")({ key: "Escape", preventDefault() { prevented = true; } });
  assert.deepEqual(f.clicks, []);
  assert.equal(prevented, false);
});
