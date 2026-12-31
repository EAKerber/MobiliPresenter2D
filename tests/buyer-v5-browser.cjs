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
    if (["127.0.0.1", "localhost", "[::1]"].includes(new URL(targetUrl).hostname)) {
      result.startupDependencies = [];
      for (const [dependency, replacement] of [
        ["data/catalog-data.js", ""],
        ["core/validation.js", ""],
        ["core/scene-state-signature.js", ""],
        ["data/scene-data.js", "window.CASA_EM_MODULOS_SCENE = {};"]
      ]) {
        const page = await browser.newPage();
        let buyerRequests = 0;
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.route("**/" + dependency + "*", route =>
          route.fulfill({ status: 200, contentType: "application/javascript", body: replacement }));
        await page.route("**/api/buyer-configuration", route => {
          buyerRequests++;
          return route.abort();
        });
        await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
        await page.locator(".published-config-error [role=alert]").waitFor();
        assert.equal(await page.locator(".workspace").isHidden(), true);
        assert.equal(await page.locator(".workspace").evaluate(node => node.inert), true);
        assert.equal(await page.evaluate(() => document.documentElement.dataset.publishedConfigurationStatus), "invalid");
        assert.equal(buyerRequests, 0, "missing runtime must not request published data");
        assert.deepEqual(errors, [], "missing runtime must be handled without an uncaught exception");
        result.startupDependencies.push(dependency);
        await page.close();
      }
    }
    async function openFixture(name, payload, inspect = null) {
      const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
      const errors = [];
      let blockedLegacyRequests = 0;
      await page.route("**/core/fingerprint.js*", route => {
        blockedLegacyRequests++;
        return route.abort();
      });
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
      assert.equal(blockedLegacyRequests, 0, "startup must not depend on the ad-blocked legacy resource name");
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
      if (inspect) record.rules = await inspect(page);
      result[name] = record;
      await page.close();
      return record;
    }

    // A moved module retains its event contract in an Admin-authored custom stage.
    const customEvent = structuredClone(v5);
    customEvent.events.push({ id: "custom-stage-enabled", triggerId: "move-stone", when: "enabled",
      action: "set-enabled", targetId: "module-02", enabled: true });
    customEvent.initialState.entities["module-02"] = false;
    customEvent.initialState.services = customEvent.initialState.services.filter(id => id !== "move-stone");
    const modulesStage = customEvent.stages.find(stage => stage.kind === "modules");
    const moduleSection = modulesStage.groups[0].sections[0];
    moduleSection.itemIds = moduleSection.itemIds.filter(id => id !== "module-02");
    customEvent.stages.push({
      id: "custom-event", kind: "custom", label: "Itens do evento", enabled: true,
      groups: [{ id: "event-group", label: "Evento", columnSpan: modulesStage.groups[0].columnSpan,
        sections: [{ id: "event-items", label: "Itens", behavior: "toggle", component: "toggle-list", itemIds: ["module-02"] }] }]
    });
    await openFixture("customStageEvent", customEvent, async page => {
      const go = async id => page.locator('.flow-nav [data-step="' + id + '"]').click();
      const trigger = page.locator('[data-global-service-id="move-stone"]');
      const target = page.locator('[data-custom-stage-item="module-02"]');
      await go("services");
      await trigger.check();
      await go("custom-event");
      assert.equal(await target.isChecked(), true, "custom stage reflects event-adjusted selection");
      assert.equal(await target.isDisabled(), true, "custom stage prevents editing an event-controlled item");
      assert.equal(await target.getAttribute("aria-description"),
        "Controlado por um evento da configuração.", "custom stage exposes the event reason");
      await go("services");
      await trigger.uncheck();
      await go("custom-event");
      assert.equal(await target.isChecked(), false, "custom stage restores the authored selection");
      assert.equal(await target.isDisabled(), false, "custom stage restores editing");
      assert.equal(await target.getAttribute("aria-description"), null, "custom stage clears stale feedback");
      await target.check();
      assert.equal(await target.isChecked(), true, "custom stage remains editable after release");
      return { target: "module-02", eventAppliedAndReleased: true, directEdit: true };
    });

    const old = await openFixture("v3", v3);
    await openFixture("v5-carousel-lifecycle", v5, async page => {
      const card = page.locator('#moduleList [data-select-entity="module-01"]');
      const close = page.locator("#moduleDetail [data-close-module-detail]");
      await card.click();
      await page.evaluate(() => {
        document.querySelectorAll("#moduleDetail .module-detail__carousel-dot")[1].click();
        document.querySelector("#moduleDetail [data-close-module-detail]").click();
        document.querySelector('#moduleList [data-select-entity="module-01"]').click();
      });
      await page.waitForTimeout(250);
      await close.click();
      await card.click();
      assert.equal(await page.locator("#moduleDetail .module-detail__carousel-dot").first().getAttribute("aria-current"), "true",
        "a disposed carousel cannot change the reopened module's remembered view");
      return true;
    });
    await openFixture("v5-history-revalidation", v5, async page => {
      const toggle = page.locator('#moduleList [data-module-toggle="module-01"]');
      const wasChecked = await toggle.isChecked();
      await toggle.click();
      assert.equal(await toggle.isChecked(), !wasChecked, "fixture changes a local choice");
      const before = await page.evaluate(() => structuredClone(window.CASA_EM_MODULOS_DEBUG.getState()));
      let release;
      let received;
      const requested = new Promise(resolve => { received = resolve; });
      const gate = new Promise(resolve => { release = resolve; });
      let denied = false;
      await page.route("**/api/buyer-configuration", async route => {
        received();
        await gate;
        await route.fulfill(denied
          ? { status: 401, body: "Unauthorized" }
          : { status: 200, contentType: "application/json", body: JSON.stringify(toPublishedBuyerPayload(v5)) });
      });
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
      assert.equal(await page.locator(".workspace").isVisible(), false, "cached Buyer is hidden immediately");
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
      await requested;
      assert.equal(await page.locator(".workspace").isVisible(), false, "pending authorization cannot reveal cached prices");
      release();
      await page.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === "validated");
      assert.equal(await page.locator(".workspace").isVisible(), true);
      assert.deepEqual(await page.evaluate(() => window.CASA_EM_MODULOS_DEBUG.getState()), before, "valid restoration preserves local choices");
      denied = true;
      await page.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
        window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      });
      await page.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === "invalid");
      assert.equal(await page.locator(".workspace").isVisible(), false, "revoked access never reveals cached configuration");
      assert.equal(await page.locator(".published-config-error [role=alert]").isVisible(), true);
      return true;
    });
    {
      const page = await browser.newPage();
      let requests = 0, firstReceived, secondReceived, releaseFirst, releaseSecond, firstSettled;
      const first = new Promise(resolve => { firstReceived = resolve; });
      const second = new Promise(resolve => { secondReceived = resolve; });
      const firstGate = new Promise(resolve => { releaseFirst = resolve; });
      const secondGate = new Promise(resolve => { releaseSecond = resolve; });
      const settled = new Promise(resolve => { firstSettled = resolve; });
      await page.route("**/api/buyer-configuration", async route => {
        if (++requests === 1) {
          firstReceived();
          await firstGate;
          try { await route.fulfill({ status: 503, body: "unavailable" }); }
          catch (error) { if (!route.request().failure()) throw error; }
          finally { firstSettled(); }
          return;
        }
        secondReceived();
        await secondGate;
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(toPublishedBuyerPayload(v5)) });
      });
      await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
      await first;
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
      assert.equal(await page.locator(".published-config-status").count(), 0, "pagehide clears the cancelled announcement");
      assert.equal(await page.locator(".workspace").isHidden(), true);
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
      await second;
      releaseFirst();
      await settled;
      assert.equal(await page.locator(".published-config-status").count(), 1, "the cancelled request cannot clear the new announcement");
      assert.equal(await page.locator(".published-config-error").count(), 0, "a stale failure cannot replace the new request");
      releaseSecond();
      await page.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === "validated");
      assert.equal(await page.locator(".workspace").isVisible(), true);
      assert.equal(await page.locator(".published-config-status").count(), 0);
      assert.equal(requests, 2);
      await page.close();
    }
    {
      const page = await browser.newPage();
      await page.addInitScript(() => {
        window.loadingAnnouncements = [];
        new MutationObserver(records => {
          for (const record of records) {
            for (const node of record.addedNodes) {
              if (node.nodeType === 1 && node.matches(".published-config-status")) {
                window.loadingAnnouncements.push(node.textContent);
              }
            }
            if (record.target.nodeType === 1 && record.target.matches(".published-config-status")) {
              window.loadingAnnouncements.push(record.target.textContent);
            }
          }
        }).observe(document, { childList: true, subtree: true });
      });
      let releaseInitial, releaseRetry, requests = 0;
      const initial = new Promise(resolve => { releaseInitial = resolve; });
      const retryResponse = new Promise(resolve => { releaseRetry = resolve; });
      await page.route("**/api/buyer-configuration", async route => {
        requests++;
        if (requests === 1) {
          await initial;
          return route.fulfill({ status: 503, body: "unavailable" });
        }
        await retryResponse;
        return route.fulfill({ status: 503, contentType: "application/json",
          body: JSON.stringify({ error: "published_configuration_invalid" }) });
      });
      await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
      const status = page.locator(".published-config-status");
      await status.waitFor();
      assert.equal(await status.getAttribute("role"), "status");
      await page.waitForFunction(() => window.loadingAnnouncements.includes("Verificando a configuração publicada…"));
      assert.equal(await status.textContent(), "Verificando a configuração publicada…");
      assert.equal(await page.evaluate(() => window.loadingAnnouncements[0]), "", "live region exists before its announcement");
      assert.equal(await page.locator(".workspace").isHidden(), true);
      releaseInitial();
      const retry = page.getByRole("button", { name: "Tentar novamente" });
      await retry.waitFor();
      assert.equal(await status.count(), 0);
      await retry.focus();
      await retry.press("Enter");
      await status.waitFor();
      assert.equal(await retry.getAttribute("aria-disabled"), "true");
      await retry.press("Enter");
      releaseRetry();
      const alert = page.locator(".published-config-error [role=alert]");
      await alert.waitFor();
      await page.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === "invalid");
      assert.equal(await status.count(), 0);
      assert.equal(await retry.count(), 0);
      assert.equal(await alert.evaluate(node => node === document.activeElement), true);
      assert.equal(requests, 2, "a pending retry cannot be submitted twice");
      await page.close();
    }
    for (const failure of [
      { status: 503, error: "published_configuration_invalid" },
      { status: 401, error: "unauthorized" },
      { status: 403, error: "forbidden" }
    ]) {
      const page = await browser.newPage();
      await page.route("**/api/buyer-configuration", route => route.fulfill({
        status: failure.status, contentType: "application/json", body: JSON.stringify({ error: failure.error })
      }));
      await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
      await page.locator(".published-config-error [role=alert]").waitFor();
      assert.equal(await page.locator(".workspace").isHidden(), true);
      assert.equal(await page.getByRole("button", { name: "Tentar novamente" }).count(), 0,
        "invalid publication and denied access cannot be repaired by retrying");
      await page.close();
    }
    {
      const page = await browser.newPage();
      let requests = 0;
      await page.route("**/api/buyer-configuration", async route => {
        requests++;
        if (requests < 3) return route.fulfill({ status: 503, body: "unavailable" });
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(toPublishedBuyerPayload(v5)) });
      });
      await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
      const retry = page.getByRole("button", { name: "Tentar novamente" });
      await retry.waitFor();
      assert.equal(await page.locator(".workspace").isVisible(), false);
      await retry.focus();
      await retry.press("Enter");
      await page.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === "invalid");
      assert.equal(await retry.evaluate(node => node === document.activeElement), true, "failed retry retains focus");
      await retry.press("Enter");
      await page.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === "validated");
      assert.equal(requests, 3);
      assert.equal(await page.locator(".workspace").isVisible(), true);
      assert.equal(await page.locator(".workspace").evaluate(node => node === document.activeElement), true);
      assert.equal(await page.locator(".published-config-error").count(), 0);
      await page.close();
      result.configurationRetry = "PASS";
    }
    const current = await openFixture("v5", v5, async page => {
      const controlsCopy = await page.evaluate(() => window.CASA_UI_COPY.configurator);
      const firstModule = catalog.modules[0];
      const card = page.locator('#moduleList [data-select-entity="' + firstModule.entityId + '"]');
      const toggle = page.locator('#moduleList [data-module-toggle="' + firstModule.entityId + '"]');
      assert.equal(await card.getAttribute("aria-label"), controlsCopy.controls.inspect.replace("{title}", firstModule.title));
      assert.equal(await toggle.getAttribute("aria-label"), controlsCopy.controls.include.replace("{title}", firstModule.title));
      const stages = await page.evaluate(() => window.CASA_NORMALIZED_FLOW.stages.filter(stage => stage.enabled).map(stage => stage.label));
      assert.equal(await page.locator("#nextStepButton").textContent(), controlsCopy.navigation.continue.replace("{stage}", stages[1].toLocaleLowerCase("pt-BR")));
      assert.equal(await page.locator("#configurationValue small").textContent(), controlsCopy.valueState.estimate);
      assert.equal(await page.getByRole("button", { name: "Recomeçar", exact: true }).count(), 1);
      assert.equal(await page.locator("#restoreButton .button__wide-label").textContent(), "Recomeçar");
      let resetMessage;
      page.once("dialog", async dialog => { resetMessage = dialog.message(); await dialog.dismiss(); });
      await page.locator("#restoreButton").click();
      assert.equal(resetMessage, controlsCopy.feedback.reset);
      const module = catalog.modules[0];
      await card.focus();
      await card.press("Enter");
      await page.waitForFunction(() => document.activeElement?.matches("[data-close-module-detail]"));
      assert.equal(await card.getAttribute("aria-expanded"), "true");
      assert.equal(await card.getAttribute("aria-controls"), "moduleDetail");
      assert.equal(await page.locator("#configurationAnnouncement").getAttribute("aria-live"), "polite");
      assert.equal(await page.locator("#configurationAnnouncement").textContent(), controlsCopy.feedback.detailOpened
        .replace("{reference}", module.referenceLabel).replace("{title}", module.title));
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
      assert.equal(await selection.isChecked(), !initiallySelected);
      assert.equal(await selection.evaluate(node => node === document.activeElement), true, "detail selection retains keyboard focus after rebuilding");
      await selection.press("Space");
      assert.equal(await selection.isChecked(), initiallySelected);
      assert.equal(await selection.evaluate(node => node === document.activeElement), true, "repeated detail selection retains keyboard focus");
      const next = detail.locator('[data-navigate-module="1"]');
      assert.ok((await next.getAttribute("aria-label")).startsWith(copy.openNext.split("{title}")[0]));
      const views = await page.evaluate(() => window.CASA_UI_COPY.configurator.moduleViews);
      const carousel = detail.locator(".module-detail__carousel");
      assert.equal(await carousel.getAttribute("aria-label"), views.region);
      assert.equal(await carousel.getByRole("heading", { name: views.heading, exact: true }).count(), 1);
      const collapse = carousel.locator("[data-toggle-detail-views]");
      await collapse.focus();
      await collapse.press("Enter");
      assert.equal(await collapse.getAttribute("aria-label"), views.expand);
      assert.equal(await collapse.getAttribute("aria-expanded"), "false");
      await collapse.press("Space");
      await page.waitForFunction(() => document.querySelector("[data-toggle-detail-views]")?.getAttribute("aria-expanded") === "true");
      assert.equal(await collapse.getAttribute("aria-label"), views.collapse);
      assert.equal(await collapse.getAttribute("aria-expanded"), "true");
      assert.ok(await carousel.locator(".module-detail__carousel-dot").count() >= 4);
      // Preserve the compact indicators while keeping each pointer target usable.
      for (const width of [320, 390, 1366]) {
        await page.setViewportSize({ width, height: 900 });
        const targets = await carousel.locator(".module-detail__carousel-navigation").evaluate(navigation => {
          const bounds = navigation.getBoundingClientRect();
          const buttons = [...navigation.querySelectorAll("button")].map(button => {
            const rect = button.getBoundingClientRect();
            return { x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom,
              width: rect.width, height: rect.height };
          });
          return { bounds: { x: bounds.x, y: bounds.y, right: bounds.right, bottom: bounds.bottom }, buttons };
        });
        for (const [index, button] of targets.buttons.entries()) {
          assert(button.width >= 24 && button.height >= 24, "carousel target at " + width);
          assert(button.x >= targets.bounds.x - 1 && button.right <= targets.bounds.right + 1 &&
            button.y >= targets.bounds.y - 1 && button.bottom <= targets.bounds.bottom + 1,
            "carousel target stays inside navigation at " + width);
          for (const other of targets.buttons.slice(index + 1)) {
            assert(button.right <= other.x || other.right <= button.x ||
              button.bottom <= other.y || other.bottom <= button.y, "carousel targets do not overlap at " + width);
          }
        }
      }
      await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
      const forcedIndicator = await carousel.locator(".module-detail__carousel-dot").first().evaluate(button => {
        const indicator = getComputedStyle(button, "::before");
        return { forced: matchMedia("(forced-colors: active)").matches,
          border: indicator.borderTopStyle, transition: parseFloat(indicator.transitionDuration) };
      });
      assert.equal(forcedIndicator.forced, true);
      assert.equal(forcedIndicator.border, "solid");
      assert(forcedIndicator.transition <= 0.001, "reduced motion removes the indicator transition");
      await page.emulateMedia({ forcedColors: "none", reducedMotion: "no-preference" });
      const secondView = carousel.locator(".module-detail__carousel-dot").nth(1);
      await secondView.focus();
      await secondView.press("ArrowRight");
      assert.equal(await detail.locator(".module-detail__header h3").textContent(), module.title);
      assert.equal(await secondView.evaluate(node => document.activeElement === node), true);
      await secondView.press("Enter");
      await page.waitForFunction(() => document.querySelectorAll(".module-detail__carousel-dot")[1]?.getAttribute("aria-current") === "true");
      assert.equal(await secondView.getAttribute("aria-current"), "true");
      console.log("M2D_BUYER_MODULE_VIEWS_CATALOG PASS");
      await detail.locator(".module-detail__close").focus();
      await detail.locator(".module-detail__close").press("Enter");
      await page.waitForFunction((id) => document.activeElement?.getAttribute("data-select-entity") === id, module.entityId);
      assert.equal(await card.getAttribute("aria-expanded"), "false");
      assert.equal(await page.locator("#viewerHint").textContent(), copy.emptyScene);
      assert.equal(await page.locator("#configurationAnnouncement").textContent(), controlsCopy.feedback.detailClosed);
      const copyState = await page.evaluate(() => ({ selection: window.CASA_UI_COPY.configurator.selectionState, summary: window.CASA_UI_COPY.configurator.summary }));
      const statuses = await page.locator(".module-card__status").allTextContents();
      assert.ok(statuses.length > 0 && statuses.every(text => [copyState.selection.blocked, copyState.selection.included, copyState.selection.excluded].includes(text)));
      const summaryStep = page.locator('.flow-nav [data-step="summary"]');
      await summaryStep.click();
      assert.equal(await page.locator("#nextStepButton").textContent(), controlsCopy.navigation.edit.replace("{stage}", stages[0].toLocaleLowerCase("pt-BR")));
      assert.equal(await page.locator("#summaryContent .summary-note").textContent(), copyState.summary.note);
      assert.equal(await page.locator("#summaryContent .price-state__breakdown dt").first().textContent(), copyState.summary.modules);
      await page.locator('.flow-nav [data-step="modules"]').click();
      await page.locator('.flow-nav [data-step="finishes"]').click();
      const paidHandle = page.locator("#handleOptions [data-handle-id]").nth(1);
      await paidHandle.click();
      await page.locator('.flow-nav [data-step="modules"]').click();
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
      assert.ok(await swatches.count() >= 2, "global finish feedback has two distinct choices");
      for (const swatch of [swatches.nth(0), swatches.nth(1)]) {
        const id = await swatch.getAttribute("data-finish-id");
        const finish = catalog.options.finishes.find(item => item.id === id);
        assert.ok(finish);
        await swatch.click();
        assert.equal(await page.locator("#configurationAnnouncement").textContent(),
          controlsCopy.finishSwatches.globalStatus.replace("{finish}", finish.publicLabel),
          "global finish announcement identifies the selected catalog finish");
        assert.equal(await swatch.getAttribute("aria-pressed"), "true");
      }
      console.log("M2D_BUYER_PRICE_BREAKDOWN_CATALOG PASS");
      console.log("M2D_BUYER_CONTROLS_FEEDBACK_CATALOG PASS");
      console.log("M2D_BUYER_SELECTION_SUMMARY_CATALOG PASS");
      console.log("M2D_BUYER_MODULE_DETAIL_CATALOG PASS");
      return true;
    });
    assert.equal(old.schema, administrationV5.SCHEMA, "V3 authoring is upgraded to V5 before buyer runtime");
    assert.equal(current.schema, administrationV5.SCHEMA, "V5 authoring remains V5");
    assert.deepEqual(current.navigation, old.navigation, "same published semantics preserve navigation");
    assert.deepEqual(current.stages, old.stages, "same published semantics preserve stage/group/section/item hierarchy");
    assert.equal(current.modules, old.modules, "same seven canonical module controls");
    assert.equal(current.estimate, old.estimate, "default buyer estimate must not change under pure v5 migration");
    assert.deepEqual(current.errors, [], "v5 runtime binds all sections without fallback");
    assert.deepEqual(current.policy, v5.presentationPolicy, "authored v5 policy must control buyer presentation");

    const adminAuthoredHierarchyPath = process.env.ADMIN_AUTHORED_V5_HIERARCHY_FIXTURE;
    if (adminAuthoredHierarchyPath) {
      const authoredHierarchy = JSON.parse(fs.readFileSync(adminAuthoredHierarchyPath, "utf8"));
      assert.equal(authoredHierarchy.schemaVersion, administrationV5.SCHEMA);
      assert.deepEqual(administrationV5.validate(authoredHierarchy, configuration, catalog, priceBook, scene), []);
      const sourceFinishes = authoredHierarchy.stages.find((stage) => stage.id === "finishes");
      assert.deepEqual(sourceFinishes.groups.map((group) => group.id), ["stone", "cabinet-finishes"],
        "Admin readback fixture preserves the saved destination group order");
      assert.deepEqual(sourceFinishes.groups[0].sections.map((section) => section.id), ["stone-packages", "stone-skirting", "handles"],
        "Admin readback fixture preserves the transferred section under the destination group");
      assert.deepEqual(sourceFinishes.groups[0].sections[2].itemIds, ["handles-all"],
        "Admin readback fixture keeps the transferred section's exact item ownership");

      const authoredHierarchyBuyer = await openFixture("adminAuthoredHierarchy", authoredHierarchy, async page => {
        await page.locator('.flow-nav [data-step="finishes"]').click();
        await page.waitForFunction(() => !document.getElementById("finishesStagePanel").hidden);
        const groupOrder = await page.locator('[data-flow-group-grid="finishes"] > [data-flow-group-shell]').evaluateAll(
          (nodes) => nodes.map((node) => node.dataset.flowGroupShell)
        );
        assert.deepEqual(groupOrder, ["stone", "cabinet-finishes"],
          "Buyer renders the Admin-authored destination group order");
        const stoneSections = await page.locator('[data-flow-group-shell="stone"] [data-keyboard-section]').evaluateAll(
          (nodes) => nodes.filter((node) => node.closest("[data-flow-group-shell]")?.dataset.flowGroupShell === "stone")
            .map((node) => node.dataset.keyboardSection)
        );
        assert.deepEqual(stoneSections, ["stone-packages", "stone-skirting", "handles"],
          "Buyer renders the Admin-transferred section under its saved group");
        const handlesOptions = page.locator('[data-flow-item-id="handles-all"] #handleOptions');
        assert.equal(await handlesOptions.count(), 1,
          "Buyer renders the transferred Handles item adapter exactly once");
        assert.equal(await handlesOptions.evaluate((node) => node.closest("[data-keyboard-section]")?.dataset.keyboardSection), "handles",
          "Buyer keeps the Handles options adapter inside its transferred semantic section");
        assert.equal(await handlesOptions.evaluate((node) => node.closest("[data-flow-group-shell]")?.dataset.flowGroupShell), "stone",
          "Buyer keeps the Handles options adapter under the Admin-authored destination group");
        assert.equal(await page.locator('[data-flow-group-shell="cabinet-finishes"] [data-flow-item-id="handles-all"] #handleOptions').count(), 0,
          "Buyer does not leave a duplicate Handles options adapter under its previous group");
        console.log("M2D_BUYER_ADMIN_AUTHORED_HIERARCHY PASS");
        return { groupOrder, stoneSections, handlesSectionRendered: true, handlesOptionsOwnedByStone: true };
      });
      const buyerFinishes = authoredHierarchyBuyer.stages.find((stage) => stage.id === "finishes");
      assert.deepEqual(buyerFinishes.groups.map((group) => group.id), sourceFinishes.groups.map((group) => group.id),
        "published Buyer projection preserves the Admin-authored group order");
      const sourceStoneSections = sourceFinishes.groups[0].sections.map(({ id, itemIds }) => ({ id, itemIds }));
      const buyerStoneSections = buyerFinishes.groups[0].sections.map(({ id, itemIds }) => ({ id, itemIds }));
      assert.deepEqual(buyerStoneSections, sourceStoneSections,
        "published Buyer projection preserves section order and exact item ownership");
    }

    const adminAuthoredV5Path = process.env.ADMIN_AUTHORED_V5_FIXTURE;
    if (adminAuthoredV5Path) {
      const authoredV5 = JSON.parse(fs.readFileSync(adminAuthoredV5Path, "utf8"));
      assert.equal(authoredV5.schemaVersion, administrationV5.SCHEMA);
      assert.deepEqual(administrationV5.validate(authoredV5, configuration, catalog, priceBook, scene), []);
      const authoredObjectRecords = Object.entries(authoredV5.objects || {}).filter(([entityId, authoredObject]) => {
        const defaults = v5.objects?.[entityId] || {};
        return ["title", "description", "benefits", "components", "requirements"].some(field =>
          JSON.stringify(authoredObject[field]) !== JSON.stringify(defaults[field])
        );
      });
      assert.equal(authoredObjectRecords.length, 1, "Admin save fixture changes one object's public text fields");
      const [authoredObjectId, authoredObject] = authoredObjectRecords[0];
      assert.deepEqual(toPublishedBuyerPayload(authoredV5).displaySettings.objects[authoredObjectId], authoredObject,
        "Buyer projection preserves all five Admin-authored public object fields");
      const authoredAssetRecords = Object.entries(authoredV5.objectAssets || {}).filter(([entityId, assets]) => {
        const defaults = v5.objectAssets?.[entityId] || {};
        return ["imageAsset", "detailImageAsset", "maskAsset"].every(field =>
          typeof assets[field] === "string" && assets[field] !== defaults[field]
        );
      });
      assert.equal(authoredAssetRecords.length, 1, "Admin save fixture changes all three assets for one object");
      const [entityId, assetPaths] = authoredAssetRecords[0];
      assert.ok(entityId.startsWith("module-"), "Admin asset fixture targets a scene module");
      const projectedAssets = toPublishedBuyerPayload(authoredV5).displaySettings.objectAssets?.[entityId];
      for (const field of ["imageAsset", "detailImageAsset", "maskAsset"]) {
        assert.equal(projectedAssets?.[field], assetPaths[field], "Buyer projection preserves Admin-authored " + field);
      }

      await openFixture("adminAuthoredObjectAssets", authoredV5, async page => {
        const layerSelector = '#sceneLayers .layer-group[data-entity-id="' + entityId + '"]';
        const sceneImage = page.locator(layerSelector + " > img");
        assert.equal(await sceneImage.getAttribute("src"), assetPaths.imageAsset,
          "the scene layer renders the exact Admin-authored imageAsset");

        const maskLayer = page.locator(layerSelector + " .finish-layer");
        assert.equal(await maskLayer.getAttribute("data-mask-asset"), assetPaths.maskAsset,
          "the scene finish layer resolves the exact Admin-authored maskAsset");
        assert.match(await maskLayer.evaluate(element => element.style.getPropertyValue("--mask-image")),
          /^url\(["\']?data:image\//, "the authored mask resolves to the bundled inline mask image");

        await page.locator('#moduleList [data-select-entity="' + entityId + '"]').click();
        const detailImage = page.locator("#moduleDetail img.module-detail__focus-image");
        await detailImage.waitFor({ state: "attached" });
        assert.equal(await detailImage.getAttribute("alt"), "Recorte isolado de " + authoredV5.objects[entityId].title,
          "the focused module image names the authored product");
        assert.equal(await detailImage.getAttribute("src"), assetPaths.detailImageAsset,
          "the focused module detail renders the exact Admin-authored detailImageAsset");
        await page.locator('#moduleList [data-select-entity="' + authoredObjectId + '"]').click();
        const detail = page.locator("#moduleDetail");
        await detail.locator(".module-detail__header h3").waitFor({ state: "visible" });
        assert.equal(await detail.locator(".module-detail__header h3").textContent(), authoredObject.title,
          "Buyer renders the Admin-authored title");
        assert.equal(await detail.getByText(authoredObject.description, { exact: true }).count(), 1,
          "Buyer renders the Admin-authored description");
        assert.deepEqual(await detail.locator(".module-detail__benefits > li").allTextContents(), authoredObject.benefits,
          "Buyer renders each Admin-authored benefit");
        assert.deepEqual(await detail.locator(".module-detail__components > li").allTextContents(), authoredObject.components,
          "Buyer renders each Admin-authored component");
        assert.equal(await detail.locator(".module-detail__requirements").textContent(), authoredObject.requirements.join("\n"),
          "Buyer renders every Admin-authored requirement on its own line");
        console.log("M2D_BUYER_ADMIN_AUTHORED_OBJECT_CONTENT PASS");
        console.log("M2D_BUYER_ADMIN_AUTHORED_OBJECT_ASSETS PASS");
        return { entityId, authoredObjectId, authoredContent: authoredObject, imageAsset: assetPaths.imageAsset, detailImageAsset: assetPaths.detailImageAsset, maskAsset: assetPaths.maskAsset };
      });
    }

    const adminAuthoredRulesPath = process.env.ADMIN_AUTHORED_V5_RULES_FIXTURE;
    if (adminAuthoredRulesPath) {
      const authoredRules = JSON.parse(fs.readFileSync(adminAuthoredRulesPath, "utf8"));
      assert.equal(authoredRules.schemaVersion, administrationV5.SCHEMA);
      assert.deepEqual(administrationV5.validate(authoredRules, configuration, catalog, priceBook, scene), []);
      const authoredDependency = authoredRules.dependencies.find(rule =>
        rule.dependentId === "module-03"
        && rule.requires.includes("module-01")
        && rule.requires.includes("module-02")
      );
      const authoredDimension = authoredRules.events.find(rule =>
        rule.action === "set-dimension" && rule.triggerId === "module-01"
        && rule.when === "enabled" && rule.targetId === "module-03"
        && rule.dimension === "width" && rule.valueMm === 420
      );
      const authoredState = authoredRules.events.find(rule =>
        rule.action === "set-enabled" && rule.triggerId === "move-stone"
        && rule.when === "enabled" && rule.targetId === "module-02" && rule.enabled === true
      );
      assert.ok(authoredDependency, "Admin-authored dependency fixture reaches Buyer unchanged");
      assert.ok(authoredDimension, "Admin-authored dimension event fixture reaches Buyer unchanged");
      assert.ok(authoredState, "Admin-authored enabled-state event fixture reaches Buyer unchanged");

      // The Admin-save fixture crosses the same projection boundary as a
      // published configuration and drives the real Buyer UI.
      const dependencyDriven = structuredClone(authoredRules);
      dependencyDriven.initialState.entities["module-01"] = true;
      dependencyDriven.initialState.entities["module-02"] = false;
      dependencyDriven.initialState.entities["module-03"] = false;
      dependencyDriven.initialState.globalSelections = {
        ...dependencyDriven.initialState.globalSelections,
        serviceIds: (dependencyDriven.initialState.globalSelections?.serviceIds || []).filter(id => id !== "move-stone")
      };
      await openFixture("adminAuthoredDependency", dependencyDriven, async page => {
        const toggle = id => page.locator('[data-module-toggle="' + id + '"]');
        assert.equal(await toggle("module-01").isChecked(), true);
        assert.equal(await toggle("module-02").isChecked(), false);
        await toggle("module-03").check();
        assert.equal(await toggle("module-01").isChecked(), true,
          "the Buyer enables the first Admin-authored requirement with its dependent");
        assert.equal(await toggle("module-02").isChecked(), true,
          "the Buyer enables the second Admin-authored requirement with its dependent");
        console.log("M2D_BUYER_ADMIN_AUTHORED_DEPENDENCY PASS");
        return {dependent:"module-03",required:["module-01","module-02"],requirementsEnabled:true};
      });

      const stateDriven = structuredClone(authoredRules);
      stateDriven.initialState.entities["module-01"] = true;
      stateDriven.initialState.entities["module-02"] = false;
      stateDriven.initialState.entities["module-03"] = false;
      stateDriven.initialState.globalSelections = {
        ...stateDriven.initialState.globalSelections,
        serviceIds: (stateDriven.initialState.globalSelections?.serviceIds || []).filter(id => id !== "move-stone")
      };
      await openFixture("adminAuthoredStateEvent", stateDriven, async page => {
        const target = page.locator('[data-module-toggle="module-02"]');
        const trigger = page.locator('[data-global-service-id="move-stone"]');
        const navigation = page.locator(".flow-nav [data-step]");
        for (let index = 0; index < await navigation.count() && !await trigger.isVisible(); index += 1) {
          await navigation.nth(index).click();
        }
        assert.equal(await trigger.isVisible(), true, "Buyer navigation exposes the configured service control");
        assert.equal(await target.isChecked(), false);
        assert.equal(await target.isDisabled(), false);
        await trigger.check();
        assert.equal(await target.isChecked(), true,
          "the Admin-authored event turns on its configured Buyer target");
        assert.equal(await target.isDisabled(), true,
          "the Buyer prevents direct edits while the Admin-authored event controls the target");
        assert.equal(await target.getAttribute("aria-description"),
          "Controlado por um evento da configuração.", "event-controlled selection exposes its reason to assistive technology");
        await trigger.uncheck();
        assert.equal(await target.isChecked(), false,
          "the inverse event state restores the configured target state");
        assert.equal(await target.isDisabled(), false);
        assert.equal(await target.getAttribute("aria-description"), null,
          "the event explanation is removed when direct editing resumes");
        console.log("M2D_BUYER_ADMIN_AUTHORED_STATE_EVENT PASS");
        return {trigger:"move-stone",target:"module-02",enabledAndReversed:true};
      });

      const dimensionDriven = structuredClone(authoredRules);
      dimensionDriven.initialState.entities["module-01"] = true;
      dimensionDriven.initialState.entities["module-03"] = true;
      await openFixture("adminAuthoredDimension", dimensionDriven, async page => {
        await page.locator('#moduleList [data-select-entity="module-03"]').click();
        const dimensions = page.locator(".module-detail__dimensions");
        await dimensions.waitFor({state:"visible"});
        assert.match(await dimensions.textContent(), /Largura ajustada para 420 mm pela regra de configuração/i,
          "the Buyer detail renderer applies the exact Admin-authored width");
        const facts = await page.locator(".module-detail__technical dl").textContent();
        assert.match(facts, /420 mm/, "the Admin-authored width appears in Buyer technical facts");
        console.log("M2D_BUYER_ADMIN_AUTHORED_DIMENSION PASS");
        return {target:"module-03",authoredWidthMm:420,configurationNote:true,technicalFacts:true};
      });
    } else {
      // Preserve the direct fixture fallback for manually invoked local runs.
      const rules = structuredClone(v5);
      rules.initialState.entities["module-04"] = true;
      rules.initialState.entities["module-03"] = true;
      rules.events.push({ id:"buyer-width-fixture", triggerId:"module-04", when:"enabled", action:"set-dimension",
        targetId:"module-03", dimension:"width", valueMm:1100 });
      await openFixture("authoredDimension", rules, async page => {
        const inspect = page.locator('#moduleList [data-select-entity="module-03"]');
        await inspect.click();
        const dimensions = page.locator(".module-detail__dimensions");
        await dimensions.waitFor({state:"visible"});
        assert.match(await dimensions.textContent(), /Largura ajustada para 1\.100 mm pela regra de configuração/i,
          "the real Buyer detail renderer applies the published dimensional event");
        const facts = await page.locator(".module-detail__technical dl").textContent();
        assert.match(facts, /1\.100 mm/, "adjusted nominal width appears in the technical facts");
        console.log("M2D_BUYER_DIMENSION_CONSUMER PASS");
        return {authoredWidthMm:1100,configurationNote:true,technicalFacts:true};
      });
    }

    // Published finish policy must survive V5 -> Buyer DTO -> rendered controls.
    const finishAvailability = structuredClone(v5);
    const disabledFinish = finishAvailability.finishes.find((item) =>
      item.id === finishAvailability.initialState.finishId && item.enabled === true && item.scope === "global"
    );
    assert.ok(disabledFinish, "fixture starts with an enabled selected global finish");
    const disabledFinishId = disabledFinish.id;
    disabledFinish.enabled = false;
    const fallbackFinish = finishAvailability.finishes.find((item) =>
      item.enabled === true && item.scope === "global" && item.id !== disabledFinishId
    );
    assert.ok(fallbackFinish, "fixture retains an eligible global fallback");
    const localFinish = finishAvailability.finishes.find((item) =>
      item.enabled === true && item.scope === "global" && item.id !== disabledFinishId && item.id !== fallbackFinish.id
    );
    assert.ok(localFinish, "fixture has a separate enabled finish to move to local scope");
    const removedAssociationModuleId = catalog.modules[0].entityId;
    const retainedAssociationModuleId = catalog.modules[1].entityId;
    localFinish.scope = "local";
    localFinish.moduleIds = [retainedAssociationModuleId];
    finishAvailability.initialState.finishId = fallbackFinish.id;
    await openFixture("finishAvailability", finishAvailability, async page => {
      const disabledGlobalSwatch = page.locator('#finishSwatches [data-finish-id="' + disabledFinishId + '"]');
      assert.equal(await disabledGlobalSwatch.count(), 0, "disabled selected finish is absent from global swatches");
      const fallbackSwatch = page.locator('#finishSwatches [data-finish-id="' + fallbackFinish.id + '"]');
      assert.equal(await fallbackSwatch.getAttribute("aria-pressed"), "true",
        "Buyer renders the V5-authored eligible global default");

      await page.locator('.flow-nav [data-step="finishes"]').click();
      await fallbackSwatch.focus();
      await page.keyboard.press("Space");
      assert.equal(await fallbackSwatch.evaluate(element => document.activeElement === element), true,
        "global finish keeps keyboard focus after selection");
      await page.locator('.flow-nav [data-step="modules"]').click();
      await page.locator('#moduleList [data-select-entity="' + removedAssociationModuleId + '"]').click();
      const removedAssociationChoice = page.locator('.module-detail__local-finish-options [data-local-finish-id="' + localFinish.id + '"]');
      assert.equal(await removedAssociationChoice.count(), 0,
        "local finish is absent after its association with this module is removed");

      await page.locator('#moduleList [data-select-entity="' + retainedAssociationModuleId + '"]').click();
      const retainedAssociationChoice = page.locator('.module-detail__local-finish-options [data-local-finish-id="' + localFinish.id + '"]');
      assert.equal(await retainedAssociationChoice.count(), 1,
        "local finish remains available for its retained module association");
      const finishLabel = catalog.options.finishes.find(item => item.id === localFinish.id).publicLabel;
      const moduleTitle = catalog.modules.find(item => item.entityId === retainedAssociationModuleId).title;
      assert.equal(await retainedAssociationChoice.getAttribute("aria-label"),
        "Aplicar " + finishLabel + " somente em " + moduleTitle, "local name identifies its module");
      assert.equal(await fallbackSwatch.getAttribute("aria-label"),
        "Aplicar " + catalog.options.finishes.find(item => item.id === fallbackFinish.id).publicLabel + " ao conjunto",
        "global name identifies the full composition");
      await retainedAssociationChoice.focus();
      await page.keyboard.press("Space");
      assert.equal(await retainedAssociationChoice.evaluate(element => document.activeElement === element), true,
        "local finish keeps keyboard focus after selection");
      assert.equal(await retainedAssociationChoice.getAttribute("aria-pressed"), "true",
        "retained local finish remains selectable in its module detail");
      assert.equal(await fallbackSwatch.getAttribute("aria-pressed"), "true",
        "selecting a local finish preserves the global choice");
      const visual = locator => locator.evaluate(element => {
        const style = getComputedStyle(element);
        return Object.fromEntries(["width", "height", "borderRadius", "borderStyle", "borderWidth", "boxShadow"].map(key => [key, style[key]]));
      });
      assert.deepEqual(await visual(retainedAssociationChoice), await visual(fallbackSwatch),
        "selected global and local swatches share their visual contract");
      await page.locator('#moduleList [data-select-entity="' + removedAssociationModuleId + '"]').click();
      assert.equal(await removedAssociationChoice.count(), 0, "local selection does not leak to another module");
      await page.locator('#moduleList [data-select-entity="' + retainedAssociationModuleId + '"]').click();
      assert.equal(await retainedAssociationChoice.getAttribute("aria-pressed"), "true",
        "local finish is retained when returning to the module");
      await page.locator('.flow-nav [data-step="finishes"]').click();
      for (const selector of ["#handleOptions [data-handle-id]", "#stonePackageOptions [data-stone-package-id]"]) {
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
      console.log("M2D_BUYER_FINISH_AVAILABILITY PASS");
      return {
        disabledGlobalAbsent: true,
        authoredGlobalDefault: fallbackFinish.id,
        removedModuleAssociationHidden: removedAssociationModuleId,
        retainedModuleAssociationSelectable: retainedAssociationModuleId
      };
    });

    // A V5-authored price must survive the published DTO and reach the real Buyer renderer.
    const adminAuthoredFixturePath = process.env.ADMIN_AUTHORED_V5_FIXTURE;
    const authoredPricing = adminAuthoredFixturePath
      ? JSON.parse(fs.readFileSync(adminAuthoredFixturePath, "utf8"))
      : structuredClone(v5);
    if (adminAuthoredFixturePath) {
      assert.equal(authoredPricing.schemaVersion, administrationV5.SCHEMA);
      assert.deepEqual(administrationV5.validate(authoredPricing, configuration, catalog, priceBook, scene), []);
      assert.equal(authoredPricing.pricing.roles.itemBase["module-01"]?.type, "amount");
      assert.equal(authoredPricing.pricing.roles.itemBase["module-01"]?.cents, 123456,
        "Buyer consumes the exact itemBase value saved and read back by Admin");
      assert.notEqual(authoredPricing.initialState.entities["module-01"],
        authoredPricing.initialState.viewerEntities["module-01"],
        "Admin readback fixture deliberately separates Configurator inclusion from Viewer visibility");
      const authoredNominalDimensions = authoredPricing.moduleDimensions?.["module-01"];
      assert.ok(authoredNominalDimensions, "Admin readback fixture includes saved nominal module dimensions");
      assert.deepEqual(toPublishedBuyerPayload(authoredPricing).displaySettings.moduleDimensions?.["module-01"],
        authoredNominalDimensions, "Buyer projection preserves the saved nominal width, height and depth");
      console.log("M2D_BUYER_ADMIN_V5_NOMINAL_DIMENSIONS_SOURCE PASS");
      console.log("M2D_BUYER_ADMIN_V5_FIXTURE_SOURCE PASS");
    } else {
      authoredPricing.pricing.roles.itemBase["module-01"] = { type: "amount", cents: 123456 };
    }
    await openFixture("authoredPricing", authoredPricing, async page => {
      if (adminAuthoredFixturePath) {
        const initialToggle = page.locator('[data-module-toggle="module-01"]');
        assert.equal(await initialToggle.isChecked(), authoredPricing.initialState.entities["module-01"],
          "Buyer initial inclusion follows Admin-saved Configurator state, not Viewer visibility");
      }
      await page.locator('#moduleList [data-select-entity="module-01"]').click();
      if (adminAuthoredFixturePath) {
        const expectedDimensions = authoredPricing.moduleDimensions["module-01"];
        const renderedDimensions = await page.locator("#moduleDetail .module-detail__technical dl > div").evaluateAll(
          nodes => nodes.map(node => [node.querySelector("dt")?.textContent, node.querySelector("dd")?.textContent])
        );
        const formatMm = value => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(value) + " mm";
        assert.deepEqual(renderedDimensions, [
          ["Largura", formatMm(expectedDimensions.width)],
          ["Altura", formatMm(expectedDimensions.height)],
          ["Profundidade", formatMm(expectedDimensions.depth)]
        ], "Buyer renders the exact nominal width, height and depth saved in the Admin fixture");
        console.log("M2D_BUYER_ADMIN_V5_NOMINAL_DIMENSIONS_RENDER PASS");
      }
      const renderedBaseAmount = page.locator(".module-detail__price-breakdown dd strong").first();
      await renderedBaseAmount.waitFor({ state: "visible" });
      assert.match(await renderedBaseAmount.textContent(), /1\.234,56/,
        "Buyer renders the V5-authored base amount through the published DTO");
      console.log("M2D_BUYER_V5_PRICE_CONSUMER PASS");
      return { moduleId: "module-01", authoredBaseCents: 123456, renderedBaseAmount: true };
    });

    // Admin-saved global defaults must survive the public DTO and real Buyer renderer.
    const commercialDefaultsFixturePath = process.env.ADMIN_AUTHORED_V5_COMMERCIAL_DEFAULTS_FIXTURE;
    if (commercialDefaultsFixturePath) {
      const authoredCommercialDefaults = JSON.parse(fs.readFileSync(commercialDefaultsFixturePath, "utf8"));
      assert.equal(authoredCommercialDefaults.schemaVersion, administrationV5.SCHEMA);
      assert.deepEqual(administrationV5.validate(authoredCommercialDefaults, configuration, catalog, priceBook, scene), []);
      const expectedDefaults = {
        finishId: authoredCommercialDefaults.initialState.finishId,
        handleId: authoredCommercialDefaults.initialState.handleId,
        stonePackageId: authoredCommercialDefaults.initialState.stonePackageId
      };
      for (const [name, value] of Object.entries(expectedDefaults)) {
        assert.equal(typeof value, "string", "Admin readback fixture includes " + name);
        assert.notEqual(value, "", "Admin readback fixture does not leave " + name + " blank");
      }
      const projectedDefaults = toPublishedBuyerPayload(authoredCommercialDefaults).displaySettings.initialState;
      assert.deepEqual({
        finishId: projectedDefaults.finishId,
        handleId: projectedDefaults.handleId,
        stonePackageId: projectedDefaults.stonePackageId
      }, expectedDefaults, "Buyer DTO preserves the three Admin-saved initial material choices");
      const selectedHandle = authoredCommercialDefaults.handleProducts.find(handle =>
        handle.priceEntryId === expectedDefaults.handleId
      );
      assert.ok(selectedHandle, "Admin-saved initial handle resolves to its Buyer control");

      await openFixture("adminCommercialDefaults", authoredCommercialDefaults, async page => {
        const renderedDefaults = await page.evaluate(ids => {
          const pressed = (attribute, value) => Array.from(document.querySelectorAll("[" + attribute + "]"))
            .some(element => element.getAttribute(attribute) === value && element.getAttribute("aria-pressed") === "true");
          return {
            finish: pressed("data-finish-id", ids.finishId),
            handle: pressed("data-handle-id", ids.handleId),
            stonePackage: pressed("data-stone-package-id", ids.stonePackageId)
          };
        }, {
          finishId: expectedDefaults.finishId,
          handleId: selectedHandle.id,
          stonePackageId: expectedDefaults.stonePackageId
        });
        assert.deepEqual(renderedDefaults, { finish: true, handle: true, stonePackage: true },
          "Buyer renders each Admin-saved initial material choice as selected");

        const servicePanelId = await page.evaluate(() => {
          const checklist = document.getElementById("servicesChecklist");
          const owner = Array.from(document.querySelectorAll(".flow-nav [data-step]")).find(button =>
            document.getElementById(button.getAttribute("aria-controls"))?.contains(checklist)
          );
          return owner?.getAttribute("aria-controls") || null;
        });
        assert.ok(servicePanelId, "Buyer flow maps the service checklist to its owning step");
        await page.locator(".flow-nav [data-step]").evaluateAll((buttons, panelId) => {
          const owner = buttons.find(button => button.getAttribute("aria-controls") === panelId);
          if (!owner) throw new Error("Buyer service step disappeared before navigation");
          owner.click();
        }, servicePanelId);
        const serviceControls = page.locator("#servicesChecklist [data-global-service-id]");
        assert.ok(await serviceControls.first().isVisible(), "Buyer navigation exposes the initial service controls");
        const renderedServiceStates = await serviceControls.evaluateAll(inputs =>
          inputs.map(input => ({ id: input.dataset.globalServiceId, checked: input.checked }))
        );
        assert.ok(renderedServiceStates.length > 0, "Buyer renders the Admin-configured service choices");
        const expectedServiceIds = new Set(authoredCommercialDefaults.initialState.services || []);
        for (const control of renderedServiceStates) {
          assert.equal(control.checked, expectedServiceIds.has(control.id),
            "Buyer service " + control.id + " follows Admin-saved initialState.services");
        }
        const stoneSkirting = page.locator("#stoneSkirtingToggle");
        assert.equal(await stoneSkirting.isChecked(), expectedServiceIds.has("stone-skirting"),
          "the dedicated stone-skirting control reflects the same saved service preference");
        console.log("M2D_BUYER_ADMIN_COMMERCIAL_DEFAULTS PASS");
        console.log("M2D_BUYER_ADMIN_INITIAL_SERVICES PASS");
        return { defaults: expectedDefaults, buyerControlsSelected: true, servicePreferencesRead: true };
      });
    }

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
    assert.equal(await negativePage.locator(".published-config-error [role=alert]").isVisible(), true,
      "invalid v5 must surface accessible error");
    assert.equal(await negativePage.locator(".workspace").isVisible(), false,
      "invalid v5 must never leave plausible default buyer controls visible");
    result.invalidV5 = "fail_closed";
    await negativePage.close();

    // A structurally valid transport can still contain an invalid view policy.
    // Reject it before replacing the active local presentation or data.
    const invalidPolicyPayload = toPublishedBuyerPayload(v5);
    invalidPolicyPayload.presentationPolicy.stageViews.modules.views[1].role = "primary";
    const invalidPolicyPage = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    await invalidPolicyPage.route("**/api/buyer-configuration", (route) => route.fulfill({
      status: 200, contentType: "application/json", body: JSON.stringify(invalidPolicyPayload)
    }));
    await invalidPolicyPage.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 15000 });
    await invalidPolicyPage.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === "invalid", null, { timeout: 12000 });
    assert.equal(await invalidPolicyPage.evaluate(() =>
      window.CASA_EM_MODULOS_DEBUG.getPresentationPolicy().stageViews.modules.views[1].role), "companion",
      "a rejected policy must not replace the current local policy");
    assert.equal(await invalidPolicyPage.locator(".workspace").isVisible(), false);
    result.invalidPolicy = "rejected_before_state_mutation";
    await invalidPolicyPage.close();

    // Reject a malformed hierarchy before applying any Buyer settings.
    const invalidFlowPayload = toPublishedBuyerPayload(v5);
    invalidFlowPayload.flow.stages[0].groups[0].sections[0].itemIds[0] = "unknown-item";
    const invalidFlowPage = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    await invalidFlowPage.route("**/api/buyer-configuration", (route) => route.fulfill({
      status: 200, contentType: "application/json", body: JSON.stringify(invalidFlowPayload)
    }));
    await invalidFlowPage.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 15000 });
    await invalidFlowPage.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === "invalid", null, { timeout: 12000 });
    assert.equal(await invalidFlowPage.locator(".published-config-error [role=alert]").isVisible(), true);
    assert.equal(await invalidFlowPage.locator(".workspace").isVisible(), false);
    result.invalidFlow = "rejected_before_state_mutation";
    await invalidFlowPage.close();

    // Reject a malformed price contract before applying any Buyer settings.
    const invalidPricePayload = toPublishedBuyerPayload(v5);
    invalidPricePayload.pricingRules.roles.itemBase["module-01"] = { type: "amount", cents: -1 };
    const invalidPricePage = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    await invalidPricePage.route("**/api/buyer-configuration", (route) => route.fulfill({
      status: 200, contentType: "application/json", body: JSON.stringify(invalidPricePayload)
    }));
    await invalidPricePage.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 15000 });
    await invalidPricePage.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === "invalid", null, { timeout: 12000 });
    assert.equal(await invalidPricePage.locator(".published-config-error [role=alert]").isVisible(), true);
    assert.equal(await invalidPricePage.locator(".workspace").isVisible(), false);
    assert.equal(await invalidPricePage.locator(".published-config-error button").count(), 0);
    result.invalidPrice = "rejected_before_state_mutation";
    await invalidPricePage.close();

    fs.writeFileSync(path.join(output, "result.json"), JSON.stringify({ targetUrl, ...result }, null, 2));
    console.log("buyer published v3/v5 browser: PASS");
  } finally {
    await browser.close();
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
