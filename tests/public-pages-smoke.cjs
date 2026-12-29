"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { createVisualReview } = require("./ci/visual-review.cjs");
const config = require("../app/core/configuration.js");
const adminV5 = require("../app/core/administration-v5.js");
const flow = require("../app/core/flow-model.js");
const defaults = require("../app/data/configurator-settings.js");
const hierarchy = require("../app/data/hierarchy-defaults.js");
const catalog = require("../app/data/catalog-data.js");
const prices = require("../app/data/mock-price-book.js");
const scene = require("../app/data/scene-data.js");
const uiCopy = require("../app/core/ui-copy.js");
const { project } = require("../app/core/public-module-projection.js");
const fixture = adminV5.upgrade(config.createDefaultAdministration(defaults, catalog, prices, scene),
  config, flow, catalog, prices, scene, hierarchy);
const publicFixture = project(fixture, catalog, scene);
const emptyPublicFixture = JSON.parse(JSON.stringify(publicFixture));
emptyPublicFixture.publicState.viewerEntities = Object.fromEntries(
  emptyPublicFixture.modules.map((module) => [module.id, false]));


async function main() {
  const base = process.env.PUBLIC_PAGES_URL;
  assert(base && /^https:\/\//.test(base), "Set PUBLIC_PAGES_URL to a deployed preview origin");
  const target = new URL(base);
  const outputDir = process.argv[2] || "/tmp/public-pages-review";
  const captureReview = process.env.M2D_PUBLIC_CAPTURE_REVIEW === "1";
  if (captureReview) fs.mkdirSync(outputDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const capture = createVisualReview(browser, outputDir, captureReview, "public-deploy-preview");
  try {
    for (const viewport of [
      { name: "desktop", width: 1366, height: 768 },
      { name: "mobile", width: 390, height: 844 }
    ]) {
      const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
      const errors = [];
      page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
      page.on("response", (r) => {
        if (r.status() >= 400 && new URL(r.url()).origin === target.origin) {
          errors.push("HTTP " + r.status() + " " + r.url());
        }
      });

      await page.goto(new URL("/", base).href, { waitUntil: "networkidle" });
      assert.match(await page.title(), /Casa em Módulos/);
      assert.equal(await page.locator("#environmentTrack .environment").count(), 5,
        "landing must render five environments");
      const kitchen = page.locator('[data-environment-id="cozinha"]');
      assert.equal(await kitchen.count(), 1);
      await kitchen.click();
      await page.waitForFunction(() => document.getElementById("featureAction")?.getAttribute("href")?.includes("viewer"));
      const kitchenHref = await page.locator("#featureAction").getAttribute("href");
      assert(kitchenHref && kitchenHref.includes("viewer"), "kitchen card must link to viewer");
      if (captureReview) await capture(page, `landing-${viewport.name}.png`, "Public landing smoke");

      errors.length = 0;
      let releasePublicProjection;
      const publicProjectionReady = new Promise(resolve => { releasePublicProjection = resolve; });
      await page.route("**/api/public-modules", async route => {
        await publicProjectionReady;
        await route.fulfill({ status: 200, contentType: "application/json",
          body: JSON.stringify(publicFixture) });
      });
      await page.goto(new URL("/viewer/?module=module-03", base).href, { waitUntil: "domcontentloaded" });
      assert.equal((await page.locator("#viewerLayout").textContent()).trim(), uiCopy.viewer.state.loading,
        "viewer exposes the canonical loading text while the published request is pending");
      releasePublicProjection();
      await page.waitForLoadState("networkidle");
      const heading = page.locator("#block-overview .overview-title");
      await heading.waitFor({ timeout: 12000 });
      assert.match(await heading.textContent(), /Inferior da pia/);
      const selectedModule = publicFixture.modules.find((module) => module.id === "module-03");
      assert(selectedModule, "the selected Viewer module fixture exists");
      const sceneHeading = page.locator("#block-scene .block-heading h2");
      const sceneInstruction = page.locator("#block-scene .block-heading p");
      const sceneStage = page.locator("#sceneStage");
      assert.equal(await sceneHeading.textContent(), uiCopy.viewer.scene.heading);
      assert.equal(await sceneInstruction.textContent(), uiCopy.viewer.scene.instruction);
      assert.equal(await sceneStage.getAttribute("aria-label"), uiCopy.viewer.scene.accessibleInstruction);
      assert.equal(await page.locator("#sceneStage img.scene-layer").first().getAttribute("alt"), uiCopy.viewer.scene.imageAlt);
      assert.equal(await page.locator("#sceneStage .scene-hotspots").getAttribute("aria-label"), uiCopy.viewer.scene.hotspotsLabel);
      const sceneSelection = page.locator("#sceneSelection");
      assert.equal(await sceneSelection.textContent(), uiCopy.viewer.scene.selected
        .replace("{number}", selectedModule.id.slice(-2))
        .replace("{title}", String(selectedModule.title)));
      const viewDots = page.locator("#block-views .mobile-view-nav button");
      const viewCount = await viewDots.count();
      const viewCounter = page.locator("#block-views .view-counter");
      assert(viewCount >= 3, "viewer exposes its configured technical views");
      assert.equal(await page.locator("[data-view-previous]").getAttribute("aria-label"), uiCopy.viewer.views.previous);
      assert.equal(await page.locator("[data-view-next]").getAttribute("aria-label"), uiCopy.viewer.views.next);
      assert.equal(await viewDots.nth(0).getAttribute("aria-label"), uiCopy.viewer.views.show.replace("{index}", "1"));
      assert.equal((await viewCounter.textContent()).trim(), `1 / ${viewCount}`);
      await page.locator("[data-view-next]").click();
      assert.equal((await viewCounter.textContent()).trim(), `2 / ${viewCount}`);
      assert.equal(await viewDots.nth(1).getAttribute("aria-current"), "true");
      if (await viewDots.nth(2).isVisible()) await viewDots.nth(2).click();
      else await page.locator("[data-view-next]").click();
      assert.equal((await viewCounter.textContent()).trim(), `3 / ${viewCount}`);
      assert.equal(await viewDots.nth(2).getAttribute("aria-label"), uiCopy.viewer.views.show.replace("{index}", "3"));
      await page.locator("[data-view-previous]").click();
      assert.equal((await viewCounter.textContent()).trim(), `2 / ${viewCount}`);
      if (await viewDots.nth(0).isVisible()) await viewDots.nth(0).click();
      else await page.locator("[data-view-previous]").click();
      assert.equal(await page.locator("#sceneStage [data-select-scene-entity]").count(), 7);
      assert((await page.locator("#block-views .technical-view").count()) >= 3);
      assert((await page.locator("#block-details .detail-row").count()) >= 3);
      const sceneImg = page.locator("#sceneStage img.scene-layer").first();
      assert(await sceneImg.evaluate((img) => img.complete && img.naturalWidth > 0),
        "viewer base scene must load");
      await page.locator('#sceneStage [data-select-scene-entity="module-04"]').click();
      assert.match(await heading.textContent(), /Lateral da geladeira/);
      assert.equal(await page.locator('#sceneStage [data-select-scene-entity="module-04"]').getAttribute("aria-pressed"), "true");
      if (captureReview) await capture(page, `viewer-${viewport.name}.png`, "Public viewer smoke");
      assert.deepEqual(errors, [], "viewer errors: " + errors.join(" | "));
      await page.close();
    }
    const emptyViewer = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await emptyViewer.route("**/api/public-modules", route => route.fulfill({
      status: 200, contentType: "application/json", body: JSON.stringify(emptyPublicFixture)
    }));
    await emptyViewer.goto(new URL("/viewer/", base).href, { waitUntil: "domcontentloaded" });
    const emptyState = emptyViewer.locator("#viewerLayout .viewer-empty-state");
    await emptyState.waitFor({ timeout: 12000 });
    assert.equal(await emptyState.getAttribute("role"), "status");
    assert.equal((await emptyState.textContent()).trim(), uiCopy.viewer.state.empty);
    await emptyViewer.close();
    const missingCatalogViewer = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const missingCatalogErrors = [];
    missingCatalogViewer.on("pageerror", error => missingCatalogErrors.push(error.message));
    await missingCatalogViewer.route("**/core/ui-copy.js*", route => route.abort());
    let releaseMissingCatalogProjection;
    const missingCatalogProjectionReady = new Promise(resolve => { releaseMissingCatalogProjection = resolve; });
    await missingCatalogViewer.route("**/api/public-modules", async route => {
      await missingCatalogProjectionReady;
      await route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify(publicFixture) });
    });
    await missingCatalogViewer.goto(new URL("/viewer/", base).href, { waitUntil: "domcontentloaded" });
    assert.equal((await missingCatalogViewer.locator("#viewerLayout").textContent()).trim(),
      "Carregando informações publicadas…", "Viewer keeps its local loading fallback when the catalog cannot load");
    releaseMissingCatalogProjection();
    await missingCatalogViewer.waitForLoadState("networkidle");
    await missingCatalogViewer.locator("#block-overview .overview-title").waitFor({ timeout: 12000 });
    assert.equal(await missingCatalogViewer.locator("#block-scene .block-heading h2").textContent(), "Cena interativa");
    assert.equal(await missingCatalogViewer.locator("#block-scene .block-heading p").textContent(),
      "Clique em um módulo ou use ←/→ e as teclas 1–7.");
    assert.equal(await missingCatalogViewer.locator("#sceneStage").getAttribute("aria-label"),
      "Cena da cozinha. Use as setas para percorrer os módulos ou as teclas de 1 a 7 para selecionar pelo número.");
    assert.equal(await missingCatalogViewer.locator("#sceneStage img.scene-layer").first().getAttribute("alt"), "Composição da cozinha Casa em Módulos");
    assert.equal(await missingCatalogViewer.locator("#sceneStage .scene-hotspots").getAttribute("aria-label"), "Módulos selecionáveis na cena");
    const fallbackSelectedModule = publicFixture.modules[0];
    assert.equal(await missingCatalogViewer.locator("#sceneSelection").textContent(),
      `Selecionado: ${fallbackSelectedModule.id.slice(-2)} · ${fallbackSelectedModule.title}`,
      "Viewer scene selection caption keeps its local copy fallback without the catalog");
    assert.equal(await missingCatalogViewer.locator("[data-view-previous]").getAttribute("aria-label"), "Vista anterior");
    assert.equal(await missingCatalogViewer.locator("[data-view-next]").getAttribute("aria-label"), "Próxima vista");
    assert.equal(await missingCatalogViewer.locator("#block-views .mobile-view-nav button").first().getAttribute("aria-label"), "Mostrar vista 1");
    assert.deepEqual(missingCatalogErrors, [], "missing copy catalog must not break the Viewer: " + missingCatalogErrors.join(" | "));
    await missingCatalogViewer.close();
    // Anonymous users must follow the access contract; the private workspace
    // is not part of the public routing smoke test.
    const configPage = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const configResponse = await configPage.goto(new URL("/config/", base).href,
      { waitUntil: "domcontentloaded", timeout: 20000 });
    assert(configResponse && configResponse.ok(), "anonymous /config/ navigation must resolve to the access page");
    assert.equal(new URL(configPage.url()).pathname, "/access/",
      "anonymous /config/ navigation redirects to the access route");
    assert.match(await configPage.title(), /Acesso ao configurador/i);
    assert.equal(await configPage.locator(".workspace").count(), 0,
      "anonymous access must not render the private workspace");
    assert.equal(await configPage.evaluate(() => Boolean(window.CASA_EM_MODULOS_DEBUG)), false,
      "anonymous access must not initialize private configurator controls");
    assert.match(await configPage.locator("main").textContent(), /Solicite um novo acesso/i,
      "the access page explains that a valid private link is required");
    await configPage.close();
    // CP-PUBLIC-02b: exercise the optional asynchronous public projection
    // in an isolated browser with a fully mocked same-origin endpoint.
    // Never read or modify real production/preview configuration Blobs.
    const approvedProjection = {
      schemaVersion: "PublicModulePresentation2D 0.1",
      modules: [
        { id: "module-07", title: "Nome publicado 07",
          dimensionLabel: "1200 mm", nominalDimensionsMm: { width: 1200, height: 700, depth: 350 },
          benefits: ["Destaque publicado 07"], components: ["Componente 07"], requirements: [] },
        { id: "module-03", title: "Nome publicado 03",
          dimensionLabel: "1200 mm", nominalDimensionsMm: { width: 1200, height: 700, depth: 350 },
          benefits: ["Destaque publicado 03"], components: ["Componente 03"],
          requirements: ["Requisito publicado 03"] }
      ],
      publicState: {
        entities: { "module-07": true, "module-03": true },
        finishId: "base-light",
        availableFinishes: [{ id: "base-light", label: "Branco", color: "#faf9f6",
          textureAsset: "", textureSize: "cover" }]
      }
    };
    const published = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await published.addInitScript(() => {
      window.CASA_PUBLIC_VIEWER_INTEGRATION = { usePublishedApi: true };
    });
    await published.route("**/api/public-modules", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify(approvedProjection) });
    });
    await published.goto(new URL("/viewer/", base).href, { waitUntil: "networkidle" });
    const publishedTitle = published.locator("#block-overview .overview-title");
    await publishedTitle.waitFor({ timeout: 12000 });
    assert.equal(await publishedTitle.textContent(), "Nome publicado 07",
      "default must follow published order, not static catalog");
    assert.equal(await published.locator("#sceneStage [data-select-scene-entity]").count(), 2,
      "unpublished modules must not be selectable");
    assert.equal(await published.locator("#block-overview .overview-highlights li").first().textContent(),
      "Destaque publicado 07", "authored highlights must not be replaced by description");
    await published.locator('#sceneStage [data-select-scene-entity="module-03"]').click();
    assert.equal(await publishedTitle.textContent(), "Nome publicado 03");
    assert.equal(await published.locator("#block-details .detail-row").count(), 2);
    await published.close();

    const unavailable = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await unavailable.addInitScript(() => {
      window.CASA_PUBLIC_VIEWER_INTEGRATION = { usePublishedApi: true };
    });
    await unavailable.route("**/api/public-modules", (route) =>
      route.fulfill({ status: 503, contentType: "application/json",
        body: JSON.stringify({ error: "public_modules_unavailable" }) })
    );
    await unavailable.goto(new URL("/viewer/", base).href, { waitUntil: "networkidle" });
    const alert = unavailable.locator("#viewerLayout [role=alert]");
    await alert.waitFor({ timeout: 12000 });
    assert.equal((await alert.textContent()).trim(), uiCopy.viewer.state.unavailable);
    assert.equal(await unavailable.locator("#block-overview .overview-title").count(), 0,
      "failed public API must not expose static catalog fallback");
    await unavailable.close();

    console.log("public landing/viewer interactive desktop + mobile smoke and mocked public bootstrap: PASS");
  } finally {
    await browser.close();
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
