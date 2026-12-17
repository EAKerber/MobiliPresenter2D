"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "..");
const appRoot = path.join(root, "app");
const configuration = require("../app/core/configuration.js");
const administrationV5 = require("../app/core/administration-v5.js");
const flow = require("../app/core/flow-model.js");
const defaults = require("../app/data/configurator-settings.js");
const hierarchyDefaults = require("../app/data/hierarchy-defaults.js");
const catalog = require("../app/data/catalog-data.js");
const priceBook = require("../app/data/mock-price-book.js");
const scene = require("../app/data/scene-data.js");

let current = administrationV5.upgrade(
  configuration.createDefaultAdministration(defaults, catalog, priceBook, scene),
  configuration, flow, catalog, priceBook, scene, hierarchyDefaults
);
let putCount = 0;
let lastPut = null;
let forceConflict = false;
let wrongReadback = false;
let tamperNextReadback = false;
let configurationGetStatus = null;
const stub = [
  'const admin = { email: "admin@example.test", roles: ["admin"], app_metadata: { roles: ["admin"] } };',
  'export async function getUser() { if (window.__holdInitialAdminUser) { window.__initialUserRequested = true; return await new Promise(resolve => { window.__releaseInitialAdminUser = () => resolve(admin); }); } return admin; }',
  'export async function handleAuthCallback() { return null; }',
  'export async function login() { return admin; }',
  'export async function logout() { return null; }',
  'export function onAuthChange(callback) { window.__adminAuthChange = callback; return () => {}; }',
  'export async function requestPasswordRecovery() { return null; }',
  'export async function recoverPassword() { return admin; }',
  'export async function acceptInvite() { return admin; }',
  'export async function updateUser() { return admin; }'
].join("\n");

function adminPage() {
  const html = fs.readFileSync(path.join(appRoot, "admin.html"), "utf8");
  const tag = html.match(/<script type="module" src="admin\/admin\.bundle\.js(?:\?[^"]*)?"><\/script>/)?.[0];
  assert.ok(tag, "native v5 harness expects the current admin bundle entry");
  const importMap = '<script type="importmap">{"imports":{"@netlify/identity":"/__identity_stub__.js"}}</script>';
  const withImportMap = html.replace("</head>", importMap + "</head>");
  return withImportMap.replace(tag, '<script type="module" src="admin/admin.js"></script>');
}
const server = http.createServer(async (req, res) => {
  const target = new URL(req.url, "http://127.0.0.1");
  function json(body, status = 200) {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(body));
  }
  if (target.pathname === "/__identity_stub__.js") {
    res.writeHead(200, { "Content-Type": "text/javascript" });
    res.end(stub);
    return;
  }
  if (target.pathname === "/api/admin-bootstrap" && req.method === "GET") {
    json({ priceBook });
    return;
  }
  if (target.pathname === "/core/private-navigation.bundle.js") {
    res.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" });
    fs.createReadStream(path.join(appRoot, "core/private-navigation.js")).pipe(res);
    return;
  }
  if (target.pathname === "/api/configuration") {
    if (req.method === "GET") {
      if (configurationGetStatus) {
        json({ error: "configuration_fixture" }, configurationGetStatus);
        return;
      }
      if (wrongReadback && tamperNextReadback) {
        tamperNextReadback = false;
        json({ ...current, revision: current.revision + 7 });
      } else json(current);
      return;
    }
    if (req.method === "PUT") {
      let body = "";
      for await (const chunk of req) body += chunk;
      lastPut = JSON.parse(body);
      putCount++;
      if (forceConflict || lastPut.revision !== current.revision) {
        json({ error: "revision_conflict" }, 409);
        return;
      }
      if (lastPut.schemaVersion !== administrationV5.SCHEMA) {
        json({ error: "schema_downgrade_forbidden" }, 409);
        return;
      }
      const problems = administrationV5.validate(lastPut, configuration, catalog, priceBook, scene);
      if (problems.length) {
        json({ error: "invalid_v5_configuration", message: problems[0] }, 422);
        return;
      }
      current = administrationV5.normalize({ ...lastPut, revision: current.revision + 1 });
      tamperNextReadback = wrongReadback;
      json(current);
      return;
    }
  }
  if (target.pathname === "/" || target.pathname === "/admin-test.html") {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(adminPage());
    return;
  }
  const relative = decodeURIComponent(target.pathname).replace(/^\/+/, "");
  const filePath = path.resolve(appRoot, relative);
  if (!filePath.startsWith(appRoot + path.sep) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404);res.end("not found");return;
  }
  const type = filePath.endsWith(".js") || filePath.endsWith(".mjs") ? "text/javascript" : filePath.endsWith(".css") ? "text/css" : "application/octet-stream";
  res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
  fs.createReadStream(filePath).pipe(res);
});

