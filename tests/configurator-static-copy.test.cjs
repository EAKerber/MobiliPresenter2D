"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const catalog = require("../app/core/ui-copy.js");
const html = fs.readFileSync(require.resolve("../app/config/index.html"), "utf8");
const source = fs.readFileSync(require.resolve("../app/config/static-copy.js"), "utf8");
const resolve = key => key.split(".").reduce((value, part) => value?.[part], catalog);

test("static Configurator fallbacks match their semantic catalog keys", () => {
  const text = [...html.matchAll(/<([a-z][\w-]*)\b([^<>]*\bdata-config-copy="([^"]+)"[^<>]*)>([^<>]*)</g)];
  const labels = [...html.matchAll(/<[a-z][\w-]*\b([^<>]*\bdata-config-copy-aria="([^"]+)"[^<>]*)>/g)];
  assert.equal(text.length, 14);
  assert.equal(labels.length, 5);
  for (const [, , , key, fallback] of text) assert.equal(resolve(key), fallback, key);
  for (const [, attributes, key] of labels) {
    const fallback = attributes.match(/\baria-label="([^"]+)"/)?.[1];
    assert.equal(resolve(key), fallback, key);
  }
  const used = new Set([...text.map(m => m[3]), ...labels.map(m => m[2])]);
  for (const key of Object.keys(catalog.configurator.shell))
    assert.ok(used.has("configurator.shell." + key), key + " has a consumer");
});

test("static copy uses text and the accessible name, with markup as fallback", () => {
  const text = { dataset: { configCopy: "configurator.shell.pageName" }, textContent: "fallback" };
  const attrs = { "aria-label": "fallback label" };
  const label = {
    dataset: { configCopyAria: "navigation.menu.open" },
    getAttribute: key => attrs[key],
    setAttribute: (key, value) => { attrs[key] = value; }
  };
  const document = { querySelectorAll: selector => selector === "[data-config-copy]" ? [text] : [label] };
  vm.runInNewContext(source, { window: {}, document });
  assert.equal(text.textContent, "fallback");
  vm.runInNewContext(source, { document, window: { CASA_UI_THEME: { getCopy: key => "<" + key + ">" } } });
  assert.equal(text.textContent, "<configurator.shell.pageName>");
  assert.equal(attrs["aria-label"], "<navigation.menu.open>");
});
