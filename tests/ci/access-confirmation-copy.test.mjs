import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../../app/access/access.js", import.meta.url), "utf8");
const catalogSource = await readFile(new URL("../../app/core/ui-copy.js", import.meta.url), "utf8");
const catalog = new Function("module", "window", catalogSource + "; return module.exports;")({ exports: {} }, {});

function run(hash, response, useCatalog = true) {
  const status = { attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } };
  const events = {};
  const button = { hidden: true, addEventListener(name, fn) { events[name] = fn; } };
  const calls = [];
  const location = { hash, pathname: "/access/", search: "", assign(path) { calls.push(["navigate", path]); } };
  const window = { location, ...(useCatalog ? { CASA_UI_THEME: { getCopy(path, fallback) {
    return path.split(".").reduce((value, key) => value?.[key], catalog) ?? fallback;
  } } } : {}) };
  vm.runInNewContext(source, {
    window, URLSearchParams, Error,
    document: { getElementById(id) { return id === "confirmAccess" ? button : status; } },
    history: { replaceState(_state, _title, path) { calls.push(["replace", path]); } },
    fetch: async (path, options) => { calls.push(["fetch", path, options]); return response; },
  });
  return { status, button, events, calls };
}

test("confirmation removes the token from the address and redeems only on click", async () => {
  const h = run("#token=synthetic", { ok: true, json: async () => ({ ok: true }) });
  assert.deepEqual(h.calls, [["replace", "/access/"]]);
  assert.equal(h.status.textContent, catalog.accessConfirmation.found);
  await h.events.click();
  assert.equal(h.calls[1][1], "/api/access/redeem");
  assert.equal(h.calls[1][2].credentials, "same-origin");
  assert.equal(h.calls[1][2].body, '{"token":"synthetic"}');
  assert.deepEqual(h.calls[2], ["navigate", "/config/"]);
  assert.equal(h.status.textContent, catalog.accessConfirmation.confirmed);
});

test("invalid and failed links retain safe fallback behavior", async () => {
  const missing = run("", null, false);
  assert.equal(missing.status.textContent, catalog.accessConfirmation.invalid);
  assert.equal(missing.button.hidden, true);
  const failed = run("#token=synthetic", { ok: false, status: 400, json: async () => ({ error: "invalid_or_expired_link" }) });
  await failed.events.click();
  assert.equal(failed.status.textContent, catalog.accessConfirmation.failed);
  assert.equal(failed.button.hidden, true);
  assert.equal(failed.calls.some(([kind]) => kind === "navigate"), false);
});

test("unconfirmed redemption responses never navigate to the configurator", async () => {
  for (const payload of [null, {}, { ok: "false" }, { ok: 1 }, { ok: false }]) {
    const h = run("#token=synthetic", { ok: true, json: async () => payload });
    await h.events.click();
    assert.equal(h.status.textContent, catalog.accessConfirmation.unconfirmed);
    assert.equal(h.button.hidden, true);
    assert.equal(h.calls.some(([kind]) => kind === "navigate"), false);
  }
});

test("unconfirmed redemption never retries or exposes a network error", async () => {
  const h = run("#token=synthetic", null);
  await h.events.click();
  assert.equal(h.status.textContent, catalog.accessConfirmation.unconfirmed);
  assert.equal(h.status.attributes.role, "alert");
  assert.equal(h.button.hidden, true);
  await h.events.click();
  assert.equal(h.calls.filter(([kind]) => kind === "fetch").length, 1);
  assert.equal(h.calls.some(([kind]) => kind === "navigate"), false);
});

test("only failed or invalid confirmation uses an assertive alert", async () => {
  const invalid = run("", null);
  assert.equal(invalid.status.attributes.role, "alert");
  assert.equal(invalid.status.attributes["aria-live"], "assertive");
  const failed = run("#token=synthetic", { ok: false, status: 400, json: async () => ({ error: "invalid_or_expired_link" }) });
  await failed.events.click();
  assert.equal(failed.status.attributes.role, "alert");
  assert.equal(failed.status.attributes["aria-atomic"], "true");
  const success = run("#token=synthetic", { ok: true, json: async () => ({ ok: true }) });
  await success.events.click();
  assert.equal(success.status.attributes.role, "status");
  assert.equal(success.status.attributes["aria-live"], "polite");
});
