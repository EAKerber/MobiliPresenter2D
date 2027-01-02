"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../..");
const origin = "http://127.0.0.1:8126";
async function main() {
  const browser = await chromium.launch({ headless: true, ...(process.env.M2D_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.M2D_CHROMIUM_EXECUTABLE } : {}) });
  try {
    const page = await browser.newPage({ locale: "pt-BR" });
    const requests = [];
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/api/public-campaigns") {
        if (!url.searchParams.has("roomId")) return route.fulfill({ json: { ok: true, campaigns: [{
          id: "camp", name: "Campanha", addresses: [], contexts: ["first", "second"].map(collectionId => ({
            roomId: "room", unitId: "unit", collectionId, collectionRevision: 1
          }))
        }] } });
        const selection = Object.fromEntries(url.searchParams);
        requests.push(selection);
        return route.fulfill({ json: { ok: true, campaignId: "camp", roomId: "room", unitId: "unit",
          collectionId: selection.collectionId, collectionRevision: Number(selection.collectionRevision),
          campaignRevision: 1, campaignStatus: "active", sceneId: "kitchen-scene", sceneVersion: 1,
          modules: [{ id: "module-01", status: "available" }] } });
      }
      return route.fulfill({ contentType: "text/html", body: '<section id="campaignBrowser"><form><input><button>Buscar</button></form><select data-campaign></select><select data-room></select><p data-address></p><p role="status"></p><a data-viewer hidden></a><a data-config hidden></a></section>' });
    });
    await page.goto(origin + "/");
    for (const file of ["app/data/scene-data.js", "app/core/campaign-scene-bindings.js", "app/core/public-campaign-context.js"])
      await page.addScriptTag({ path: path.join(root, file) });
    await page.evaluate(() => { window.CASA_UI_COPY = { publicPages: { home: { campaignBrowser: {
      campaign: "Campanha", room: "Ambiente", collection: "Conjunto", loading: "Carregando",
      select: "Selecione", empty: "Vazio", unavailable: "Indisponível"
    } } } }; });
    await page.addScriptTag({ path: path.join(root, "app/landing/campaign-browser.js") });
    await page.locator("[data-campaign] option[value=camp]").waitFor({ state: "attached" });
    await page.locator("[data-campaign]").selectOption("camp");
    for (const [index, collectionId] of ["first", "second"].entries()) {
      await page.locator("[data-room]").selectOption(String(index));
      const href = await page.locator("[data-config]").getAttribute("href");
      assert.equal(href, "/config/?campaignId=camp&roomId=room&unitId=unit&collectionId=" + collectionId + "&collectionRevision=1");
      assert.equal(await page.locator("[data-viewer]").getAttribute("href"), href.replace("/config/", "/viewer/"));
      const loaded = await page.evaluate(async href => {
        const api = window.CasaPublicCampaignContext;
        return api.load(api.selection(new URL(href, location.href).search), window.CASA_EM_MODULOS_SCENE);
      }, href);
      assert.equal(loaded.collectionId, collectionId);
      assert.equal(requests.at(-1).collectionId, collectionId);
    }
    console.log("PUB-03 multiple collections browser PASS");
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