async function main() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto(base + "/admin-test.html", { waitUntil: "networkidle" });
    await page.waitForSelector('[data-hierarchy-stage="finishes"] [data-hierarchy-group="cabinet-finishes"]');
    const loadStateCopy = await page.evaluate(() => window.CASA_UI_COPY.admin.loadState);
    assert.equal(await page.locator("#saveMessage").textContent(), loadStateCopy.version5Loaded,
      "native v5 settings announce the validated published state");

    assert.equal(await page.locator("#persistHandlesButton").isHidden(), true, "v3-only repair action must stay hidden for v5");
    await page.locator('[data-admin-tab="pricing"]').click();
    const publicationCopy = await page.evaluate(() => window.CASA_UI_COPY.admin.pricing.viewerBasePricePublication);
    const publicationToggle = page.locator('[data-viewer-base-price-publication]');
    const publicationNote = page.locator("#viewer-base-price-publication-note");
    assert.equal(await publicationToggle.isDisabled(), false, "a validated V5 source enables editing the publication draft");
    assert.equal(await publicationToggle.isChecked(), false, "base-price publication remains off by default");
    assert.equal(await publicationNote.textContent(), publicationCopy.explanation, "enabled-state explanation comes from the shared copy catalog");
    await publicationToggle.check();
    assert.equal(await page.locator("#saveMessage").textContent(), publicationCopy.enabledDraft, "enabling the option explains that this changes only the draft");
    assert.equal(putCount, 0, "changing the switch alone never publishes or saves");
    await publicationToggle.uncheck();
    assert.equal(await page.locator("#saveMessage").textContent(), publicationCopy.disabledDraft, "disabling the option explains the draft-only removal");
    assert.equal(putCount, 0, "turning the switch off also requires explicit Save");
    const cocoa = page.locator('input[data-price-role="frontFinishAdjustment"][data-price-id="cocoa"]');
    const type = page.locator('[data-price-rule-type][data-price-role="frontFinishAdjustment"][data-price-id="cocoa"]');
    await type.selectOption("amount");
    await cocoa.fill("12.34");
    await cocoa.press("Tab");
    let releasePut, sawPut;
    const heldPut = new Promise(resolve => { releasePut = resolve; });
    const requestedPut = new Promise(resolve => { sawPut = resolve; });
    await page.route("**/api/configuration", async route => {
      if (route.request().method() === "PUT") { sawPut(); await heldPut; }
      await route.continue();
    });
    await page.locator("#saveButton").click();
    await requestedPut;
    try {
      assert.equal(await cocoa.isDisabled(), true, "draft inputs are disabled during publication");
      assert.equal(await type.isDisabled(), true, "pricing type is disabled during publication");
      assert.equal(await page.locator("#editorPanel").getAttribute("aria-busy"), "true");
    } finally { releasePut(); }
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    await page.unroute("**/api/configuration");
    assert.equal(await cocoa.isEnabled(), true, "draft inputs are restored after publication");
    assert.equal(lastPut.schemaVersion, administrationV5.SCHEMA, "native v5 payload, never flattened");
    assert.equal(lastPut.pricing.roles.frontFinishAdjustment.cocoa.type, "amount");
    assert.equal(current.pricing.roles.frontFinishAdjustment.cocoa.cents, 1234);
    assert.equal(putCount, 1);
    assert.equal(await page.locator("#persistHandlesButton").isHidden(), true);
    assert.equal(await page.locator("#revisionLabel").textContent(), "Versão " + current.revision + " · editor hierárquico");

    await page.locator('[data-admin-tab="stages"]').click();
    await page.locator('[data-move-hierarchy-group="finishes|stone|-1"]').click();
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(current.stages.find((s) => s.id === "finishes").groups[0].id, "stone",
      "v5 structural editing persists without projecting to v3");
    assert.equal(putCount, 2);
    assert.equal(current.pricing.roles.frontFinishAdjustment.cocoa.type, "amount");

    await page.locator('[data-move-section-group="finishes|cabinet-finishes|handles"]').selectOption("stone");
    assert.deepEqual(await page.locator('[data-hierarchy-group="stone"] [data-hierarchy-section]').evaluateAll(
      (sections) => sections.map((section) => section.dataset.hierarchySection)
    ), ["stone-packages", "stone-skirting", "handles"],
      "Admin section transfer preserves the section identity and appends it to the destination group");
    assert.deepEqual(await page.locator('[data-hierarchy-group="cabinet-finishes"] [data-hierarchy-section]').evaluateAll(
      (sections) => sections.map((section) => section.dataset.hierarchySection)
    ), ["fronts"], "section transfer removes the section from its source group");
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    const movedFinishes = current.stages.find((s) => s.id === "finishes");
    assert.deepEqual(movedFinishes.groups[0].sections[2].itemIds, ["handles-all"],
      "V5 save retains the transferred section's exact item ownership");
    assert.equal(putCount, 3);

    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector('[data-hierarchy-group="stone"] [data-hierarchy-section="handles"]');
    assert.deepEqual(await page.locator('[data-hierarchy-group="stone"] [data-hierarchy-section]').evaluateAll(
      (sections) => sections.map((section) => section.dataset.hierarchySection)
    ), ["stone-packages", "stone-skirting", "handles"],
      "reloading Admin reads back the persisted section transfer");
    assert.deepEqual(await page.locator('[data-hierarchy-group="stone"] [data-hierarchy-item]').evaluateAll(
      (items) => items.map((item) => item.dataset.hierarchyItem)
    ), ["stone-all", "stone-skirting", "handles-all"],
      "reloaded section transfer preserves the exact items under the destination group");

    page.once("dialog", (dialog) => dialog.accept("Puxadores em grupo separado"));
    await page.locator('[data-split-hierarchy-section="finishes|stone|handles"]').click();
    await page.waitForSelector('[data-hierarchy-group="puxadores-em-grupo-separado"]');
    assert.deepEqual(await page.locator('[data-hierarchy-stage="finishes"] [data-hierarchy-group]').evaluateAll(
      (groups) => groups.map((group) => group.dataset.hierarchyGroup)
    ),
      ["stone", "puxadores-em-grupo-separado", "cabinet-finishes"],
      "splitting a section in Admin creates a peer group in the v5 draft");
    assert.deepEqual(await page.locator('[data-hierarchy-group="puxadores-em-grupo-separado"] [data-hierarchy-section]').evaluateAll(
      (sections) => sections.map((section) => section.dataset.hierarchySection)
    ), ["handles"]);
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.deepEqual(current.stages.find((s) => s.id === "finishes").groups[1].sections[0].itemIds, ["handles-all"],
      "v5 save preserves the split section's exact item ownership");
    assert.equal(putCount, 4);

    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector('[data-hierarchy-group="puxadores-em-grupo-separado"]');
    assert.deepEqual(current.stages.find((s) => s.id === "finishes").groups.map((group) => group.id),
      ["stone", "puxadores-em-grupo-separado", "cabinet-finishes"],
      "reloading Admin reads back the persisted split hierarchy");
    assert.deepEqual(await page.locator('[data-hierarchy-stage="finishes"] [data-hierarchy-group]').evaluateAll(
      (groups) => groups.map((group) => group.dataset.hierarchyGroup)
    ), ["stone", "puxadores-em-grupo-separado", "cabinet-finishes"]);
    assert.deepEqual(await page.locator('[data-hierarchy-group="puxadores-em-grupo-separado"] [data-hierarchy-section]').evaluateAll(
      (sections) => sections.map((section) => section.dataset.hierarchySection)
    ), ["handles"]);

    await page.locator('[data-merge-hierarchy-group="finishes|puxadores-em-grupo-separado|previous"]').click();
    await page.waitForSelector('[data-hierarchy-group="puxadores-em-grupo-separado"]', { state: "detached" });
    assert.deepEqual(await page.locator('[data-hierarchy-stage="finishes"] [data-hierarchy-group]').evaluateAll(
      (groups) => groups.map((group) => group.dataset.hierarchyGroup)
    ), ["stone", "cabinet-finishes"],
      "merging the group restores the adjacent hierarchy structure in the Admin draft");
    assert.deepEqual(await page.locator('[data-hierarchy-group="stone"] [data-hierarchy-section]').evaluateAll(
      (sections) => sections.map((section) => section.dataset.hierarchySection)
    ), ["stone-packages", "stone-skirting", "handles"]);
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.deepEqual(current.stages.find((s) => s.id === "finishes").groups[0].sections[2].itemIds, ["handles-all"],
      "v5 save preserves exact item ownership after merging the group");
    assert.equal(putCount, 5);

    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector('[data-hierarchy-group="stone"]');
    assert.deepEqual(current.stages.find((s) => s.id === "finishes").groups.map((group) => group.id),
      ["stone", "cabinet-finishes"],
      "reloading Admin reads back the persisted merged hierarchy");
    assert.deepEqual(current.stages.find((s) => s.id === "finishes").groups[0].sections.map((section) => section.id),
      ["stone-packages", "stone-skirting", "handles"]);
    assert.deepEqual(await page.locator('[data-hierarchy-group="stone"] [data-hierarchy-section]').evaluateAll(
      (sections) => sections.map((section) => section.dataset.hierarchySection)
    ), ["stone-packages", "stone-skirting", "handles"]);
    assert.deepEqual(await page.locator('[data-hierarchy-stage="finishes"] [data-hierarchy-group]').evaluateAll(
      (groups) => groups.map((group) => group.dataset.hierarchyGroup)
    ), ["stone", "cabinet-finishes"]);
    assert.deepEqual(await page.locator('[data-hierarchy-group="cabinet-finishes"] [data-hierarchy-section]').evaluateAll(
      (sections) => sections.map((section) => section.dataset.hierarchySection)
    ), ["fronts"]);

    await page.locator('[data-admin-tab="finishes"]').click();
    await page.waitForSelector('[data-finish-scope="cocoa"]');
    const cocoaFinishBefore = current.finishes.find((finish) => finish.id === "cocoa");
    assert.ok(cocoaFinishBefore?.enabled && cocoaFinishBefore.scope === "global",
      "finish availability fixture starts with an enabled global finish");
    const removedModuleId = catalog.modules[catalog.modules.length - 1]?.entityId;
    assert.ok(removedModuleId && cocoaFinishBefore.moduleIds.includes(removedModuleId),
      "the local-availability case starts with the selected module association");
    const expectedCocoaFinish = {
      id: "cocoa",
      enabled: true,
      scope: "local",
      moduleIds: cocoaFinishBefore.moduleIds.filter((id) => id !== removedModuleId)
    };
    await page.locator('[data-finish-scope="cocoa"]').selectOption("local");
    await page.locator(`[data-finish-module="cocoa:${removedModuleId}"]`).uncheck();
    assert.equal(putCount, 5, "changing finish scope and module availability remains an unsaved draft");
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.deepEqual(lastPut.finishes.find((finish) => finish.id === "cocoa"), expectedCocoaFinish,
      "explicit V5 save sends the selected finish scope and module associations");
    assert.deepEqual(current.finishes.find((finish) => finish.id === "cocoa"), expectedCocoaFinish,
      "normalized V5 write/readback retains finish availability");
    assert.equal(putCount, 6);

    await page.reload({ waitUntil: "networkidle" });
    await page.locator('[data-admin-tab="finishes"]').click();
    await page.waitForSelector('[data-finish-scope="cocoa"]');
    assert.equal(await page.locator('[data-finish-scope="cocoa"]').inputValue(), "local",
      "reloading Admin reads back the persisted local finish scope");
    assert.equal(await page.locator(`[data-finish-module="cocoa:${removedModuleId}"]`).isChecked(), false,
      "reloading Admin reads back the removed module association");
    assert.deepEqual(current.finishes.find((finish) => finish.id === "cocoa"), expectedCocoaFinish);

    await page.locator('[data-admin-tab="stages"]').click();
    await page.locator('[data-stage-label="finishes"]').fill("Acabamentos rejeitados");
    forceConflict = true;
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("Recarregue o painel"));
    assert.equal(putCount, 7);
    assert.equal(current.stages.find((s) => s.id === "finishes").label !== "Acabamentos rejeitados", true);
    forceConflict = false;

    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector('[data-stage-label="finishes"]');
    wrongReadback = true;
    await page.locator('[data-stage-label="finishes"]').fill("Publicação sem confirmação");
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("releitura v5 não corresponde"));
    assert.equal(putCount, 8);
    assert.notEqual((await page.locator("#saveMessage").getAttribute("data-kind")), "success",
      "readback mismatch may not be reported as success");

    configurationGetStatus = 404;
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction((copy) => document.querySelector("#adminServiceError")?.textContent.includes(copy),
      loadStateCopy.configurationNotPublished);
    configurationGetStatus = 503;
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction((copy) => document.querySelector("#adminServiceError")?.textContent.includes(copy),
      loadStateCopy.configurationLoadFailure);
    const retryButton = page.locator("#adminServiceError button");
    assert.equal(await retryButton.textContent(), loadStateCopy.retryLoad,
      "retry control label comes from the shared Admin load-state catalog");
    configurationGetStatus = null;
    await retryButton.click();
    await page.waitForFunction((copy) => document.getElementById("adminServiceError")?.hidden
      && !document.getElementById("editorPanel")?.hidden
      && document.getElementById("saveMessage")?.textContent === copy,
    loadStateCopy.version5Loaded);
    // CMP-018: an older configuration response cannot overwrite a later session's draft.
    const racePage = await browser.newPage();
    let releaseOldLoad, sawOldLoad;
    const holdOldLoad = new Promise(resolve => { releaseOldLoad = resolve; });
    const oldLoadRequested = new Promise(resolve => { sawOldLoad = resolve; });
    const oldSnapshot = structuredClone(current);
    let configurationRequests = 0;
    await racePage.route("**/api/configuration", async route => {
      if (++configurationRequests !== 1) return route.continue();
      sawOldLoad();
      await holdOldLoad;
      await route.fulfill({ json: oldSnapshot });
    });
    try {
      await racePage.goto(base + "/admin-test.html", { waitUntil: "domcontentloaded" });
      await oldLoadRequested;
      await racePage.evaluate(() => {
        window.__adminAuthChange("SIGNED_OUT", null);
        window.__adminAuthChange("SIGNED_IN", {
          email: "admin@example.test", roles: ["admin"], app_metadata: { roles: ["admin"] }
        });
      });
      const racePrice = racePage.locator('[data-stage-label="finishes"]');
      await racePrice.fill("Rascunho da sessão atual");
      await racePrice.press("Tab");
      const oldResponse = racePage.waitForResponse(response => response.url().endsWith("/api/configuration"));
      releaseOldLoad();
      await (await oldResponse).finished();
      await racePage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await racePrice.inputValue(), "Rascunho da sessão atual", "obsolete settings cannot overwrite a newer session's draft");
      assert.equal(configurationRequests, 2, "each session requested settings once");
      console.log("M2D_ADMIN_AUTH_LOAD_RACE PASS");
    } finally {
      releaseOldLoad();
      await racePage.close();
    }

    const identityPage = await browser.newPage();
    let identityConfigurationRequests = 0;
    await identityPage.addInitScript(() => { window.__holdInitialAdminUser = true; });
    identityPage.on("request", request => {
      if (request.url().endsWith("/api/configuration")) identityConfigurationRequests++;
    });
    try {
      await identityPage.goto(base + "/admin-test.html", { waitUntil: "domcontentloaded" });
      await identityPage.waitForFunction(() => window.__initialUserRequested);
      await identityPage.evaluate(() => {
        window.__adminAuthChange("SIGNED_OUT", null);
        window.__releaseInitialAdminUser();
      });
      await identityPage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await identityPage.locator("#editorPanel").isHidden(), true, "a stale initial identity cannot reopen the editor");
      assert.equal(identityConfigurationRequests, 0, "a stale initial identity cannot request configuration");
      console.log("M2D_ADMIN_INITIAL_IDENTITY_RACE PASS");
    } finally {
      await identityPage.close();
    }

    assert.deepEqual(errors, [], "v5 admin Save fixture has no uncaught browser errors");
    await page.close();
    console.log("admin native v5 browser save: PASS");
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}
main().catch((err) => { console.error(err); process.exitCode = 1; server.close(); });
