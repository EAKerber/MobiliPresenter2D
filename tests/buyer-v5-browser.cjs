"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const configuration = require("../app/core/configuration.js");
const flow = require("../app/core/flow-model.js");
const administrationV5 = require("../app/core/administration-v5.js");
const settings = require("../app/data/configurator-settings.js");
const hierarchyDefaults = require("../app/data/hierarchy-defaults.js");
const catalog = require("../app/data/catalog-data.js");
const priceBook = require("../app/data/mock-price-book.js");
const scene = require("../app/data/scene-data.js");
const projection = require("../app/core/published-buyer-projection.js");
const pricingContract = require("../app/core/pricing-contract.js");
const defaultPresentationPolicy = require("../app/data/presentation-policy-defaults.js");

const v3 = configuration.normalizeConfiguratorSettings(
  configuration.createDefaultAdministration(settings, catalog, priceBook, scene),
  catalog, priceBook, scene
);
const v5 = administrationV5.upgrade(v3, configuration, flow, catalog, priceBook, scene, hierarchyDefaults);
assert.deepEqual(administrationV5.validate(v5, configuration, catalog, priceBook, scene), []);
function toPublishedBuyerPayload(authored) {
  const converted=authored.schemaVersion===administrationV5.SCHEMA
    ? authored
    : administrationV5.upgrade(authored,configuration,flow,catalog,priceBook,scene,hierarchyDefaults);
  assert.deepEqual(administrationV5.validate(converted,configuration,catalog,priceBook,scene),[]);
  return projection.project(converted,{
    configuration,administrationV5,flow,catalog,priceBook,scene,
    hierarchyDefaults,pricingContract,defaultPresentationPolicy
  });
}

