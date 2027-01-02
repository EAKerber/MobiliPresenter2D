"use strict";
// Browser proof with real context/workspace scripts and synthetic API data.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../..");
const origin = "http://127.0.0.1:8125";

async function main() {
  const browser = await chromium.launch({ headless: true, ...(process.env.M2D_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.M2D_CHROMIUM_EXECUTABLE } : {}) });
  try {
    const page = await browser.newPage();
    const requests = [];
    let invalidRevision = false;
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/api/public-campaigns") {
        const roomId = url.searchParams.get("roomId");
        if (!roomId) return route.fulfill({ json: { ok: true, campaigns: [{ id: "camp", name: "Campanha",
          addresses: [], contexts: [{ roomId: "room-a", unitId: null }, { roomId: "room-b", unitId: "unit-b" }] }] } });
        requests.push(roomId);
        return route.fulfill({ json: { ok: true, campaignId: "camp", roomId,
          unitId: url.searchParams.get("unitId"), campaignRevision: 1, campaignStatus: "active",
          collectionId: "kitchen", collectionRevision: 1, sceneId: "kitchen-scene", sceneVersion: 1,
          modules: [{ id: "module-01", status: "available" }] } });
      }
      if (url.pathname === "/api/campaign-configurator") {
        requests.push(url.searchParams.get("roomId"));
        return route.fulfill({ json: {
        schemaVersion: "CampaignWorkspace 1.2", context: { ok: true, campaignId: url.searchParams.get("campaignId"),
          roomId: url.searchParams.get("roomId"), unitId: url.searchParams.get("unitId"),
          campaignRevision: invalidRevision ? 0 : 1, campaignStatus: "active",
          collectionId: "kitchen", collectionRevision: 1, sceneId: "kitchen-scene", sceneVersion: 1,
          modules: [{ id: "module-01", status: "available" }] },
        objects: { "module-01": { title: "Módulo" } },
        canNegotiate: false, lightingAvailable: false, services: [], dependencies: [], events: [] } }); }
      return route.fulfill({ contentType: "text/html", body: '<html data-campaign-context><body><section id="campaignBrowser"><form><input><button>Buscar</button></form><select data-campaign></select><select data-room></select><p data-address></p><p role="status"></p><a data-viewer hidden></a><a data-config hidden>Configurar</a></section><main class="workspace"></main></body></html>' });
    });
    await page.goto(origin + "/config/?campaignId=camp&roomId=room-a");
    for (const file of ["app/data/scene-data.js", "app/data/catalog-data.js", "app/data/mask-data.js", "app/core/campaign-scene-bindings.js",
      "app/core/public-campaign-context.js"]) await page.addScriptTag({ path: path.join(root, file) });
    // Rendering primitives are substituted; context validation, workspace and browser navigation are real.
    await page.evaluate(() => {
      const scene = window.CASA_EM_MODULOS_SCENE;
      scene.entities; // scene is immutable
      window.CasaModulesCore = {
        createInitialState: () => ({ visibilityByEntity: {}, globalSelections: { serviceIds: [] } }),
        setEntityVisibility: (state, id, value) => { state.visibilityByEntity[id] = value; },
        setGlobalSelection: () => {}
      };
      window.CasaModulesVisibility = { resolveVisibility: () => ({}) };
      window.CasaModulesSceneComponent = { renderLayers: () => {}, renderHotspots: () => {}, updateHotspots: () => {} };
      window.CasaModulesConfiguration = {
        resolveEventState: (_, state) => ({ visibilityByEntity: state.visibilityByEntity, globalSelections: state.globalSelections }),
        requirementsForEntity: () => []
      };
    });
    await page.addScriptTag({ path: path.join(root, "app/config/campaign-workspace.js") });
    await page.evaluate(() => { window.CASA_UI_COPY = { publicPages: { home: { campaignBrowser: {
      campaign: "Campanha", room: "Ambiente", loading: "Carregando", select: "Selecione",
      empty: "Vazio", unavailable: "Indisponível"
    } } } }; });
    await page.addScriptTag({ path: path.join(root, "app/landing/campaign-browser.js") });
    await page.getByRole("heading", { name: "Configuração da campanha" }).waitFor();
    assert.deepEqual(requests, ["room-a"]);
    await page.getByRole("checkbox", { name: "Módulo" }).uncheck();
    assert.equal(await page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }), true, "edited workspace must warn before leaving");
    await page.locator("[data-campaign]").selectOption("camp");
    await page.locator("[data-room]").selectOption("1");
    assert.equal(await page.locator("[data-config]").getAttribute("href"), "/config/?campaignId=camp&roomId=room-b&unitId=unit-b");
    const dialogPromise = page.waitForEvent("dialog");
    const navigation = page.getByRole("link", { name: "Configurar" }).click().catch(() => {});
    const dialog = await dialogPromise;
    assert.equal(dialog.type(), "beforeunload");
    await dialog.dismiss();
    await navigation;
    assert.match(page.url(), /roomId=room-a/);
    const accepted = page.waitForEvent("dialog").then(d => d.accept());
    await page.getByRole("link", { name: "Configurar" }).click();
    await accepted;
    // Reinitialize the real workspace for the second context in the new document.
    for (const file of ["app/data/scene-data.js", "app/data/catalog-data.js", "app/data/mask-data.js", "app/core/campaign-scene-bindings.js",
      "app/core/public-campaign-context.js"]) await page.addScriptTag({ path: path.join(root, file) });
    await page.evaluate(() => {
      window.CasaModulesCore = { createInitialState: () => ({ visibilityByEntity: {}, globalSelections: { serviceIds: [] } }),
        setEntityVisibility: (s, id, v) => { s.visibilityByEntity[id] = v; }, setGlobalSelection: () => {} };
      window.CasaModulesVisibility = { resolveVisibility: () => ({}) };
      window.CasaModulesSceneComponent = { renderLayers: () => {}, renderHotspots: () => {}, updateHotspots: () => {} };
      window.CasaModulesConfiguration = { resolveEventState: (_, s) => s, requirementsForEntity: () => [] };
    });
    await page.addScriptTag({ path: path.join(root, "app/config/campaign-workspace.js") });
    await page.getByText("camp · room-b · unit-b").waitFor();
    assert.deepEqual(requests, ["room-a", "room-b"]);
    invalidRevision = true;
    await page.goto(origin + "/config/?campaignId=camp&roomId=room-a");
    for (const file of ["app/data/scene-data.js", "app/data/catalog-data.js", "app/data/mask-data.js",
      "app/core/campaign-scene-bindings.js", "app/core/public-campaign-context.js",
      "app/config/campaign-workspace.js"]) await page.addScriptTag({ path: path.join(root, file) });
    await page.getByRole("alert").waitFor();
    assert.equal(await page.getByRole("heading", { name: "Configuração da campanha" }).count(), 0,
      "invalid campaign revision must not render a workspace");
    console.log("PUB-05 context and unsaved navigation PASS");
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
