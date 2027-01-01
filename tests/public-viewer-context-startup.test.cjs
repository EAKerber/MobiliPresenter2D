"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");
const source = readFileSync(resolve(__dirname, "../app/viewer/viewer.js"), "utf8");

async function run(search, context) {
  const calls = [];
  const element = () => ({
    children: [], setAttribute() {}, append(...children) { this.children.push(...children); },
    addEventListener() {}, focus() {}
  });
  const root = { replaceChildren() {} };
  const window = {
    CASA_PUBLIC_VIEWER: {}, CasaPublicCampaignContext: context,
    CASA_PUBLIC_VIEWER_DATA: { async load(options) { calls.push(["projection", options]); return {}; } },
    CASA_PUBLIC_SCENE_ADAPTERS: { create() { throw new Error("stop after loading"); } },
    location: { search }, history: {}, addEventListener() {}
  };
  const document = { getElementById: () => root, createElement: element };
  runInNewContext(source, { window, document, URLSearchParams });
  await new Promise(resolve => setImmediate(resolve));
  return calls;
}

test("legacy links retain the published projection even without campaign adapter", async () => {
  assert.deepEqual(await run("?module=module-01", undefined), [["projection", undefined]]);
});

test("contextual links fail closed when the campaign adapter is unavailable", async () => {
  assert.deepEqual(await run("?campaignId=alpha&roomId=room-1", undefined), []);
  assert.deepEqual(await run("?roomId=room-1", undefined), []);
});

test("contextual links load unpriced projection and apply the validated campaign", async () => {
  const events = [];
  const context = {
    selection: () => ({ campaignId: "alpha", roomId: "room-1" }),
    async load(selection) { events.push(selection.campaignId); return { scoped: true }; },
    applyViewer(projection, scoped) { assert.equal(scoped.scoped, true); events.push("applied"); return projection; }
  };
  const calls = await run("?campaignId=alpha&roomId=room-1", context);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].includePrices, false);
  assert.deepEqual(events, ["alpha", "applied"]);
});

test("failed context resolution never loads a legacy projection", async () => {
  const context = { selection: () => ({}), async load() { throw new Error("unavailable"); } };
  assert.deepEqual(await run("?campaignId=alpha&roomId=room-1", context), []);
});
