import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const catalog = require("../../app/core/ui-copy.js");
const read = path => readFileSync(new URL("../../" + path, import.meta.url), "utf8");
const source = read("app/access/static-copy.js");
const resolve = key => key.split(".").reduce((value, part) => value?.[part], catalog);

test("access pages bind every declared static key with an unchanged fallback", () => {
  for (const [path, group] of [["app/access/index.html", "confirmation"], ["app/access/manage.html", "management"]]) {
    const html = read(path);
    const bindings = [...html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*data-access-copy="([^"]+)"[^>]*>([^<]*)<\/\1>/g)];
    const keys = new Set();
    for (const [, , key, fallback] of bindings) {
      assert.equal(resolve(key), fallback, key);
      keys.add(key);
    }
    for (const key of Object.keys(catalog.accessPages[group]))
      assert.ok(keys.has("accessPages." + group + "." + key), key + " has a consumer");
    assert.ok(html.indexOf("/access/static-copy.js") < html.indexOf("/core/private-navigation.bundle.js"));
    assert.match(html, /<noscript>/);
  }
});

test("access bindings retain fallback and insert catalog content as text", () => {
  const element = { dataset: { accessCopy: "accessPages.confirmation.heading" }, textContent: "fallback" };
  const document = { querySelectorAll: () => [element] };
  vm.runInNewContext(source, { document, window: {} });
  assert.equal(element.textContent, "fallback");
  vm.runInNewContext(source, { document, window: { CASA_UI_THEME: { getCopy: key => "<" + key + ">" } } });
  assert.equal(element.textContent, "<accessPages.confirmation.heading>");
});
