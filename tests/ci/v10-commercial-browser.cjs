"use strict";
// Local-only browser proof. API and Identity responses are synthetic; no hosted writes.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../..");
const origin = "http://127.0.0.1:8124";
const state = { schemaVersion: "ViewerState2D 2.2", visibilityByEntity: { M01: true },
  globalSelections: { finishId: "f1", handleId: "h1", stonePackageId: "s1", serviceIds: [] },
  localSelections: { finishByEntityId: {} } };
let draft = { id: "neg-1", revision: 1, state: "draft", client: { id: "client-1", name: "Cliente sintético" },
  configuration: { context: { campaignId: "campaign-1", roomId: "room-1", unitId: null,
    campaignRevision: 1, collectionRevision: 1, priceBookRevision: 1 },
    state, modules: [{ id: "M01", totalCents: 100 }], globalItems: [], totalCents: 100 }, contracts: [] };
const writes = [];
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.M2D_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.M2D_CHROMIUM_EXECUTABLE } : {}) });
  try {
    const page = await browser.newPage({ locale: "pt-BR" });
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/api/commercial-negotiations") {
        if (route.request().method() === "GET") return route.fulfill({ json: draft });
        const body = route.request().postDataJSON();
        writes.push(body);
        if (body.action === "issue" && draft.revision === 1) {
          return route.fulfill({ status: 409, json: { error: "configuration_stale" } });
        }
        if (body.action === "revise") {
          assert.equal(body.input.expectedRevision, 1);
          assert.equal(body.input.clientId, "client-1");
          assert.deepEqual(body.input.selection, { campaignId: "campaign-1", roomId: "room-1", unitId: null, state });
          draft = structuredClone(draft);
          draft.revision = 2;
          draft.configuration.context.priceBookRevision = 2;
          draft.configuration.totalCents = 200;
          draft.configuration.modules[0].totalCents = 200;
        } else if (body.action === "issue") {
          assert.equal(body.input.expectedRevision, 2);
          draft = { ...draft, revision: 3, state: "issued" };
        } else throw new Error("Unexpected write");
        return route.fulfill({ json: draft });
      }
      if (url.pathname === "/commercial/") {
        const html = fs.readFileSync(path.join(root, "app/commercial/index.html"), "utf8")
          .replace(/<script[^>]+src="[^"]*(?:private-navigation|commercial\.bundle)[^"]*"[^>]*><\/script>/g, "")
          .replace("</head>", '<script type="module" src="/commercial/commercial.mjs"></script></head>');
        return route.fulfill({ contentType: "text/html", body: html });
      }
      if (/^\/commercial\/(commercial|commercial-client|selection-handoff)\.mjs$/.test(url.pathname)) {
        let source = fs.readFileSync(path.join(root, "app", url.pathname), "utf8");
        if (url.pathname.endsWith("/commercial.mjs")) {
          source = source.replace('import { getUser } from "@netlify/identity";', 'const getUser = async () => ({ id: "test-user" });');
        }
        return route.fulfill({ contentType: "text/javascript", body: source });
      }
      return route.fulfill({ status: 200, contentType: "text/plain", body: "" });
    });
    await page.goto(origin + "/commercial/");
    await page.locator("#openId").fill("neg-1");
    await page.locator("#openForm button").click();
    await page.locator("#issue").waitFor({ state: "visible" });
    await page.locator("#templateId").fill("template-1");
    await page.locator("#issue").click();
    await page.locator("#refreshDraft").waitFor({ state: "visible" });
    assert.equal(await page.locator("#issue").isDisabled(), true);
    assert.equal(writes.length, 1);
    await page.locator("#refreshDraft").focus();
    await page.keyboard.press("Enter");
    await page.getByText("Rascunho atualizado. Confira o resumo antes de emitir.").waitFor();
    assert.equal(await page.locator("#issue").isEnabled(), true);
    assert.deepEqual(writes.map(row => row.action), ["issue", "revise"]);
    await page.locator("#issue").click();
    await page.locator("#summary").getByText(/Emitida/).waitFor();
    assert.deepEqual(writes.map(row => row.action), ["issue", "revise", "issue"]);
    console.log("V10_COMMERCIAL_BROWSER_LOCAL_PASS");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