async function main() {
  const output = process.argv[2] || "/tmp/buyer-v5-browser";
  fs.mkdirSync(output, { recursive: true });
  const targetUrl = process.env.FLOW_LAYOUT_URL || "https://mobilipresenter2d.netlify.app/";
  const browser = await chromium.launch({ headless: true });
  const result = {};
  try {
    async function openFixture(name, payload) {
      const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/api/buyer-configuration", async (route) => {
        if (route.request().method() !== "GET") return route.continue();
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(toPublishedBuyerPayload(payload)) });
      });
      let error;
      for (let attempt = 0; attempt < 12; attempt += 1) {
        try {
          await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 15000 });
          await page.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === "validated", null, { timeout: 7000 });
          error = null;
          break;
        } catch (caught) {
          error = caught;
          await page.waitForTimeout(2000);
        }
      }
      if (error) throw error;
      assert.deepEqual(errors, [], name + " should load without JavaScript errors");
      const record = await page.evaluate(() => ({
        schema: window.CASA_NORMALIZED_FLOW?.source?.schemaVersion,
        stages: window.CASA_NORMALIZED_FLOW?.stages?.map((stage) => ({
          id: stage.id,
          groups: stage.groups.map((group) => ({
            id: group.id,
            sections: group.sections.map((section) => ({ id: section.id, itemIds: section.itemIds }))
          }))
        })),
        navigation: [...document.querySelectorAll(".flow-nav [data-step]")].map((node) => node.dataset.step),
        modules: document.querySelectorAll("#moduleList [data-select-entity]").length,
        estimate: document.querySelector("#configurationValue")?.textContent?.trim(),
        errors: window.CASA_EM_MODULOS_DEBUG?.getFlowLayoutErrors() || [],
        policy: window.CASA_EM_MODULOS_DEBUG?.getPresentationPolicy()
      }));
    if (name === "v5") {
      await page.locator('.flow-nav [data-step="finishes"]').click();
      for (const selector of ["#finishSwatches [data-finish-id]", "#handleOptions [data-handle-id]", "#stonePackageOptions [data-stone-package-id]"]) {
        const choice = page.locator(selector).first();
        await choice.focus();
        await page.keyboard.press("Space");
        assert.equal(await choice.evaluate(element => document.activeElement === element), true,
          selector + " keeps keyboard focus after selection");
      }
      await page.locator('.flow-nav [data-step="services"]').click();
      const service = page.locator("#servicesChecklist [data-global-service-id]:enabled").first();
      await service.focus();
      await page.keyboard.press("Space");
      assert.equal(await service.evaluate(element => document.activeElement === element), true,
        "service keeps keyboard focus after selection");
      await page.locator('.flow-nav [data-step="modules"]').click();
      const module = catalog.modules[0];
      await page.locator('#moduleList [data-select-entity="' + module.entityId + '"]').click();
      const detail = page.locator("#moduleDetail");
      const copy = await page.evaluate(() => window.CASA_UI_COPY.configurator.moduleDetail);
      assert.equal(await page.locator("#viewerHint").textContent(), copy.selected.replace("{title}", module.title));
      assert.equal(await detail.locator(".module-detail__close").getAttribute("aria-label"), copy.close);
      assert.equal(await detail.locator(".module-detail__price > span").textContent(), copy.priceLabel);
      for (const label of [copy.nominalDimensions, copy.highlights, copy.includedComponents]) {
        assert.equal(await detail.getByRole("heading", { name: label, exact: true }).count(), 1);
      }
      const selection = detail.locator("[data-detail-visibility]");
      const selectionLabel = await selection.getAttribute("aria-label");
      assert.ok(selectionLabel.startsWith((await selection.isChecked()) ? copy.deselectAria.split(" {label}")[0] : copy.selectAria.split(" {label}")[0]));
      const initiallySelected = await selection.isChecked();
      await selection.focus();
      await selection.press("Space");
      assert.equal(await selection.isChecked(), !initiallySelected, "focused checkbox owns Space");
      await selection.press("Space");
      assert.equal(await selection.isChecked(), initiallySelected);
      const next = detail.locator('[data-navigate-module="1"]');
      assert.ok((await next.getAttribute("aria-label")).startsWith(copy.openNext.split("{title}")[0]));
      const views = await page.evaluate(() => window.CASA_UI_COPY.configurator.moduleViews);
      const carousel = detail.locator(".module-detail__carousel");
      assert.equal(await carousel.getAttribute("aria-label"), views.region);
      assert.equal(await carousel.getByRole("heading", { name: views.heading, exact: true }).count(), 1);
      const collapse = carousel.locator("[data-toggle-detail-views]");
      await collapse.click();
      assert.equal(await collapse.getAttribute("aria-label"), views.expand);
      await collapse.click();
      assert.equal(await collapse.getAttribute("aria-label"), views.collapse);
      assert.ok(await carousel.locator(".module-detail__carousel-dot").count() >= 4);
      const secondView = carousel.locator(".module-detail__carousel-dot").nth(1);
      await secondView.focus();
      await secondView.press("ArrowRight");
      assert.equal(await secondView.evaluate(node => document.activeElement === node), true);
      await secondView.press("Enter");
      await page.waitForFunction(() => document.querySelectorAll("#moduleDetail .module-detail__carousel-dot")[1]?.getAttribute("aria-current") === "true");
      await page.evaluate(() => {
        document.querySelectorAll("#moduleDetail .module-detail__carousel-dot")[0].click();
        document.querySelector("#moduleDetail [data-close-module-detail]").click();
        document.querySelector('#moduleList [data-select-entity="module-01"]').click();
      });
      await page.waitForTimeout(250);
      await detail.locator(".module-detail__close").click();
      await page.locator('#moduleList [data-select-entity="module-01"]').click();
      assert.equal(await detail.locator(".module-detail__carousel-dot").nth(1).getAttribute("aria-current"), "true", "disposed transitions cannot change the reopened carousel");
      console.log("M2D_BUYER_MODULE_VIEWS_CATALOG PASS");
      await detail.locator(".module-detail__close").click();
      assert.equal(await page.locator("#viewerHint").textContent(), copy.emptyScene);
      const copyState = await page.evaluate(() => ({ selection: window.CASA_UI_COPY.configurator.selectionState, summary: window.CASA_UI_COPY.configurator.summary }));
      const statuses = await page.locator(".module-card__status").allTextContents();
      assert.ok(statuses.length > 0 && statuses.every(text => [copyState.selection.blocked, copyState.selection.included, copyState.selection.excluded].includes(text)));
      const summaryStep = page.locator('.flow-nav [data-step="summary"]');
      await summaryStep.click();
      assert.equal(await page.locator("#summaryContent .summary-note").textContent(), copyState.summary.note);
      assert.equal(await page.locator("#summaryContent .price-state__breakdown dt").first().textContent(), copyState.summary.modules);
      await page.locator('.flow-nav [data-step="modules"]').click();
      console.log("M2D_BUYER_SELECTION_SUMMARY_CATALOG PASS");
      await page.locator('.flow-nav [data-step="finishes"]').click();
      const paidHandle = page.locator("#handleOptions [data-handle-id]").nth(1);
      await paidHandle.click();
      await page.locator('.flow-nav [data-step="modules"]').click();
      const card = page.locator('#moduleList [data-select-entity="' + module.entityId + '"]');
      await card.click();
      const breakdown = detail.locator(".module-detail__price-breakdown");
      const breakdownCopy = await page.evaluate(() => window.CASA_UI_COPY.configurator.moduleDetail);
      const terms = await breakdown.locator("dt").allTextContents();
      assert.ok(terms.includes(breakdownCopy.priceModule) && terms.includes(breakdownCopy.priceHandle));
      const rows = breakdown.locator("div");
      const handleRow = rows.filter({ has: page.getByText(breakdownCopy.priceHandle, { exact: true }) });
      const note = await handleRow.locator("small").textContent();
      const amounts = note.match(/R\$\s*[\d.]+,\d{2}/g) || [];
      assert.equal(amounts.length, catalog.modules[0].commercial.handleFrontCount);
      const expectedAllocation = breakdownCopy.priceAllocation.replace("{count}", String(amounts.length)).replace("{amounts}", amounts.join(" · "));
      assert.ok(note.endsWith(expectedAllocation), "module price allocation uses the catalog template");
      assert.equal(await rows.filter({ has: page.getByText(breakdownCopy.priceModule, { exact: true }) }).locator("small").textContent(), breakdownCopy.priceBase);
      await detail.locator(".module-detail__close").click();
      await page.locator('.flow-nav [data-step="finishes"]').click();
      const swatches = page.locator("#finishSwatches [data-finish-id]");
      const finishCopy = await page.evaluate(() => window.CASA_UI_COPY.configurator.finishSwatches);
      assert.ok(await swatches.count() >= 2);
      for (const swatch of [swatches.nth(0), swatches.nth(1)]) {
        const id = await swatch.getAttribute("data-finish-id");
        const finish = catalog.options.finishes.find(item => item.id === id);
        assert.ok(finish);
        await swatch.click();
        assert.equal(await page.locator("#configurationAnnouncement").textContent(), finishCopy.globalStatus.replace("{finish}", finish.publicLabel));
        assert.equal(await swatch.getAttribute("aria-pressed"), "true");
      }
      console.log("M2D_BUYER_PRICE_BREAKDOWN_CATALOG PASS");
      console.log("M2D_BUYER_MODULE_DETAIL_CATALOG PASS");
    }
      result[name] = record;
      await page.close();
      return record;
    }

    const old = await openFixture("v3", v3);
    const current = await openFixture("v5", v5);
    // History restoration must revalidate access before showing cached prices.
    const historyPage = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    let releaseHistory, requestHistory;
    let denied = false, hold = false;
    await historyPage.route("**/api/buyer-configuration", async route => {
      if (hold) {
        requestHistory();
        await new Promise(resolve => { releaseHistory = resolve; });
      }
      await route.fulfill(denied ? { status: 401, body: "Unauthorized" }
        : { status: 200, contentType: "application/json", body: JSON.stringify(toPublishedBuyerPayload(v5)) });
    });
    await historyPage.goto(targetUrl, { waitUntil: "domcontentloaded" });
    await historyPage.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === "validated");
    const toggle = historyPage.locator('#moduleList [data-module-toggle="module-01"]');
    const previous = await toggle.isChecked();
    await toggle.click();
    assert.equal(await toggle.isChecked(), !previous);
    const before = await historyPage.evaluate(() => structuredClone(window.CASA_EM_MODULOS_DEBUG.getState()));
    hold = true;
    const received = new Promise(resolve => { requestHistory = resolve; });
    await historyPage.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    });
    await received;
    assert.equal(await historyPage.locator(".workspace").isVisible(), false);
    hold = false;
    releaseHistory();
    await historyPage.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === "validated");
    assert.deepEqual(await historyPage.evaluate(() => window.CASA_EM_MODULOS_DEBUG.getState()), before);
    assert.equal(await historyPage.locator(".workspace").isVisible(), true);
    denied = true;
    await historyPage.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    });
    await historyPage.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === "invalid");
    assert.equal(await historyPage.locator(".workspace").isVisible(), false);
    assert.equal(await historyPage.locator(".published-config-error[role=alert]").isVisible(), true);
    await historyPage.close();
    result.historyRevalidation = "PASS";
    assert.equal(old.schema, administrationV5.SCHEMA, "V3 authoring is upgraded to V5 before buyer runtime");
    assert.equal(current.schema, administrationV5.SCHEMA, "V5 authoring remains V5");
    assert.deepEqual(current.navigation, old.navigation, "same published semantics preserve navigation");
    assert.deepEqual(current.stages, old.stages, "same published semantics preserve stage/group/section/item hierarchy");
    assert.equal(current.modules, old.modules, "same seven canonical module controls");
    assert.equal(current.estimate, old.estimate, "default buyer estimate must not change under pure v5 migration");
    assert.deepEqual(current.errors, [], "v5 runtime binds all sections without fallback");
    assert.deepEqual(current.policy, v5.presentationPolicy, "authored v5 policy must control buyer presentation");

    // Server publication is authoritative: malformed V5 must return 422 and
    // buyer UI MUST fail closed rather than render a fallback authoring payload.
    const bad = structuredClone(v5);
    bad.presentationPolicy = null;
    assert.notDeepEqual(administrationV5.validate(bad,configuration,catalog,priceBook,scene),[],
      "the negative fixture must actually violate the V5 contract");
    const negativePage = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    await negativePage.route("**/api/buyer-configuration", async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      await route.fulfill({ status: 422, contentType: "application/json", body: JSON.stringify({error:"invalid_published_configuration"}) });
    });
    await negativePage.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 15000 });
    await negativePage.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === "invalid", null, { timeout: 12000 });
    assert.equal(await negativePage.locator(".published-config-error[role=alert]").isVisible(), true,
      "invalid v5 must surface accessible error");
    assert.equal(await negativePage.locator(".workspace").isVisible(), false,
      "invalid v5 must never leave plausible default buyer controls visible");
    result.invalidV5 = "fail_closed";
    await negativePage.close();

    fs.writeFileSync(path.join(output, "result.json"), JSON.stringify({ targetUrl, ...result }, null, 2));
    console.log("buyer published v3/v5 browser: PASS");
  } finally {
    await browser.close();
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
