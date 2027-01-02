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
    campaignRevision: 1, collectionId: "kitchen", collectionRevision: 1, priceBookRevision: 1 },
    state, modules: [{ id: "M01", totalCents: 100 }], globalItems: [], totalCents: 100 }, contracts: [] };
const writes = [];
async function verifyExplicitCampaignSelection(browser) {
  const page = await browser.newPage({ locale: "pt-BR" });
  const campaigns = [{ id: "campaign-1", name: "Campanha", addresses: [
    { id: "a1", street: "Rua A", number: "1", city: "São Paulo", region: "SP", postalCode: "01000-000" },
    { id: "a2", street: "Rua B", number: "2", city: "Campinas", region: "SP", postalCode: "13000-000" }
  ], contexts: [
    { roomId: "room-1", unitId: null, developmentId: "dev-1", developmentName: "Primeiro", addressId: "a1" },
    { roomId: "room-2", unitId: "unit-2", developmentId: "dev-2", developmentName: "Segundo", addressId: "a2",
      towerId: "tower-2", floorPlanId: "floor-2", collectionId: "kitchen", collectionRevision: 2 }
  ] }];
  try {
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/api/public-campaigns") return route.fulfill({ json: { ok: true, campaigns } });
      return route.fulfill({ contentType: "text/html", body: '<section id="campaignBrowser"><form><input><button>Buscar</button></form><select data-campaign></select><select data-room></select><p data-address></p><p role="status"></p><a data-viewer hidden></a><a data-config hidden></a></section>' });
    });
    await page.goto(origin + "/campaign-test");
    await page.addScriptTag({ path: path.join(root, "app/core/public-campaign-context.js") });
    await page.evaluate(() => { window.CASA_UI_COPY = { publicPages: { home: { campaignBrowser: {
      campaign: "Campanha", room: "Ambiente", tower: "Torre", floor: "Planta", collection: "Conjunto", unit: "Unidade",
      loading: "Carregando", select: "Selecione", empty: "Vazio", unavailable: "Indisponível"
    } } } }; });
    await page.addScriptTag({ path: path.join(root, "app/landing/campaign-browser.js") });
    await page.getByText("Selecione", { exact: true }).waitFor();
    assert.equal(await page.locator("[data-campaign]").inputValue(), "");
    assert.equal(await page.locator("[data-viewer]").isHidden(), true);
    await page.locator("[data-campaign]").selectOption("campaign-1");
    assert.equal(await page.locator("[data-room]").inputValue(), "");
    assert.equal(await page.locator("[data-config]").isHidden(), true);
    await page.locator("[data-room]").selectOption("1");
    assert.match(await page.locator("[data-room] option:checked").textContent(), /Torre tower-2.*Planta floor-2.*Unidade unit-2.*Conjunto kitchen/);
    assert.match(await page.locator("[data-address]").textContent(), /Rua B.*Campinas/);
    assert.equal(await page.locator("[data-viewer]").getAttribute("href"), "/viewer/?campaignId=campaign-1&roomId=room-2&unitId=unit-2");
  } finally { await page.close(); }
}
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.M2D_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.M2D_CHROMIUM_EXECUTABLE } : {}) });
  try {
    await verifyExplicitCampaignSelection(browser);
    const page = await browser.newPage({ locale: "pt-BR" });
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/campaign-configurator") {
        const offset = Number(url.searchParams.get("offset"));
        return route.fulfill({ json: { ok: true, nextOffset: offset ? null : 1, workspaces: [{
          campaignId: "private-" + offset, campaignName: "Campanha privada " + offset,
          roomId: "room-1", unitId: null, collectionId: "kitchen", collectionRevision: 1
        }] } });
      }
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/api/commercial-clients") {
        assert.equal(url.searchParams.get("q"), "Cliente");
        return route.fulfill({ json: { clients: [{ id: "client-1", name: "Cliente sintético", campaignIds: ["campaign-1"] }], truncated: false } });
      }
      if (url.pathname === "/api/commercial-negotiations") {
        if (route.request().method() === "GET") {
          if (url.searchParams.has("contractId") || url.searchParams.has("saleId")) {
            assert.equal(url.searchParams.get("contractId"), "contract-1");
            assert.equal(url.searchParams.get("saleId"), "sale-1");
            return route.fulfill({ json: { negotiations: [{ id: "neg-1", campaignId: "campaign-1", client: draft.client, state: "issued", contracts: [{ id: "contract-1", issuedAt: "2027-01-01T12:00:00.000Z" }], saleId: "sale-1" }] } });
          }
          return route.fulfill({ json: draft });
        }
        const body = route.request().postDataJSON();
        writes.push(body);
        if (body.action === "issue" && draft.revision === 1) {
          return route.fulfill({ status: 409, json: { error: "configuration_stale" } });
        }
        if (body.action === "revise") {
          assert.equal(body.input.expectedRevision, 1);
          assert.equal(body.input.clientId, "client-1");
          assert.deepEqual(body.input.selection, { campaignId: "campaign-1", roomId: "room-1", unitId: null, collectionId: "kitchen", collectionRevision: 1, state });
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
      if (/^\/commercial\/(commercial|commercial-client|selection-handoff|client-directory|workspace-directory)\.mjs$/.test(url.pathname)) {
        let source = fs.readFileSync(path.join(root, "app", url.pathname), "utf8");
        if (url.pathname.endsWith("/commercial.mjs")) {
          source = source.replace('import { getUser } from "@netlify/identity";', 'const getUser = async () => ({ id: "test-user" });');
        }
        return route.fulfill({ contentType: "text/javascript", body: source });
      }
      return route.fulfill({ status: 200, contentType: "text/plain", body: "" });
    });
    await page.goto(origin + "/commercial/");
    await page.getByRole("button", { name: "Listar configurações disponíveis" }).click();
    const workspaceLink = page.getByRole("link", { name: /Campanha privada 0/ });
    await workspaceLink.waitFor();
    assert.match(await workspaceLink.getAttribute("href"), /campaignId=private-0.*collectionRevision=1/);
    await page.getByRole("button", { name: "Carregar mais configurações" }).click();
    await page.getByRole("link", { name: /Campanha privada 1/ }).waitFor();
    const directories=page.locator(".client-directory");
    assert.equal(await directories.count(),2);
    await page.locator("#editForm .client-directory").getByRole("searchbox", { name: "Buscar cliente por nome ou ID" }).fill("Cliente");
    await page.locator("#editForm .client-directory").getByRole("button", { name: "Buscar clientes" }).click();
    await page.getByRole("button", { name: "Cliente sintético · client-1" }).click();
    assert.equal(await page.locator("#clientId").inputValue(), "client-1");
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
    await page.locator("#listForm .client-directory").getByRole("searchbox", {name:"Buscar cliente por nome ou ID"}).fill("Cliente");
    await page.locator("#listForm .client-directory").getByRole("button", {name:"Buscar clientes"}).click();
    await page.locator("#listForm .client-directory").getByRole("button", {name:"Cliente sintético · client-1"}).click();
    assert.equal(await page.locator("#filterClient").inputValue(),"client-1");
    await page.locator("#filterCampaign").fill("campaign-2");
    assert.equal(await page.locator("#listForm .client-directory").locator("li").count(),0);
    assert.equal(await page.locator("#filterClient").inputValue(),"");
    await page.locator("#filterContract").fill("contract-1");
    await page.locator("#filterSale").fill("sale-1");
    await page.locator("#listForm button:not([type])").click();
    await page.locator("#negotiationList").getByRole("button", { name: /neg-1/ }).waitFor();
    await page.locator("#negotiationList").getByRole("button", { name: "Venda sale-1" }).waitFor();
    console.log("V10_COMMERCIAL_BROWSER_LOCAL_PASS");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
