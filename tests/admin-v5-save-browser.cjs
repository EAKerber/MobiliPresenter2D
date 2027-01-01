const { selectAdminSection } = require("./ci/admin-navigation.cjs");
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
const initialHandles = current.materialGroups.find(group => group.id === "handles-all")?.materialIds || [];
const selectedInitialHandle = current.handleProducts.find(product => initialHandles.includes(product.id));
assert.ok(selectedInitialHandle, "fixture includes an available initial handle");
current.initialState.handleId = selectedInitialHandle.priceEntryId;
current = administrationV5.normalize(current);
let putCount = 0;
let lastPut = null;
let forceConflict = false;
let rejectNextV5Save = false;
let failNextV5SaveWithServiceUnavailable = false;
let wrongReadback = false;
let tamperNextReadback = false;
let configurationGetStatus = null;
const stub = [
  'const admin = { email: "admin@example.test", roles: ["admin"], app_metadata: { roles: ["admin"] } };',
  'export async function getUser() { if (Object.hasOwn(window, "__currentAdminUser")) return window.__currentAdminUser; if (window.__holdInitialAdminUser) { window.__initialUserRequested = true; return await new Promise(resolve => { window.__releaseInitialAdminUser = () => resolve(admin); }); } return admin; }',
  'export async function handleAuthCallback() { return null; }',
  'export async function login() { if (window.__holdLogin) { window.__loginRequested = true; return await new Promise((_, reject) => { window.__rejectHeldLogin = () => reject(new Error("synthetic login failure")); }); } if (window.__rejectIdentity) throw new Error("private provider diagnostic"); return admin; }',
  'export async function logout() { return null; }',
  'export function onAuthChange(callback) { window.__adminAuthChange = callback; return () => {}; }',
  'export async function requestPasswordRecovery() { if (window.__rejectIdentity) throw new Error("private provider diagnostic"); return null; }',
  'export async function recoverPassword() { if (window.__rejectIdentity) throw new Error("private provider diagnostic"); return admin; }',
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
      if (forceConflict) {
        forceConflict = false;
        current = administrationV5.normalize({
          ...current,
          revision: current.revision + 1,
          stages: current.stages.map((stage) => stage.id === "finishes"
            ? { ...stage, label: "Acabamentos concorrentes" }
            : stage)
        });
      }
      if (lastPut.revision !== current.revision) {
        json({ error: "revision_conflict" }, 409);
        return;
      }
      if (lastPut.schemaVersion !== administrationV5.SCHEMA) {
        json({ error: "schema_downgrade_forbidden" }, 409);
        return;
      }
      if (rejectNextV5Save) {
        rejectNextV5Save = false;
        json({ error: "invalid_v5_configuration", message: "fixture rejected this V5 save" }, 422);
        return;
      }
      if (failNextV5SaveWithServiceUnavailable) {
        failNextV5SaveWithServiceUnavailable = false;
        json({ message: "A API está temporariamente indisponível." }, 503);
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
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {})
  });
  try {
    const authPage = await browser.newPage();
    try {
      await authPage.addInitScript(() => { window.__currentAdminUser = null; window.__rejectIdentity = true; });
      await authPage.goto(base + "/admin-test.html", { waitUntil: "networkidle" });
      const copy = await authPage.evaluate(() => window.CASA_UI_COPY.admin.authentication);
      await authPage.locator("#emailInput").fill("admin@example.test");
      await authPage.locator("#passwordInput").fill("synthetic-password");
      await authPage.locator('#loginForm button[type="submit"]').click();
      await authPage.waitForFunction(message => document.querySelector("#loginMessage")?.textContent === message, copy.loginFallback);
      await authPage.evaluate(() => { window.__holdLogin = true; });
      await authPage.locator('#loginForm button[type="submit"]').click();
      await authPage.waitForFunction(() => window.__loginRequested);
      const submit = authPage.locator('#loginForm button[type="submit"]');
      assert.equal(await submit.isDisabled(), true);
      assert.equal(await submit.evaluate(el => getComputedStyle(el).cursor), "wait");
      await authPage.evaluate(() => window.__rejectHeldLogin());
      await authPage.waitForFunction(() => !document.querySelector('#loginForm button[type="submit"]').disabled);
      assert.equal(await submit.isEnabled(), true);
      await authPage.locator("#recoveryButton").click();
      await authPage.waitForFunction(message => document.querySelector("#loginMessage")?.textContent === message, copy.recoveryFallback);
      await authPage.goto(base + "/admin-test.html?auth-test=1#recovery_token=synthetic", { waitUntil: "networkidle" });
      await authPage.locator("#newPasswordInput").fill("synthetic-password");
      await authPage.locator('#passwordActionForm button[type="submit"]').click();
      await authPage.waitForFunction(message => document.querySelector("#loginMessage")?.textContent === message, copy.updatePasswordFallback);
    } finally {
      await authPage.close();
    }
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto(base + "/admin-test.html", { waitUntil: "networkidle" });
    await page.waitForSelector('[data-hierarchy-stage="finishes"] [data-hierarchy-group="cabinet-finishes"]');
    const loadStateCopy = await page.evaluate(() => window.CASA_UI_COPY.admin.loadState);
    const publicationSaveCopy = await page.evaluate(() => window.CASA_UI_COPY.admin.publication);
    assert.equal(await page.locator("#saveMessage").textContent(), loadStateCopy.version5Loaded,
      "native v5 settings announce the validated published state");

    await selectAdminSection(page, "stages");
    // Expand a real hierarchy disclosure to measure its rendered options.
    const contrastDetails = page.locator(".hierarchy-choice-options")
      .filter({ has: page.locator('.hierarchy-choice-option[data-available="true"]') }).first();
    assert.ok(await contrastDetails.count(), "fixture has a hierarchy with available choices");
    const wasOpen = await contrastDetails.evaluate((details) => details.open);
    if (!wasOpen) await contrastDetails.locator("summary").click();
    // Read computed pairs from the actual V5 editor in both supported themes.
    const initialTheme = await page.evaluate(() => window.CASA_UI_THEME.getMode());
    try {
      for (const theme of ["light", "dark"]) {
        await page.evaluate((mode) => window.CASA_UI_THEME.setMode(mode), theme);
        await page.waitForFunction((mode) => document.documentElement.dataset.theme === mode, theme);
        const pairs = await page.evaluate(() => {
          const parse = (value) => {
            const numbers = value.match(/[\d.]+/g)?.map(Number);
            return numbers && numbers.length >= 3 ? [numbers[0], numbers[1], numbers[2], numbers[3] ?? 1] : null;
          };
          const blend = (fg, bg) => bg.map((v, i) => fg[i] * fg[3] + v * (1 - fg[3]));
          const luminance = (rgb) => {
            const c = rgb.map((v) => { const n = v / 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; });
            return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
          };
          const measure = (selector) => {
            const el = [...document.querySelectorAll(selector)].find((node) => {
              const s = getComputedStyle(node), b = node.getBoundingClientRect();
              return s.visibility === "visible" && b.width > 0 && b.height > 0;
            });
            if (!el) return { selector, missing: true };
            const chain = [];
            for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n));
            let bg = [255, 255, 255];
            const uncertain = chain.some((s) => s.backgroundImage !== "none" || s.opacity !== "1" || s.filter !== "none" || s.mixBlendMode !== "normal");
            for (const style of chain) { const c = parse(style.backgroundColor); if (c) bg = blend(c, bg); }
            const fg = parse(getComputedStyle(el).color);
            if (!fg) return { selector, missing: true };
            const a = luminance(bg), b = luminance(blend(fg, bg));
            return { selector, uncertain, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
          };
          const pairs = [".stage-card__number", ".hierarchy-name", ".hierarchy-choice-options summary",
            ".admin-tab.is-active", ".admin-tab:not(.is-active)",
            'details[open] .hierarchy-choice-option[data-available="true"]',
            'details[open] .hierarchy-choice-option[data-available="true"] small'].map(measure);

          const status = document.querySelector("#saveMessage");
          if (!status) throw new Error("Admin status surface missing");
          const originalKind = status.getAttribute("data-kind");
          try {
            for (const kind of ["info", "success", "error"]) {
              status.setAttribute("data-kind", kind);
              pairs.push({ ...measure("#saveMessage"), selector: "#saveMessage[" + kind + "]" });
            }
          } finally {
            if (originalKind === null) status.removeAttribute("data-kind");
            else status.setAttribute("data-kind", originalKind);
          }
          return pairs;
        });
        console.log("M2D_ADMIN_EDITOR_CONTRAST", theme, JSON.stringify(pairs));
        for (const pair of pairs) {
          assert.ok(!pair.missing && !pair.uncertain, theme + " " + pair.selector + " has a measurable solid surface");
          assert.ok(pair.ratio >= 4.5, theme + " " + pair.selector + " contrast " + pair.ratio);
        }
      }
    } finally {
      await page.evaluate((mode) => window.CASA_UI_THEME.setMode(mode), initialTheme);
      if (!wasOpen) await contrastDetails.locator("summary").click();
    }

    const requiredStagePolicy = await page.evaluate(() =>
      window.CASA_UI_COPY.admin.stages.requiredAvailabilityPolicy
    );
    const assertNamedCheckbox = async (control, name) => {
      assert.equal(await control.getAttribute("aria-label"), name, "control has the domain-specific accessible name");
      assert.equal(await page.getByRole("checkbox", { name, exact: true }).count(), 1,
        "the named control is exposed once as a checkbox");
    };
    const stageCopy = await page.evaluate(() => window.CASA_UI_COPY.admin.stages);
    for (const stageId of ["modules", "summary"]) {
      const toggle = page.locator(`[data-stage-enabled="${stageId}"]`);
      assert.equal(await toggle.isDisabled(), true, `${stageId} stage availability is required`);
      const stage = current.stages.find(item => item.id === stageId);
      await assertNamedCheckbox(toggle, stageCopy.availabilityAriaLabel.replace("{stage}", stage.label));
      const reasonId = await toggle.getAttribute("aria-describedby");
      assert.ok(reasonId, `${stageId} disabled availability explains its policy to assistive technology`);
      assert.equal(await page.locator(`#${reasonId}`).textContent(), requiredStagePolicy,
        `${stageId} availability reason matches the visible policy note`);
    }

    assert.equal(await page.locator("#persistHandlesButton").isHidden(), true, "v3-only repair action must stay hidden for v5");
    await selectAdminSection(page, "pricing");
    const publicationCopy = await page.evaluate(() => window.CASA_UI_COPY.admin.pricing.viewerBasePricePublication);
    const publicationToggle = page.locator('[data-viewer-base-price-publication]');
    const publicationNote = page.locator("#viewer-base-price-publication-note");
    assert.equal(await page.locator("#saveMessage").getAttribute("role"), "status");
    assert.equal(await page.locator("#saveMessage").getAttribute("aria-live"), "polite");
    assert.equal(await publicationToggle.getAttribute("aria-describedby"), "viewer-base-price-publication-note");
    assert.equal(await publicationToggle.isDisabled(), false, "a validated V5 source enables editing the publication draft");
    assert.equal(await publicationToggle.isChecked(), false, "base-price publication remains off by default");
    assert.equal(await page.getByRole("checkbox", { name: publicationCopy.label, exact: true }).count(), 1,
      "V5 publication permission has the catalog label as its exact accessible checkbox name");
    assert.equal(await page.getByRole("switch", { name: publicationCopy.label, exact: true }).count(), 0,
      "publication permission remains a checkbox, distinct from availability switches");
    assert.equal(await publicationNote.textContent(), publicationCopy.explanation, "enabled-state explanation comes from the shared copy catalog");
    await publicationToggle.check();
    assert.equal(await page.locator("#saveMessage").textContent(), publicationCopy.enabledDraft, "enabling the option explains that this changes only the draft");
    assert.equal(await page.locator("#saveMessage").getAttribute("data-kind"), "info", "draft feedback is informational");
    assert.equal(putCount, 0, "changing the switch alone never publishes or saves");
    await publicationToggle.uncheck();
    assert.equal(await page.locator("#saveMessage").textContent(), publicationCopy.disabledDraft, "disabling the option explains the draft-only removal");
    assert.equal(await page.locator("#saveMessage").getAttribute("data-kind"), "info", "draft feedback is informational");
    assert.equal(putCount, 0, "turning the switch off also requires explicit Save");
    const cocoa = page.locator('input[data-price-role="frontFinishAdjustment"][data-price-id="cocoa"]');
    const type = page.locator('[data-price-rule-type][data-price-role="frontFinishAdjustment"][data-price-id="cocoa"]');
    const itemBase = page.locator('input[data-price-role="itemBase"][data-price-id="module-01"]');
    assert.equal(await itemBase.count(), 1, "Admin exposes the module base-price field");
    const originalBase = await itemBase.inputValue();
    await itemBase.fill("-1");
    await itemBase.press("Tab");
    const errorId = await itemBase.getAttribute("aria-describedby");
    assert.ok(errorId, "invalid price has a field-specific description");
    const fieldError = page.locator(".pricing-field-error").filter({ hasText: /./ });
    assert.equal(await fieldError.count(), 1);
    const errorText = await fieldError.textContent();
    await publicationToggle.check();
    assert.equal(await page.locator("#saveMessage").textContent(), publicationCopy.enabledDraft);
    assert.equal(await fieldError.textContent(), errorText, "other notices preserve the field error");
    assert.equal(await itemBase.getAttribute("aria-invalid"), "true");
    await publicationToggle.uncheck();
    await itemBase.fill(originalBase);
    await itemBase.press("Tab");
    assert.equal(await itemBase.getAttribute("aria-invalid"), null);
    assert.equal(await fieldError.count(), 0);
    assert.equal(putCount, 0, "validation never publishes");
    await type.focus();
    await type.selectOption("amount");
    assert.equal(await page.locator("#saveMessage").getAttribute("data-kind"), "info",
      "a pricing type reset is a draft notice, not a completed save");
    assert.equal(putCount, 0, "changing pricing type does not publish");
    assert.equal(await type.evaluate((el) => el === document.activeElement), true, "price type retains focus after rendering");
    await cocoa.fill("12.34");
    await cocoa.press("Tab");
    await itemBase.fill("1234.56");
    await itemBase.press("Tab");
    let releasePut, sawPut;
    const heldPut = new Promise(resolve => { releasePut = resolve; });
    const requestedPut = new Promise(resolve => { sawPut = resolve; });
    await page.route("**/api/configuration", async route => {
      if (route.request().method() === "PUT") {
        sawPut();
        await heldPut;
      }
      await route.continue();
    });
    await page.locator("#saveButton").click();
    await requestedPut;
    try {
      assert.equal(await itemBase.isDisabled(), true, "draft inputs cannot change while publication is pending");
      assert.equal(await type.isDisabled(), true, "pricing type cannot change while publication is pending");
      assert.equal(await page.locator("#editorPanel").getAttribute("aria-busy"), "true");
    } finally {
      releasePut();
    }
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(await page.locator("#saveMessage").getAttribute("role"), "status", "confirmed publication returns to polite status");
    await page.unroute("**/api/configuration");
    assert.equal(await itemBase.isEnabled(), true, "draft inputs are restored after publication");
    assert.equal(lastPut.schemaVersion, administrationV5.SCHEMA, "native v5 payload, never flattened");
    assert.equal(lastPut.pricing.roles.frontFinishAdjustment.cocoa.type, "amount");
    assert.equal(lastPut.pricing.roles.itemBase["module-01"].type, "amount");
    assert.equal(lastPut.pricing.roles.itemBase["module-01"].cents, 123456);
    assert.equal(current.pricing.roles.frontFinishAdjustment.cocoa.cents, 1234);
    assert.equal(current.pricing.roles.itemBase["module-01"].cents, 123456);
    assert.equal(putCount, 1);
    assert.equal(await page.locator("#persistHandlesButton").isHidden(), true);
    assert.equal(await page.locator("#revisionLabel").textContent(), "Versão " + current.revision + " · editor hierárquico");

    // Reload from the persisted V5 fixture to prove the typed price returns to the editor.
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector('[data-hierarchy-stage="finishes"] [data-hierarchy-group="cabinet-finishes"]');
    await selectAdminSection(page, "pricing");
    const reloadedCocoaPrice = page.locator('input[data-price-role="frontFinishAdjustment"][data-price-id="cocoa"]');
    const reloadedCocoaType = page.locator('[data-price-rule-type][data-price-role="frontFinishAdjustment"][data-price-id="cocoa"]');
    const reloadedItemBase = page.locator('input[data-price-role="itemBase"][data-price-id="module-01"]');
    assert.equal(await reloadedCocoaType.inputValue(), "amount",
      "fresh Admin readback restores the authored V5 pricing type");
    assert.equal(await reloadedCocoaPrice.inputValue(), "12.34",
      "fresh Admin readback restores the authored V5 price value");
    assert.equal(await reloadedCocoaPrice.locator("xpath=..").locator(".pricing-unit").textContent(), "R$");
    assert.equal(await reloadedCocoaPrice.locator("xpath=..").locator(".pricing-basis").count(), 0,
      "amount readback has no stale percentage basis");
    assert.equal(await reloadedItemBase.inputValue(), "1234.56",
      "fresh Admin readback restores the authored V5 base price");
    assert.equal(putCount, 1, "reloading the persisted price performs no additional write");
    await selectAdminSection(page, "stages");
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

    const hierarchyFixtureOutput = process.env.ADMIN_V5_HIERARCHY_FIXTURE_OUTPUT;
    if (hierarchyFixtureOutput) {
      assert.equal(current.schemaVersion, administrationV5.SCHEMA);
      assert.deepEqual(administrationV5.validate(current, configuration, catalog, priceBook, scene), []);
      const finishes = current.stages.find((stage) => stage.id === "finishes");
      assert.deepEqual(finishes.groups.map((group) => group.id), ["stone", "cabinet-finishes"]);
      assert.deepEqual(finishes.groups[0].sections.map((section) => section.id), ["stone-packages", "stone-skirting", "handles"]);
      assert.deepEqual(finishes.groups[0].sections[2].itemIds, ["handles-all"]);
      fs.mkdirSync(path.dirname(hierarchyFixtureOutput), { recursive: true });
      fs.writeFileSync(hierarchyFixtureOutput, JSON.stringify(current, null, 2));
      console.log("M2D_ADMIN_V5_HIERARCHY_FIXTURE_READY " + hierarchyFixtureOutput);
    }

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

    await selectAdminSection(page, "finishes");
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
    const moduleAssociation = page.locator(`[data-finish-module="cocoa:${removedModuleId}"]`);
    const finishLabel = current.materials.find(item => item.id === "cocoa").label;
    const moduleLabel = catalog.modules.find(item => item.entityId === removedModuleId).referenceLabel;
    const windowCopy = await page.evaluate(() => window.CASA_UI_COPY.admin.finishes);
    const associationName = windowCopy.moduleAvailabilityAriaLabel
      .replace("{finish}", finishLabel).replace("{module}", moduleLabel);
    await assertNamedCheckbox(moduleAssociation, associationName);
    assert.notEqual(associationName, windowCopy.customerAvailabilityAriaLabel.replace("{finish}", finishLabel),
      "module association and customer availability have different meanings");
    await moduleAssociation.uncheck();
    assert.equal(putCount, 5, "changing finish scope and module availability remains an unsaved draft");
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.deepEqual(lastPut.finishes.find((finish) => finish.id === "cocoa"), expectedCocoaFinish,
      "explicit V5 save sends the selected finish scope and module associations");
    assert.deepEqual(current.finishes.find((finish) => finish.id === "cocoa"), expectedCocoaFinish,
      "normalized V5 write/readback retains finish availability");
    assert.equal(putCount, 6);

    await page.reload({ waitUntil: "networkidle" });
    await selectAdminSection(page, "finishes");
    await page.waitForSelector('[data-finish-scope="cocoa"]');
    assert.equal(await page.locator('[data-finish-scope="cocoa"]').inputValue(), "local",
      "reloading Admin reads back the persisted local finish scope");
    assert.equal(await page.locator(`[data-finish-module="cocoa:${removedModuleId}"]`).isChecked(), false,
      "reloading Admin reads back the removed module association");
    assert.deepEqual(current.finishes.find((finish) => finish.id === "cocoa"), expectedCocoaFinish);

    // DOM-001 / TST-002: one native V5 object-authoring round-trip.
    // Use a fixture-only detail image from the existing scene asset selector.
    const beforeObjectEdit = structuredClone(current);
    const objectId = catalog.modules[0].entityId;
    const object = page.locator(`[data-object-id="${objectId}"]`);
    const objectCopy = {
      title: "Módulo de teste V5",
      description: "Descrição de teste preservada após salvar.",
      benefits: ["Benefício A", "Benefício B"],
      components: ["Componente A", "Componente B"],
      requirements: ["Requisito A", "Requisito B"]
    };
    const fields = {
      title: "title", description: "description", benefits: "benefits",
      components: "components", requirements: "requirements"
    };
    const inputValue = (value) => Array.isArray(value) ? value.join("\n") : value;
    await selectAdminSection(page, "objects");
    await page.locator("#objectSelector").selectOption("0");
    await object.waitFor();
    const objectFieldLabels = await page.evaluate(() => window.CASA_UI_COPY.admin.objectContentFields);
    const objectFieldNames = {
      title: objectFieldLabels.publicName,
      description: objectFieldLabels.description,
      benefits: objectFieldLabels.benefitsPerLine,
      components: objectFieldLabels.componentsPerLine,
      requirements: objectFieldLabels.requirementsPerLine
    };
    for (const [field, selector] of Object.entries(fields)) {
      const textbox = object.getByRole("textbox", { name: objectFieldNames[field], exact: true });
      assert.equal(await textbox.count(), 1, field + " is discoverable by its catalog accessible name");
      await textbox.fill(inputValue(objectCopy[field]));
    }
    await page.locator('[data-object-tab="assets"]').click();
    const assetCard = page.locator(`[data-asset-object-id="${objectId}"]`);
    const sceneImage = assetCard.locator('[data-object-asset="imageAsset"]');
    const detailImage = assetCard.locator('[data-object-asset="detailImageAsset"]');
    const maskImage = assetCard.locator('[data-object-asset="maskAsset"]');
    assert.equal(await sceneImage.isDisabled(), false, "scene object permits a scene-image selection");
    assert.equal(await detailImage.isDisabled(), false, "scene object permits a detail-asset selection");
    assert.equal(await maskImage.isDisabled(), false, "scene object permits a mask selection");
    const sceneImageChoice = await sceneImage.locator("option").evaluateAll((options, previous) =>
      options.map((option) => option.value).find((value) => value && value !== previous),
      beforeObjectEdit.objectAssets[objectId].imageAsset);
    const detailChoice = await detailImage.locator("option").evaluateAll((options, previous) =>
      options.map((option) => option.value).find((value) => value && value !== previous),
      beforeObjectEdit.objectAssets[objectId].detailImageAsset);
    const maskChoice = await maskImage.locator("option").evaluateAll((options, previous) =>
      options.map((option) => option.value).find((value) => value && value !== previous),
      beforeObjectEdit.objectAssets[objectId].maskAsset);
    assert.ok(sceneImageChoice, "fixture exposes an alternative existing scene image");
    assert.ok(detailChoice, "fixture exposes an alternative existing scene detail asset");
    assert.ok(maskChoice, "fixture exposes an alternative existing scene mask");
    await sceneImage.selectOption(sceneImageChoice);
    await detailImage.selectOption(detailChoice);
    await maskImage.selectOption(maskChoice);
    assert.equal(putCount, 6, "object text and all three asset edits remain a draft before Save");
    assert.deepEqual(current, beforeObjectEdit, "draft edits do not change persisted fixture data");

    const expectedObjectSave = administrationV5.normalize({
      ...beforeObjectEdit,
      revision: beforeObjectEdit.revision + 1,
      objects: { ...beforeObjectEdit.objects, [objectId]: objectCopy },
      objectAssets: {
        ...beforeObjectEdit.objectAssets,
        [objectId]: {
          ...beforeObjectEdit.objectAssets[objectId],
          imageAsset: sceneImageChoice,
          detailImageAsset: detailChoice,
          maskAsset: maskChoice
        }
      }
    });
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, 7);
    assert.equal(lastPut.schemaVersion, administrationV5.SCHEMA);
    assert.deepEqual(lastPut.objects[objectId], objectCopy, "PUT carries all five authored object fields");
    assert.equal(lastPut.objectAssets[objectId].imageAsset, sceneImageChoice);
    assert.equal(lastPut.objectAssets[objectId].detailImageAsset, detailChoice);
    assert.equal(lastPut.objectAssets[objectId].maskAsset, maskChoice);
    assert.deepEqual(current, expectedObjectSave,
      "normalized V5 write/readback changes only the selected object, three asset paths and revision");

    await page.reload({ waitUntil: "networkidle" });
    await selectAdminSection(page, "objects");
    await page.locator("#objectSelector").selectOption("0");
    await page.locator('[data-object-tab="content"]').click();
    for (const [field, selector] of Object.entries(fields)) {
      assert.equal(await object.locator(`[data-object-${selector}]`).inputValue(), inputValue(objectCopy[field]),
        "fresh Admin reload preserves " + field);
    }
    await page.locator('[data-object-tab="assets"]').click();
    assert.equal(await sceneImage.inputValue(), sceneImageChoice, "fresh reload preserves selected scene image");
    assert.equal(await detailImage.inputValue(), detailChoice, "fresh reload preserves selected detail asset");
    assert.equal(await maskImage.inputValue(), maskChoice, "fresh reload preserves selected scene mask");
    assert.equal(putCount, 7, "reload never issues an extra write");

    // Non-scene catalog choices must not expose editable scene asset controls.
    const choices = [
      ...catalog.modules.map((item) => item.entityId),
      ...catalog.accessories.map((item) => item.entityId),
      ...catalog.services.map((item) => item.id),
      ...catalog.options.handles.map((item) => item.id),
      ...catalog.options.stonePackages.map((item) => item.id)
    ];
    const nonSceneIndex = choices.findIndex((id) => !scene.entities.some((entity) => entity.id === id));
    assert.ok(nonSceneIndex >= 0, "fixture includes a non-scene catalog choice");
    await page.locator("#objectSelector").selectOption(String(nonSceneIndex));
    const nonSceneAssets = page.locator(`[data-asset-object-id="${choices[nonSceneIndex]}"] [data-object-asset]`);
    assert.equal(await nonSceneAssets.count(), 3);
    for (const control of await nonSceneAssets.all()) {
      assert.equal(await control.isDisabled(), true, "non-scene asset control remains disabled");
      assert.ok(await control.getAttribute("aria-describedby"), "disabled asset control has a policy description");
    }
    assert.equal(putCount, 7);

    // DOM-001 / TST-002: independently authored initial state and nominal
    // dimensions in the native V5 stage editor. No published data is touched.
    const beforeInitialEdit = structuredClone(current);
    const moduleId = catalog.modules[0].entityId;
    const viewerModuleId = catalog.modules[1].entityId;
    const serviceId = catalog.services.find((item) =>
      beforeInitialEdit.stages.some((stage) => stage.groups.some((group) =>
        group.sections.some((section) => section.itemIds.includes(item.id)))))?.id;
    assert.ok(serviceId, "fixture contains a placed catalog service");
    await selectAdminSection(page, "stages");
    const configControl = (id) => page.locator(`[data-initial-configurator-entity="${id}"]`);
    const viewerControl = (id) => page.locator(`[data-initial-viewer-entity="${id}"]`);
    const serviceControl = page.locator(`[data-initial-service="${serviceId}"]`);
    const axisControl = (axis) => page.locator(`[data-module-dimension="${moduleId}"][data-dimension-axis="${axis}"]`);
    const initialCopy = await page.evaluate(() => window.CASA_UI_COPY.admin.nominalDimensions);
    const stateCopy = await page.evaluate(() => window.CASA_UI_COPY.admin.initialState);
    const entityLabel = async control => control.evaluate(element =>
      element.closest("[data-hierarchy-item]").querySelector(".hierarchy-item__heading strong").textContent);
    const configName = stateCopy.entityVisibilityAriaLabel.replace("{item}", await entityLabel(configControl(moduleId)));
    const viewerName = stateCopy.viewerVisibilityAriaLabel.replace("{item}", await entityLabel(viewerControl(viewerModuleId)));
    const serviceName = stateCopy.serviceActiveAriaLabel.replace("{item}", await entityLabel(serviceControl));
    assert.equal(new Set([configName, viewerName, serviceName]).size, 3, "initial-state meanings have distinct names");
    await assertNamedCheckbox(configControl(moduleId), configName);
    await assertNamedCheckbox(viewerControl(viewerModuleId), viewerName);
    await assertNamedCheckbox(serviceControl, serviceName);
    const nextConfig = !beforeInitialEdit.initialState.entities[moduleId];
    const nextViewer = !beforeInitialEdit.initialState.viewerEntities[viewerModuleId];
    const nextService = !beforeInitialEdit.initialState.services.includes(serviceId);
    assert.equal(await configControl(moduleId).isChecked(), beforeInitialEdit.initialState.entities[moduleId]);
    assert.equal(await viewerControl(viewerModuleId).isChecked(), beforeInitialEdit.initialState.viewerEntities[viewerModuleId]);
    assert.equal(await serviceControl.isChecked(), !nextService);
    await configControl(moduleId).press("Space");
    assert.equal(await configControl(moduleId).isChecked(), nextConfig,
      "Space toggles the initial Configurator visibility checkbox");
    assert.equal(await viewerControl(moduleId).isChecked(), beforeInitialEdit.initialState.viewerEntities[moduleId],
      "Configurator visibility cannot overwrite the independent Viewer control");
    await viewerControl(viewerModuleId).press("Space");
    assert.equal(await viewerControl(viewerModuleId).isChecked(), nextViewer,
      "Space toggles the independent initial Viewer visibility checkbox");
    assert.equal(await configControl(viewerModuleId).isChecked(), beforeInitialEdit.initialState.entities[viewerModuleId],
      "Viewer visibility cannot overwrite the independent Configurator control");
    await serviceControl.press("Space");
    assert.equal(await serviceControl.isChecked(), nextService,
      "Space toggles the separate initial service selection checkbox");
    assert.equal(await configControl(serviceId).count(), 0, "a service is not an entity visibility control");
    assert.equal(await viewerControl(serviceId).count(), 0, "a service is not a Viewer module");
    assert.equal(await page.locator(`[data-module-dimension="${serviceId}"]`).count(), 0,
      "a service has no nominal module dimension fields");
    const originalDimensions = beforeInitialEdit.moduleDimensions[moduleId];
    const expectedDimensions = {};
    for (const axis of ["width", "height", "depth"]) {
      const input = axisControl(axis);
      const accessibleName = await input.getAttribute("aria-label");
      assert.ok(accessibleName?.trim(), axis + " dimension has an accessible name");
      assert.equal(await page.getByRole("spinbutton", { name: accessibleName, exact: true }).count(), 1,
        axis + " dimension is discoverable by its accessible name");
      assert.equal(Number(await input.inputValue()), originalDimensions[axis]);
      assert.equal(await input.getAttribute("min"), "1");
      assert.equal(await input.getAttribute("max"), "5000");
      assert.equal(await input.getAttribute("step"), "0.1");
      // Exercise all three distinct guards on a representative axis each.
      const invalid = { width: "0", height: "5001", depth: "12.34" }[axis];
      await input.fill(invalid);
      await input.press("Tab");
      assert.equal(Number(await input.inputValue()), originalDimensions[axis], axis + " invalid edit restores the last valid value");
      assert.equal(await page.locator("#saveMessage").textContent(), initialCopy.invalidValueMessage);
      assert.equal(await page.locator("#saveMessage").getAttribute("data-kind"), "error");
      const valid = originalDimensions[axis] <= 4999.9
        ? Math.round((originalDimensions[axis] + 0.1) * 10) / 10
        : Math.round((originalDimensions[axis] - 0.1) * 10) / 10;
      await input.fill(String(valid));
      await input.press("Tab");
      expectedDimensions[axis] = valid;
    }
    const expectedInitialState = {
      ...beforeInitialEdit.initialState,
      entities: { ...beforeInitialEdit.initialState.entities, [moduleId]: nextConfig },
      viewerEntities: { ...beforeInitialEdit.initialState.viewerEntities, [viewerModuleId]: nextViewer },
      services: nextService ? [...beforeInitialEdit.initialState.services, serviceId]
        : beforeInitialEdit.initialState.services.filter((id) => id !== serviceId)
    };
    assert.equal(putCount, 7, "initial state and dimension edits are draft-only");
    assert.deepEqual(current, beforeInitialEdit, "draft and rejected input cannot mutate stored V5");
    const expectedInitialSave = administrationV5.normalize({
      ...beforeInitialEdit,
      revision: beforeInitialEdit.revision + 1,
      initialState: expectedInitialState,
      moduleDimensions: { ...beforeInitialEdit.moduleDimensions, [moduleId]: expectedDimensions }
    });
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, 8);
    assert.equal(lastPut.schemaVersion, administrationV5.SCHEMA);
    assert.equal(lastPut.revision, beforeInitialEdit.revision);
    assert.deepEqual(lastPut.initialState, expectedInitialState, "native V5 PUT preserves independent initial state");
    assert.deepEqual(lastPut.moduleDimensions[moduleId], expectedDimensions, "native V5 PUT carries all three valid axes");
    assert.deepEqual(current, expectedInitialSave,
      "normalized save changes only selected initial state, nominal dimensions and revision");

    await page.reload({ waitUntil: "networkidle" });
    await selectAdminSection(page, "stages");
    assert.equal(await configControl(moduleId).isChecked(), nextConfig);
    assert.equal(await viewerControl(moduleId).isChecked(), beforeInitialEdit.initialState.viewerEntities[moduleId]);
    assert.equal(await viewerControl(viewerModuleId).isChecked(), nextViewer);
    assert.equal(await configControl(viewerModuleId).isChecked(), beforeInitialEdit.initialState.entities[viewerModuleId]);
    assert.equal(await serviceControl.isChecked(), nextService);
    for (const axis of ["width", "height", "depth"]) {
      assert.equal(Number(await axisControl(axis).inputValue()), expectedDimensions[axis], axis + " survives fresh readback");
    }
    assert.equal(putCount, 8, "initial-state reload never writes");
    assert.deepEqual(current, expectedInitialSave);
    console.log("M2D_ADMIN_INITIAL_STATE_ROUNDTRIP " + JSON.stringify({
      moduleId, viewerModuleId, serviceId, axes: Object.keys(expectedDimensions),
      rejected: ["below-min", "above-max", "fractional-step"],
      draftOnly: true, nativeV5: true, fullDocumentEqual: true, reload: true
    }));
    console.log("M2D_ADMIN_INITIAL_STATE_KEYBOARD " + JSON.stringify({
      key: "Space", controls: ["configurator", "viewer", "service"]
    }));

    // DOM-001 / TST-002: create and remove a synthetic material with real
    // cross-references to front/stone groups, a handle and typed pricing.
    const beforeMaterial = structuredClone(current);
    const materialId = "material-fixture-v5";
    const materialLabel = "Material fixture V5";
    assert.ok(!beforeMaterial.materials.some(item => item.id === materialId));
    const handleId = beforeMaterial.handleProducts[0].id;
    const materialCard = page.locator(`#materialsList [data-material-id="${materialId}"]`);
    const materialTarget = (id) => materialCard.locator(`[data-material-target="${id}"]`);
    const findMaterial = async () => {
      // Read-only pagination through the real library controls after reload.
      const next = page.locator("#materialPager button").last();
      while (!(await materialCard.count()) && await next.isEnabled()) await next.click();
      assert.equal(await materialCard.count(), 1, "material exists in the paginated library");
    };
    await selectAdminSection(page, "finishes");
    page.once("dialog", dialog => dialog.accept(materialLabel));
    await page.locator("#addMaterialButton").click();
    await materialCard.waitFor();
    // Editing a material name must leave the next field reachable by Tab.
    const materialName = materialCard.locator("[data-material-label]");
    await materialName.fill("Nome temporário");
    await materialName.press("Tab");
    assert.equal(await materialCard.locator("[data-material-color]").evaluate(el => el === document.activeElement), true,
      "leaving the material name preserves keyboard focus on the next field");
    await materialName.fill(materialLabel);
    await materialName.press("Tab");
    const noColor = materialCard.locator("[data-material-no-color]");
    const color = materialCard.locator("[data-material-color]");
    const kind = materialCard.locator("[data-material-kind]");
    const texture = materialCard.locator("[data-material-texture]");
    assert.equal(await noColor.isDisabled(), true, "solid material cannot have null color");
    assert.ok(await noColor.getAttribute("aria-describedby"), "disabled state explains its policy");
    assert.equal(await color.inputValue(), "#cbbcaa");
    const texturePath = await texture.locator("option").evaluateAll(options =>
      options.map(option => option.value).find(value => value));
    assert.ok(texturePath, "fixture has an existing texture asset");
    await kind.selectOption("texture");
    await texture.selectOption(texturePath);
    await noColor.check();
    assert.equal(await color.isDisabled(), true, "texture with no color disables base color");
    assert.ok(await color.getAttribute("aria-describedby"));
    const openTargets = async () => {
      const details = materialCard.locator("details.material-targets");
      if (!(await details.getAttribute("open")) && !(await details.evaluate(element => element.open))) {
        await details.locator("summary").click();
      }
    };
    await openTargets();
    assert.equal(await materialTarget("fronts-all").isChecked(), true);
    await materialTarget("stone-all").check();
    assert.equal(await materialTarget("stone-all").evaluate(el => el === document.activeElement), true,
      "material target retains keyboard focus after dependent controls render");
    assert.equal(await materialCard.locator("details.material-targets").evaluate(el => el.open), true,
      "material targets stay expanded after a selection");
    await openTargets();
    await materialTarget("handle:" + handleId).check();
    assert.equal(await materialTarget("handle:" + handleId).evaluate(el => el === document.activeElement), true,
      "the next target remains focused after the update");
    assert.equal(putCount, 8, "creation and target changes stay in the draft");
    assert.deepEqual(current, beforeMaterial, "material draft does not mutate persistence");

    const expectedMaterial = {
      id: materialId, label: materialLabel, kind: "texture", color: null,
      textureAsset: texturePath, textureSize: "cover",
      groupIds: ["fronts-all", "stone-all"], locked: false
    };
    const expectedCreated = structuredClone(beforeMaterial);
    expectedCreated.revision++;
    expectedCreated.materials.push(expectedMaterial);
    for (const group of expectedCreated.materialGroups) {
      if (expectedMaterial.groupIds.includes(group.id)) group.materialIds.push(materialId);
    }
    expectedCreated.handleProducts.find(item => item.id === handleId).materialIds.push(materialId);
    expectedCreated.finishes.push({
      id: materialId, enabled: false, scope: "global",
      moduleIds: catalog.modules.map(item => item.entityId)
    });
    expectedCreated.pricing.roles.frontFinishAdjustment[materialId] = {
      type: "percentage", bps: 0, basis: "eligible-module-base"
    };
    expectedCreated.pricing.roles.globalAdjustment[materialId] = { type: "amount", cents: 0 };
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, 9);
    assert.equal(lastPut.schemaVersion, administrationV5.SCHEMA);
    assert.deepEqual(current, administrationV5.normalize(expectedCreated),
      "material save preserves entire V5 document, adds only intended material and dependent references");

    await page.reload({ waitUntil: "networkidle" });
    await selectAdminSection(page, "finishes");
    await findMaterial();
    assert.equal(await kind.inputValue(), "texture");
    assert.equal(await texture.inputValue(), texturePath);
    assert.equal(await noColor.isChecked(), true);
    assert.equal(await color.isDisabled(), true);
    await openTargets();
    for (const target of ["fronts-all", "stone-all", "handle:" + handleId]) {
      assert.equal(await materialTarget(target).isChecked(), true, target + " persists after reload");
    }
    await selectAdminSection(page, "pricing");
    for (const role of ["frontFinishAdjustment", "globalAdjustment"]) {
      assert.equal(await page.locator(`input[data-price-role="${role}"][data-price-id="${materialId}"]`).inputValue(), "0.00",
        role + " has an explicit zero price after reload");
    }
    await selectAdminSection(page, "finishes");
    await materialCard.locator(`[data-remove-material="${materialId}"]`).click();
    assert.equal(await materialCard.count(), 0, "removed material is absent from draft library");
    assert.equal(putCount, 9, "removal does not write before explicit Save");
    assert.deepEqual(current, administrationV5.normalize(expectedCreated));
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, 10);
    assert.equal(lastPut.schemaVersion, administrationV5.SCHEMA);
    const expectedRemoved = administrationV5.normalize({ ...beforeMaterial, revision: beforeMaterial.revision + 2 });
    assert.deepEqual(current, expectedRemoved,
      "removal cleans material, groups, handle association, finish and dynamic price rules, preserving all preexisting data");
    await page.reload({ waitUntil: "networkidle" });
    await selectAdminSection(page, "finishes");
    const nextMaterialPage = page.locator("#materialPager button").last();
    for (;;) {
      assert.equal(await materialCard.count(), 0, "removed material stays absent on every reloaded page");
      if (!(await nextMaterialPage.isEnabled())) break;
      await nextMaterialPage.click();
    }
    await selectAdminSection(page, "pricing");
    assert.equal(await page.locator(`[data-price-id="${materialId}"]`).count(), 0, "removed material has no residual price controls");
    assert.equal(putCount, 10, "material reload is read-only");
    assert.deepEqual(current, expectedRemoved);
    console.log("M2D_ADMIN_MATERIAL_LIFECYCLE " + JSON.stringify({
      materialId, handleId, targets: expectedMaterial.groupIds, texturePath,
      create: true, draftOnly: true, fullDocumentEqual: true,
      remove: true, referencesCleaned: true, reload: true
    }));

    // Persist a real availability edit and the reconciled initial finish.
    const beforeAvailability = structuredClone(current);
    const originalFinishId = beforeAvailability.initialState.finishId;
    const frontGroup = beforeAvailability.materialGroups.find(group => group.id === "fronts-all");
    const eligible = beforeAvailability.finishes.filter(finish =>
      finish.enabled && finish.scope === "global" && frontGroup.materialIds.includes(finish.id));
    assert.ok(eligible.length > 1, "fixture has an alternative enabled global finish");
    assert.ok(eligible.some(finish => finish.id === originalFinishId));
    const fallbackFinishId = eligible.find(finish => finish.id !== originalFinishId).id;
    const availabilityToggle = page.locator(`[data-finish-enabled="${originalFinishId}"]`);
    const findFinish = async () => {
      const previous = page.locator("#finishAvailabilityPager button").first();
      const next = page.locator("#finishAvailabilityPager button").last();
      while (await previous.isEnabled()) await previous.click();
      while (!(await availabilityToggle.count()) && await next.isEnabled()) await next.click();
      assert.equal(await availabilityToggle.count(), 1);
    };
    await selectAdminSection(page, "finishes");
    await findFinish();
    const initialSelector = page.locator("[data-initial-finish]");
    const finishCopy = await page.evaluate(() => window.CASA_UI_COPY.admin.finishes);
    const finishName = current.materials.find(item => item.id === originalFinishId).label;
    await assertNamedCheckbox(availabilityToggle, finishCopy.customerAvailabilityAriaLabel.replace("{finish}", finishName));
    assert.equal(await initialSelector.inputValue(), originalFinishId);
    await availabilityToggle.uncheck();
    assert.equal(await initialSelector.inputValue(), fallbackFinishId, "disabled default reconciles immediately");
    assert.deepEqual(await initialSelector.locator("option").evaluateAll(options => options.map(option => option.value)),
      eligible.filter(finish => finish.id !== originalFinishId).map(finish => finish.id));
    assert.equal(putCount, 10, "availability and default remain a draft");
    assert.deepEqual(current, beforeAvailability);
    const expectedAvailability = administrationV5.normalize({
      ...beforeAvailability,
      revision: beforeAvailability.revision + 1,
      finishes: beforeAvailability.finishes.map(finish => finish.id === originalFinishId
        ? { ...finish, enabled: false } : finish),
      initialState: { ...beforeAvailability.initialState, finishId: fallbackFinishId }
    });
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, 11);
    assert.equal(lastPut.schemaVersion, administrationV5.SCHEMA);
    assert.deepEqual(current, expectedAvailability, "native V5 save changes only availability, reconciled default and revision");
    await page.reload({ waitUntil: "networkidle" });
    await selectAdminSection(page, "finishes");
    await findFinish();
    assert.equal(await availabilityToggle.isChecked(), false);
    assert.equal(await initialSelector.inputValue(), fallbackFinishId);
    assert.equal(putCount, 11, "fresh availability readback does not write");
    assert.deepEqual(current, expectedAvailability);
    console.log("M2D_ADMIN_FINISH_AVAILABILITY_ROUNDTRIP " + JSON.stringify({
      originalFinishId, fallbackFinishId, draftOnly: true, fullDocumentEqual: true, reload: true
    }));

    // CMP-017: persist public handle availability independently from
    // material associations and the selected initial handle.
    const beforeHandleAvailability = structuredClone(current);
    const handlesGroupBefore = beforeHandleAvailability.materialGroups.find(group => group.id === "handles-all");
    assert.ok(handlesGroupBefore, "fixture has the public handle eligibility group");
    const selectedInitialHandleId = beforeHandleAvailability.initialState.handleId;
    assert.notEqual(selectedInitialHandleId, "none", "fixture has a selected initial handle");
    const handleToToggle = beforeHandleAvailability.handleProducts.find(product =>
      handlesGroupBefore.materialIds.includes(product.id)
      && product.priceEntryId === selectedInitialHandleId);
    assert.ok(handleToToggle, "fixture has an available handle matching the initial selection");
    const handleAvailabilityToggle = page.locator(`[data-handle-availability="${handleToToggle.id}"]`);
    const handleTargetPager = page.locator("#materialTargetPager");
    const findHandleAvailabilityToggle = async () => {
      const previous = handleTargetPager.locator("button").first();
      const next = handleTargetPager.locator("button").last();
      while (await previous.isEnabled()) await previous.click();
      while (!(await handleAvailabilityToggle.count()) && await next.isEnabled()) await next.click();
      assert.equal(await handleAvailabilityToggle.count(), 1, "selected handle has an availability control");
    };
    const initialHandleSelector = page.locator("[data-initial-handle]");
    const findInitialHandleSelector = async () => {
      const previous = handleTargetPager.locator("button").first();
      const next = handleTargetPager.locator("button").last();
      while (await previous.isEnabled()) await previous.click();
      while (!(await initialHandleSelector.count()) && await next.isEnabled()) await next.click();
      assert.equal(await initialHandleSelector.count(), 1, "initial handle selector is available on its material page");
    };
    await selectAdminSection(page, "finishes");
    await findHandleAvailabilityToggle();
    assert.equal(await handleAvailabilityToggle.isChecked(), true);
    const handleAvailabilityWriteCount = putCount;
    await handleAvailabilityToggle.uncheck();
    assert.equal(await handleAvailabilityToggle.evaluate(el => el === document.activeElement), true,
      "handle availability retains focus after the material panels update");
    assert.equal(await handleAvailabilityToggle.isChecked(), false);
    await findInitialHandleSelector();
    assert.equal(await initialHandleSelector.inputValue(), "none", "unavailable initial handle reconciles to Definir depois");
    assert.equal((await initialHandleSelector.locator('option[value="none"]').innerText()).trim(), "Definir depois");
    assert.equal(putCount, handleAvailabilityWriteCount, "handle availability edit remains draft-only");
    assert.deepEqual(current, beforeHandleAvailability, "handle availability draft does not mutate stored V5");
    const handlesAfterDisable = handlesGroupBefore.materialIds.filter(id => id !== handleToToggle.id);
    const expectedHandleDisabled = administrationV5.normalize({
      ...beforeHandleAvailability,
      revision: beforeHandleAvailability.revision + 1,
      materialGroups: beforeHandleAvailability.materialGroups.map(group => group.id === "handles-all"
        ? { ...group, materialIds: handlesAfterDisable } : group),
      initialState: { ...beforeHandleAvailability.initialState, handleId: "none" }
    });
    assert.equal(expectedHandleDisabled.initialState.handleId, "none");
    assert.deepEqual(expectedHandleDisabled.pricing, beforeHandleAvailability.pricing,
      "invalidating the initial handle does not change pricing");
    assert.deepEqual(expectedHandleDisabled.handleProducts, beforeHandleAvailability.handleProducts,
      "public availability does not change the handle's material associations");
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, handleAvailabilityWriteCount + 1);
    assert.deepEqual(current, expectedHandleDisabled,
      "native V5 save changes only handle eligibility and revision");
    await page.reload({ waitUntil: "networkidle" });
    await selectAdminSection(page, "finishes");
    await findHandleAvailabilityToggle();
    assert.equal(await handleAvailabilityToggle.isChecked(), false, "fresh readback preserves disabled handle availability");
    await findInitialHandleSelector();
    assert.equal(await initialHandleSelector.inputValue(), "none",
      "fresh readback retains the safe initial-handle fallback");
    assert.equal((await initialHandleSelector.locator('option[value="none"]').innerText()).trim(), "Definir depois");
    assert.deepEqual(current, expectedHandleDisabled);
    assert.deepEqual(current.handleProducts, beforeHandleAvailability.handleProducts);
    assert.deepEqual(current.pricing, beforeHandleAvailability.pricing);
    assert.equal(putCount, handleAvailabilityWriteCount + 1, "handle availability reload is read-only");

    const handleAvailabilityOnWriteCount = putCount;
    await handleAvailabilityToggle.check();
    assert.equal(await handleAvailabilityToggle.isChecked(), true);
    assert.equal(putCount, handleAvailabilityOnWriteCount, "reenabling handle availability remains draft-only");
    assert.deepEqual(current, expectedHandleDisabled);
    const expectedHandleEnabled = administrationV5.normalize({
      ...expectedHandleDisabled,
      revision: expectedHandleDisabled.revision + 1,
      materialGroups: expectedHandleDisabled.materialGroups.map(group => group.id === "handles-all"
        ? { ...group, materialIds: [...group.materialIds, handleToToggle.id] } : group)
    });
    assert.deepEqual(expectedHandleEnabled.handleProducts, beforeHandleAvailability.handleProducts);
    assert.deepEqual(expectedHandleEnabled.pricing, beforeHandleAvailability.pricing);
    assert.equal(expectedHandleEnabled.initialState.handleId, "none",
      "reenabling availability does not silently restore the previous initial choice");
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, handleAvailabilityOnWriteCount + 1);
    assert.deepEqual(current, expectedHandleEnabled,
      "reenabling handle changes only public eligibility and revision");
    await page.reload({ waitUntil: "networkidle" });
    await selectAdminSection(page, "finishes");
    await findHandleAvailabilityToggle();
    assert.equal(await handleAvailabilityToggle.isChecked(), true, "fresh readback preserves reenabled handle availability");
    await findInitialHandleSelector();
    assert.equal(await initialHandleSelector.inputValue(), "none",
      "fresh readback preserves the explicit Definir depois fallback");
    assert.deepEqual(current, expectedHandleEnabled);
    assert.deepEqual(current.handleProducts, beforeHandleAvailability.handleProducts);
    assert.equal(putCount, handleAvailabilityOnWriteCount + 1, "handle availability reenable reload is read-only");
    console.log("M2D_ADMIN_HANDLE_AVAILABILITY_ROUNDTRIP " + JSON.stringify({
      handleId: handleToToggle.id, transitions: [true, false, true],
      draftOnly: true, explicitSave: true, fullDocumentEqual: true,
      associationsUnchanged: true, initialHandleReconciledToNone: true, reload: true
    }));

    // DOM-001 / TST-002: real dependency/event editor and native V5
    // persistence. All rules and values belong only to the local fixture.
    const beforeRules = structuredClone(current);
    const rulesPutCount = putCount;
    const dependencyList = page.locator("#dependenciesList");
    const eventList = page.locator("#eventsList");
    const select = (card, attribute) => card.locator(`[data-${attribute}]`);
    const dependencyCard = id => dependencyList.locator(`[data-dependency-id="${id}"]`);
    const eventCard = id => eventList.locator(`[data-event-id="${id}"]`);
    const dependencyIds = () => dependencyList.locator("[data-dependency-id]").evaluateAll(nodes => nodes.map(node => node.dataset.dependencyId));
    const eventIds = () => eventList.locator("[data-event-id]").evaluateAll(nodes => nodes.map(node => node.dataset.eventId));
    const addRule = async (button, ids) => {
      const before = await ids();
      await page.locator(button).click();
      const after = await ids();
      const added = after.filter(id => !before.includes(id));
      assert.equal(after.length, before.length + 1);
      assert.equal(added.length, 1);
      return added[0];
    };
    const rejectedDraft = async (message) => {
      await page.locator("#saveButton").click();
      const feedback = await page.evaluate(() => window.CASA_UI_COPY.admin.publication.compatiblePayloadRejected);
      await page.waitForFunction(message => {
        const status = document.querySelector("#saveMessage");
        return status?.dataset.kind === "error" && status.textContent.includes(message);
      }, feedback);
      assert.ok(!(await page.locator("#saveMessage").textContent()).includes(message), "internal validation diagnostics must remain private");
      assert.equal(putCount, rulesPutCount, "invalid rule cannot issue a PUT");
      assert.deepEqual(current, beforeRules, "invalid rule cannot alter persistence");
    };
    await selectAdminSection(page, "rules");
    const dependencyId = await addRule("#addDependencyButton", dependencyIds);
    const dependency = dependencyCard(dependencyId);
    const [requiredA, requiredB, dependent] = catalog.modules.slice(0, 3).map(module => module.entityId);
    await select(dependency, "dependency-dependent").selectOption(dependent);
    await select(dependency, "dependency-requires").selectOption([dependent]);
    await rejectedDraft("invalid dependency: " + dependencyId);
    await select(dependency, "dependency-requires").selectOption([requiredA, requiredB]);
    const requirements = await select(dependency, "dependency-requires").locator("option:checked").evaluateAll(options => options.map(option => option.value));
    assert.deepEqual(new Set(requirements), new Set([requiredA, requiredB]));
    const reverseId = await addRule("#addDependencyButton", dependencyIds);
    await select(dependencyCard(reverseId), "dependency-dependent").selectOption(requiredA);
    await select(dependencyCard(reverseId), "dependency-requires").selectOption([dependent]);
    await rejectedDraft("dependency cycle is not allowed");
    const removeDependency = dependencyCard(reverseId).locator("[data-remove-dependency]");
    await removeDependency.focus(); await removeDependency.press("Enter");
    assert.equal(await select(dependencyCard(dependencyId), "dependency-dependent").evaluate(el => el === document.activeElement), true,
      "removing a dependency restores focus to the neighboring rule");
    assert.equal(await dependencyCard(reverseId).count(), 0);

    const dimensionId = await addRule("#addEventButton", eventIds);
    const dimensionEvent = eventCard(dimensionId);
    // The freshly added rule initially targets the same axis as the legacy
    // depth event. Its collision must be rejected before the provider boundary.
    assert.ok(beforeRules.events.some(rule => rule.action === "set-depth" && rule.targetId === "module-07"));
    assert.notEqual(await select(dimensionEvent, "event-dimension").inputValue(), "depth");
    await select(dimensionEvent, "event-target").selectOption("module-07");
    await select(dimensionEvent, "event-dimension").selectOption("depth");
    await rejectedDraft("conflicting event target: " + dimensionId);
    await select(dimensionEvent, "event-target").selectOption(dependent);
    await select(dimensionEvent, "event-dimension").selectOption("width");
    await select(dimensionEvent, "event-trigger").selectOption(requiredA);
    await select(dimensionEvent, "event-when").selectOption("enabled");
    await select(dimensionEvent, "event-value").fill("5001");
    await select(dimensionEvent, "event-value").press("Tab");
    await rejectedDraft("invalid event: " + dimensionId);
    await select(dimensionEvent, "event-value").fill("420");
    await select(dimensionEvent, "event-value").press("Tab");

    const stateId = await addRule("#addEventButton", eventIds);
    const stateEvent = eventCard(stateId);
    await select(stateEvent, "event-action").focus();
    await select(stateEvent, "event-action").selectOption("set-enabled");
    assert.equal(await select(stateEvent, "event-action").evaluate((el) => el === document.activeElement), true, "event action retains focus after rendering");
    assert.equal(await select(stateEvent, "event-dimension").count(), 0);
    assert.equal(await select(stateEvent, "event-value").count(), 0);
    assert.equal(await select(stateEvent, "event-depth").count(), 0);
    await select(stateEvent, "event-action").selectOption("set-dimension");
    assert.ok(Number(await select(stateEvent, "event-value").inputValue()) >= 1, "dimension starts with a valid value");
    await select(stateEvent, "event-action").selectOption("set-enabled");
    await select(stateEvent, "event-trigger").selectOption(requiredA);
    await select(stateEvent, "event-target").selectOption(requiredA);
    await rejectedDraft("invalid event: " + stateId);
    const serviceTrigger = catalog.services.find(service => service.id === "move-stone").id;
    await select(stateEvent, "event-trigger").selectOption(serviceTrigger);
    await select(stateEvent, "event-target").selectOption(requiredB);
    await select(stateEvent, "event-when").selectOption("enabled");
    await select(stateEvent, "event-enabled").selectOption("true");

    const legacy = beforeRules.events.find(rule => rule.action === "set-depth");
    const legacyValue = legacy.valueMm === 420 ? 421 : 420;
    await select(eventCard(legacy.id), "event-depth").fill(String(legacyValue));
    await select(eventCard(legacy.id), "event-depth").press("Tab");
    const newDependency = { id: dependencyId, dependentId: dependent, requires: requirements };
    const newDimension = { id: dimensionId, triggerId: requiredA, when: "enabled", action: "set-dimension",
      targetId: dependent, dimension: "width", valueMm: 420 };
    const newState = { id: stateId, triggerId: serviceTrigger, when: "enabled", action: "set-enabled",
      targetId: requiredB, enabled: true };
    const expectedRules = administrationV5.normalize({
      ...beforeRules, revision: beforeRules.revision + 1,
      dependencies: [...beforeRules.dependencies, newDependency],
      events: [...beforeRules.events.map(rule => rule.id === legacy.id ? { ...rule, valueMm: legacyValue } : rule),
        newDimension, newState]
    });
    assert.equal(putCount, rulesPutCount, "valid and invalid rule edits stay draft-only");
    assert.deepEqual(current, beforeRules);
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, rulesPutCount + 1);
    assert.equal(lastPut.schemaVersion, administrationV5.SCHEMA);
    assert.deepEqual(lastPut.dependencies, expectedRules.dependencies);
    assert.deepEqual(lastPut.events, expectedRules.events, "native payload contains only fields of the selected action");
    assert.deepEqual(current, expectedRules, "save changes only intended rule fields and revision");

    await page.reload({ waitUntil: "networkidle" });
    await selectAdminSection(page, "rules");
    assert.equal(await select(dependency, "dependency-dependent").inputValue(), dependent);
    assert.deepEqual(await select(dependency, "dependency-requires").locator("option:checked").evaluateAll(options => options.map(option => option.value)), requirements);
    for (const [attribute, value] of [["event-action","set-dimension"],["event-trigger",requiredA],["event-when","enabled"],["event-target",dependent],["event-dimension","width"],["event-value","420"]]) {
      assert.equal(await select(dimensionEvent, attribute).inputValue(), value);
    }
    for (const [attribute, value] of [["event-action","set-enabled"],["event-trigger",serviceTrigger],["event-when","enabled"],["event-target",requiredB],["event-enabled","true"]]) {
      assert.equal(await select(stateEvent, attribute).inputValue(), value);
    }
    assert.equal(await select(stateEvent, "event-value").count(), 0);
    assert.equal(await select(stateEvent, "event-dimension").count(), 0);
    assert.equal(await select(eventCard(legacy.id), "event-depth").inputValue(), String(legacyValue));
    assert.equal(putCount, rulesPutCount + 1, "rule reload does not write");
    assert.deepEqual(current, expectedRules);

    const rulesFixtureOutput = process.env.ADMIN_V5_RULES_FIXTURE_OUTPUT;
    if (rulesFixtureOutput) {
      assert.equal(current.schemaVersion, administrationV5.SCHEMA);
      assert.deepEqual(current, expectedRules, "rules fixture is the exact Admin save and readback");
      assert.deepEqual(administrationV5.validate(current, configuration, catalog, priceBook, scene), []);
      fs.mkdirSync(path.dirname(rulesFixtureOutput), { recursive: true });
      fs.writeFileSync(rulesFixtureOutput, JSON.stringify(current, null, 2));
      console.log("M2D_ADMIN_V5_RULES_FIXTURE_READY " + rulesFixtureOutput);
    }

    await dependency.locator("[data-remove-dependency]").click();
    const removeDimension = dimensionEvent.locator("[data-remove-event]");
    await removeDimension.focus(); await removeDimension.press("Enter");
    assert.equal(await select(stateEvent, "event-action").evaluate(el => el === document.activeElement), true,
      "removing an event restores focus to the neighboring rule");
    await stateEvent.locator("[data-remove-event]").click();
    await select(eventCard(legacy.id), "event-depth").fill(String(legacy.valueMm));
    await select(eventCard(legacy.id), "event-depth").press("Tab");
    assert.equal(putCount, rulesPutCount + 1);
    assert.deepEqual(current, expectedRules);
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, rulesPutCount + 2);
    const restoredRules = administrationV5.normalize({ ...beforeRules, revision: beforeRules.revision + 2 });
    assert.deepEqual(current, restoredRules, "removal and legacy restoration preserve all preexisting fields");
    await page.reload({ waitUntil: "networkidle" });
    await selectAdminSection(page, "rules");
    assert.deepEqual(await dependencyIds(), beforeRules.dependencies.map(rule => rule.id));
    assert.deepEqual(await eventIds(), beforeRules.events.map(rule => rule.id));
    assert.equal(await select(eventCard(legacy.id), "event-depth").inputValue(), String(legacy.valueMm));
    assert.equal(putCount, rulesPutCount + 2);
    console.log("M2D_ADMIN_RULES_ROUNDTRIP " + JSON.stringify({
      dependencyId, dimensionId, stateId, legacyId:legacy.id,
      rejected:["self-dependency","cycle","duplicate-dimension-target","out-of-range-dimension","self-state-event"],
      draftOnly:true, nativeV5:true, fullDocumentEqual:true, reload:true, restored:true
    }));

    await selectAdminSection(page, "stages");
    const beforeConcurrentSave = structuredClone(current);
    const concurrentStageLabel = "Acabamentos concorrentes";
    const conflictWriteCount = putCount;
    await page.locator('[data-stage-label="finishes"]').fill("Acabamentos rejeitados");
    forceConflict = true;
    await page.locator("#saveButton").click();
    await page.waitForFunction((copy) => document.querySelector("#saveMessage")?.textContent.includes(copy),
      publicationSaveCopy.publishConflict);
    assert.equal(await page.locator("#saveMessage").getAttribute("data-kind"), "error",
      "a concurrent revision conflict is exposed as an error");
    assert.equal(await page.locator('[data-stage-label="finishes"]').inputValue(), "Acabamentos rejeitados",
      "the local draft remains visible until the user reloads");
    assert.equal(putCount, conflictWriteCount + 1, "the stale save issues exactly one request");
    assert.equal(lastPut.revision, beforeConcurrentSave.revision, "the attempted write carries the stale revision");
    assert.equal(lastPut.stages.find((stage) => stage.id === "finishes").label, "Acabamentos rejeitados",
      "the rejected request contains the visible stale draft");
    assert.equal(current.revision, beforeConcurrentSave.revision + 1, "the competing save advances the stored revision");
    assert.equal(current.stages.find((s) => s.id === "finishes").label, concurrentStageLabel,
      "the fixture retains the competing session's document");
    assert.notEqual(current.stages.find((s) => s.id === "finishes").label, "Acabamentos rejeitados",
      "the stale draft does not overwrite the competing save");
    assert.deepEqual(administrationV5.validate(current, configuration, catalog, priceBook, scene), [],
      "the competing document remains a valid V5 configuration");

    await page.getByRole("button", { name: "Comparar com a publicação atual" }).click();
    await page.getByText("Há alterações sobrepostas ou uma revisão incompatível.", { exact: false }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Aplicar ao rascunho" }).isVisible(), false);
    assert.equal(await page.locator('[data-stage-label="finishes"]').inputValue(), "Acabamentos rejeitados");
    assert.equal(putCount, conflictWriteCount + 1, "overlapping changes never write");
    const conflictReloadWriteCount = putCount;
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector('[data-stage-label="finishes"]');
    assert.equal(await page.locator('[data-stage-label="finishes"]').inputValue(), concurrentStageLabel,
      "reload reads the concurrent document from storage");
    assert.equal(putCount, conflictReloadWriteCount, "reloading after conflict does not write the concurrent document again");
    console.log("M2D_ADMIN_V5_CONCURRENT_CONFLICT " + JSON.stringify({
      status: 409, staleDraftPreservedUntilReload: true, competingRevisionRetained: true,
      competingValueReadAfterReload: true, reloadWithoutWrite: true
    }));
    wrongReadback = true;
    await page.locator('[data-stage-label="finishes"]').fill("Publicação sem confirmação");
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("releitura v5 não corresponde"));
    assert.equal(putCount, 17);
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
    const serviceAlert = page.getByRole("alert");
    assert.equal(await serviceAlert.count(), 1, "service load failure is exposed as one accessible alert");
    assert.equal(await serviceAlert.isVisible(), true, "service load alert is visible");
    assert.equal(await serviceAlert.getAttribute("aria-atomic"), "true", "the full load error is announced");
    assert.ok((await serviceAlert.textContent()).includes(loadStateCopy.configurationLoadFailure),
      "accessible service alert contains the catalog error copy");
    const retryButton = page.locator("#adminServiceError button");
    assert.equal(await retryButton.textContent(), loadStateCopy.retryLoad,
      "retry control label comes from the shared Admin load-state catalog");
    await retryButton.focus();
    await retryButton.press("Enter");
    await page.waitForFunction(() => {
      const button = document.querySelector("#adminServiceError button");
      return button && !button.disabled && document.activeElement === button;
    });
    assert.equal(await retryButton.evaluate(button => button === document.activeElement), true,
      "a repeated failed retry returns keyboard focus to the replacement retry");
    configurationGetStatus = null;
    await retryButton.click();
    await page.waitForFunction((copy) => document.getElementById("adminServiceError")?.hidden
      && !document.getElementById("editorPanel")?.hidden
      && document.getElementById("saveMessage")?.textContent === copy,
    loadStateCopy.version5Loaded);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "adminEditorHeading",
      "successful retry returns keyboard focus to the editor heading");
    assert.equal(await page.locator("#saveMessage").getAttribute("role"), "status", "save feedback has status semantics");
    assert.equal(await page.locator("#saveMessage").getAttribute("aria-atomic"), "true",
      "save feedback is announced as a complete message");
    const fixtureOutput = process.env.ADMIN_V5_FIXTURE_OUTPUT;
    if (fixtureOutput) {
      assert.equal(current.schemaVersion, administrationV5.SCHEMA);
      assert.equal(current.pricing.roles.itemBase["module-01"]?.type, "amount");
      assert.equal(current.pricing.roles.itemBase["module-01"]?.cents, 123456);
      assert.deepEqual(administrationV5.validate(current, configuration, catalog, priceBook, scene), []);
      fs.mkdirSync(path.dirname(fixtureOutput), { recursive: true });
      fs.writeFileSync(fixtureOutput, JSON.stringify(current, null, 2));
      console.log("M2D_ADMIN_V5_BUYER_FIXTURE_READY " + fixtureOutput);
    }
    // CMP-017 / DOM-009: public base-price permission is a separate,
    // explicitly saved policy; it does not alter price rules or initial choices.
    wrongReadback = false;
    const beforePricePublication = structuredClone(current);
    const pricePublicationToggle = page.locator("[data-viewer-base-price-publication]");
    await selectAdminSection(page, "pricing");
    assert.equal(await pricePublicationToggle.isChecked(), beforePricePublication.viewerPricePublication?.enabled === true);
    const publicationWriteCount = putCount;
    await pricePublicationToggle.check();
    assert.equal(putCount, publicationWriteCount, "enabling public prices stays a draft until explicit Save");
    assert.deepEqual(current, beforePricePublication, "draft permission never writes the published V5 document");
    const expectedPublicationCandidate = administrationV5.normalize({
      ...beforePricePublication,
      viewerPricePublication: { enabled: true }
    });
    rejectNextV5Save = true;
    await page.locator("#saveButton").click();
    await page.waitForFunction(message => document.querySelector("#saveMessage")?.textContent === message,
      await page.evaluate(() => window.CASA_UI_COPY.admin.publication.hierarchyPublishFallback));
    assert.ok(!(await page.locator("#saveMessage").textContent()).includes("fixture rejected"),
      "provider diagnostics are never shown as publication feedback");
    assert.equal(await page.locator("#saveMessage").getAttribute("data-kind"), "error",
      "server-side V5 rejection is exposed as an error, not success");
    assert.equal(await pricePublicationToggle.isChecked(), true,
      "a rejected publication save preserves the user's draft choice");
    assert.equal(putCount, publicationWriteCount + 1, "the rejected attempt performs exactly one request");
    assert.deepEqual(lastPut, expectedPublicationCandidate, "the server receives the exact draft candidate");
    assert.deepEqual(current, beforePricePublication, "a rejected save leaves the stored V5 document untouched");
    let releasePublication;
    let publicationRequested;
    const publicationHeld = new Promise(resolve => { publicationRequested = resolve; });
    const publicationRelease = new Promise(resolve => { releasePublication = resolve; });
    const holdPublication = async route => {
      if (route.request().method() === "PUT") {
        publicationRequested();
        await publicationRelease;
      }
      await route.continue();
    };
    await page.route("**/api/configuration", holdPublication);
    await page.locator("#saveButton").click();
    await publicationHeld;
    assert.equal(await page.locator("#saveMessage").getAttribute("data-kind"), "progress",
      "a pending publication is exposed as progress");
    assert.equal(await page.locator("#saveButton").isDisabled(), true,
      "publication remains locked while the request is pending");
    releasePublication();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(await page.locator("#saveMessage").getAttribute("data-kind"), "success",
      "confirmed publication replaces progress with success");
    await page.unroute("**/api/configuration", holdPublication);
    assert.equal(putCount, publicationWriteCount + 2, "retrying the same draft persists the permission once");
    assert.deepEqual(lastPut, expectedPublicationCandidate, "the save changes only the publication permission in the authored V5 document");
    const expectedPublishedPermission = administrationV5.normalize({
      ...expectedPublicationCandidate,
      revision: beforePricePublication.revision + 1
    });
    assert.deepEqual(current, expectedPublishedPermission, "the published document preserves every unrelated field");
    assert.deepEqual(current.pricing, beforePricePublication.pricing, "publication permission does not change pricing rules");
    assert.deepEqual(current.initialState, beforePricePublication.initialState, "publication permission does not change initial choices");

    const beforeDisablePricePublication = structuredClone(current);
    const disableWriteCount = putCount;
    await pricePublicationToggle.uncheck();
    assert.equal(putCount, disableWriteCount, "disabling public prices remains a draft until explicit Save");
    const expectedDisabledPublicationCandidate = administrationV5.normalize({
      ...beforeDisablePricePublication,
      viewerPricePublication: { enabled: false }
    });
    await page.route("**/api/configuration", async route => {
      if (route.request().method() === "PUT") await route.fulfill({ status: 409, json: { error: "readback_etag_mismatch" } });
      else await route.continue();
    });
    await page.locator("#saveButton").click();
    await page.waitForFunction(message => document.querySelector("#saveMessage")?.textContent.includes(message), await page.evaluate(() => window.CASA_UI_COPY.admin.publication.publicationOutcomeUnknown));
    await page.unroute("**/api/configuration");

    failNextV5SaveWithServiceUnavailable = true;
    await page.locator("#saveButton").click();
    await page.waitForFunction(message => document.querySelector("#saveMessage")?.textContent === message,
      await page.evaluate(() => window.CASA_UI_COPY.admin.publication.publicationOutcomeUnknown));
    assert.equal(await page.locator("#saveMessage").getAttribute("data-kind"), "error",
      "a transient service failure is exposed as an error, not success");
    assert.equal(await pricePublicationToggle.isChecked(), false,
      "a failed disable save preserves the user's current draft choice");
    assert.equal(await page.locator("#saveButton").isDisabled(), false,
      "the save action becomes available again after the transient failure");
    assert.equal(putCount, disableWriteCount + 1, "the transiently rejected save performs exactly one request");
    assert.deepEqual(lastPut, expectedDisabledPublicationCandidate,
      "the service receives the exact disable candidate before rejecting it");
    assert.deepEqual(current, beforeDisablePricePublication,
      "a transient service failure leaves the stored publication permission untouched");
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, disableWriteCount + 2, "retrying after service recovery persists the same draft once");
    assert.deepEqual(lastPut, expectedDisabledPublicationCandidate,
      "retry uses the unchanged candidate without toggling the user's choice");
    const expectedDisabledPublication = administrationV5.normalize({
      ...expectedDisabledPublicationCandidate,
      revision: beforeDisablePricePublication.revision + 1
    });
    assert.deepEqual(current, expectedDisabledPublication,
      "the recovered save persists the complete document with price publication disabled");
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector('[data-hierarchy-stage="finishes"] [data-hierarchy-group="cabinet-finishes"]');
    await selectAdminSection(page, "pricing");
    assert.equal(await pricePublicationToggle.isChecked(), false, "fresh V5 readback restores the explicit price-publication revocation");
    assert.equal(putCount, publicationWriteCount + 4, "fresh permission readback performs no write");
    assert.deepEqual(current, expectedDisabledPublication);
    const beforeRestorePricePublication = structuredClone(current);
    await pricePublicationToggle.check();
    assert.equal(putCount, publicationWriteCount + 4, "restoring the fixture policy remains draft-only");
    const expectedRestoredPublicationCandidate = administrationV5.normalize({
      ...beforeRestorePricePublication,
      viewerPricePublication: { enabled: true }
    });
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, publicationWriteCount + 5, "restoring the fixture policy performs one explicit save");
    assert.deepEqual(lastPut, expectedRestoredPublicationCandidate);
    const expectedRestoredPublication = administrationV5.normalize({
      ...expectedRestoredPublicationCandidate,
      revision: beforeRestorePricePublication.revision + 1
    });
    assert.deepEqual(current, expectedRestoredPublication, "the synthetic fixture returns to its initial enabled policy");
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector('[data-hierarchy-stage="finishes"] [data-hierarchy-group="cabinet-finishes"]');
    await selectAdminSection(page, "pricing");
    assert.equal(await pricePublicationToggle.isChecked(), true, "fresh readback restores the synthetic fixture's initial policy");
    assert.equal(putCount, publicationWriteCount + 5, "restored permission readback performs no write");
    assert.deepEqual(current, expectedRestoredPublication);
    console.log("M2D_ADMIN_PRICE_PUBLICATION_ROUNDTRIP " + JSON.stringify({
      draftOnly: true, explicitSave: true, fullDocumentEqual: true,
      pricingUnchanged: true, initialStateUnchanged: true, reload: true,
      serviceUnavailable: { draftPreserved: true, storedStateUnchanged: true, retry: true },
      fixtureRestored: true
    }));


    // CMP-017: stage participation is a separate saved policy from initial
    // service selection. Exercise a populated, optional stage only.
    await selectAdminSection(page, "stages");
    const beforeStageAvailability = structuredClone(current);
    const editableStage = beforeStageAvailability.stages.find((stage) =>
      !["modules", "summary"].includes(stage.kind || stage.id)
      && stage.groups.some((group) => group.sections.some((section) => section.itemIds.length > 0))
    );
    assert.ok(editableStage, "fixture contains a populated optional stage");
    const stageId = editableStage.id;
    const nextStageEnabled = !editableStage.enabled;
    const stageAvailabilityToggle = page.locator(`[data-stage-enabled="${stageId}"]`);
    assert.equal(await stageAvailabilityToggle.isDisabled(), false, "populated optional stage availability is editable");
    assert.equal(await stageAvailabilityToggle.isChecked(), editableStage.enabled);
    const serviceStatesBeforeStageEdit = await page.locator("[data-initial-service]").evaluateAll((inputs) =>
      inputs.map((input) => [input.dataset.initialService, input.checked])
    );
    const stageAvailabilityWriteCount = putCount;
    await stageAvailabilityToggle.focus();
    await stageAvailabilityToggle.setChecked(nextStageEnabled);
    assert.equal(await stageAvailabilityToggle.evaluate((el) => el === document.activeElement), true, "stage availability retains focus after rendering");
    assert.equal(putCount, stageAvailabilityWriteCount, "stage availability remains draft-only until explicit Save");
    assert.deepEqual(current, beforeStageAvailability, "stage availability draft does not mutate published V5");
    const expectedStageCandidate = administrationV5.normalize({
      ...beforeStageAvailability,
      stages: beforeStageAvailability.stages.map((stage) =>
        stage.id === stageId ? { ...stage, enabled: nextStageEnabled } : stage
      )
    });
    assert.deepEqual(administrationV5.validate(expectedStageCandidate, configuration, catalog, priceBook, scene), []);
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, stageAvailabilityWriteCount + 1, "explicit Save persists stage availability once");
    assert.deepEqual(lastPut, expectedStageCandidate, "V5 payload changes only the selected stage availability");
    const expectedStageReadback = administrationV5.normalize({
      ...expectedStageCandidate,
      revision: beforeStageAvailability.revision + 1
    });
    assert.deepEqual(current, expectedStageReadback, "saved stage availability preserves the complete V5 document");
    assert.deepEqual(current.initialState, beforeStageAvailability.initialState,
      "stage availability does not change initial service or entity selections");
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector(`[data-hierarchy-stage="${stageId}"]`);
    await selectAdminSection(page, "stages");
    assert.equal(await page.locator(`[data-stage-enabled="${stageId}"]`).isChecked(), nextStageEnabled,
      "fresh Admin readback restores saved stage availability");
    assert.deepEqual(await page.locator("[data-initial-service]").evaluateAll((inputs) =>
      inputs.map((input) => [input.dataset.initialService, input.checked])
    ), serviceStatesBeforeStageEdit, "stage availability readback leaves initial service choices unchanged");
    assert.equal(putCount, stageAvailabilityWriteCount + 1, "stage readback performs no write");
    assert.deepEqual(current, expectedStageReadback);
    const beforeStageReactivation = structuredClone(current);
    assert.equal(await stageAvailabilityToggle.isChecked(), nextStageEnabled);
    const stageReactivationWriteCount = putCount;
    await stageAvailabilityToggle.setChecked(editableStage.enabled);
    assert.equal(putCount, stageReactivationWriteCount, "reactivating a stage also remains draft-only until explicit Save");
    assert.deepEqual(current, beforeStageReactivation, "stage reactivation draft does not mutate published V5");
    const expectedStageReactivationCandidate = administrationV5.normalize({
      ...beforeStageReactivation,
      stages: beforeStageReactivation.stages.map((stage) =>
        stage.id === stageId ? { ...stage, enabled: editableStage.enabled } : stage
      )
    });
    assert.deepEqual(administrationV5.validate(expectedStageReactivationCandidate, configuration, catalog, priceBook, scene), []);
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, stageReactivationWriteCount + 1, "explicit Save persists reactivated stage once");
    assert.deepEqual(lastPut, expectedStageReactivationCandidate, "reactivation payload changes only the selected stage availability");
    const expectedStageReactivationReadback = administrationV5.normalize({
      ...expectedStageReactivationCandidate,
      revision: beforeStageReactivation.revision + 1
    });
    assert.deepEqual(current, expectedStageReactivationReadback, "reactivation preserves the complete V5 document");
    assert.deepEqual(current.initialState, beforeStageReactivation.initialState,
      "reactivating a stage does not change initial service or entity selections");
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector(`[data-hierarchy-stage="${stageId}"]`);
    await selectAdminSection(page, "stages");
    assert.equal(await stageAvailabilityToggle.isChecked(), editableStage.enabled,
      "fresh Admin readback restores the reactivated stage");
    assert.deepEqual(await page.locator("[data-initial-service]").evaluateAll((inputs) =>
      inputs.map((input) => [input.dataset.initialService, input.checked])
    ), serviceStatesBeforeStageEdit, "stage reactivation readback leaves initial service choices unchanged");
    assert.equal(putCount, stageReactivationWriteCount + 1, "reactivation readback performs no write");
    assert.deepEqual(current, expectedStageReactivationReadback);
    console.log("M2D_ADMIN_STAGE_AVAILABILITY_ROUNDTRIP " + JSON.stringify({
      stageId, transitions: [editableStage.enabled, nextStageEnabled, editableStage.enabled],
      draftOnly: true, explicitSave: true, fullDocumentEqual: true,
      initialServiceStatesUnchanged: true, reload: true
    }));

    // CMP-017: revoke the public price permission with keyboard, explicit
    // Save and fresh readback. This is separate from stage availability.
    await selectAdminSection(page, "pricing");
    const beforePriceRevocation = structuredClone(current);
    assert.equal(await pricePublicationToggle.isChecked(), true, "revocation fixture starts with public prices enabled");
    const priceRevocationWriteCount = putCount;
    await pricePublicationToggle.press("Space");
    assert.equal(await pricePublicationToggle.isChecked(), false, "Space reverses the focused publication permission");
    assert.equal(putCount, priceRevocationWriteCount, "keyboard revocation remains draft-only");
    assert.deepEqual(current, beforePriceRevocation, "draft revocation does not mutate published V5");
    const expectedPriceRevocationCandidate = administrationV5.normalize({
      ...beforePriceRevocation,
      viewerPricePublication: { enabled: false }
    });
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, priceRevocationWriteCount + 1, "explicit Save persists the revocation once");
    assert.deepEqual(lastPut, expectedPriceRevocationCandidate, "revocation payload changes only the publication permission");
    const expectedPriceRevocationReadback = administrationV5.normalize({
      ...expectedPriceRevocationCandidate,
      revision: beforePriceRevocation.revision + 1
    });
    assert.deepEqual(current, expectedPriceRevocationReadback, "revocation preserves the complete V5 document");
    assert.deepEqual(current.pricing, beforePriceRevocation.pricing, "revoking publication does not alter price rules");
    assert.deepEqual(current.initialState, beforePriceRevocation.initialState, "revoking publication does not alter initial choices");
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector('[data-hierarchy-stage="finishes"] [data-hierarchy-group="cabinet-finishes"]');
    await selectAdminSection(page, "pricing");
    assert.equal(await pricePublicationToggle.isChecked(), false, "fresh Admin readback restores public prices as disabled");
    assert.equal(putCount, priceRevocationWriteCount + 1, "price revocation readback performs no write");
    assert.deepEqual(current, expectedPriceRevocationReadback);
    console.log("M2D_ADMIN_PRICE_PUBLICATION_REVOCATION_ROUNDTRIP " + JSON.stringify({
      keyboard: "Space", draftOnly: true, explicitSave: true,
      fullDocumentEqual: true, pricingUnchanged: true, initialStateUnchanged: true, reload: true
    }));

    // DOM-009 / CMP-017: keep the three initial commercial choices independent
    // through draft, explicit native-V5 save, and fresh readback.
    const beforeCommercialDefaults = structuredClone(current);
    const commercialWriteCount = putCount;
    const materialTargetPager = page.locator("#materialTargetPager");
    const selectMaterialControl = async (selector) => {
      const previous = materialTargetPager.locator("button").first();
      const next = materialTargetPager.locator("button").last();
      while (await previous.isEnabled()) await previous.click();
      while (!(await page.locator(selector).count()) && await next.isEnabled()) await next.click();
      assert.equal(await page.locator(selector).count(), 1, selector + " is available on its material page");
      return page.locator(selector);
    };
    const accessibleLabel = async (control) => control.evaluate((element) =>
      Array.from(element.labels || []).map((label) => label.textContent.trim()).join(" ").trim()
    );

    await selectAdminSection(page, "finishes");
    const initialFinish = await selectMaterialControl("[data-initial-finish]");
    const initialFinishLabel = await accessibleLabel(initialFinish);
    const finishOptions = await initialFinish.locator("option").evaluateAll((options) =>
      options.map((option) => option.value).filter(Boolean)
    );
    const nextInitialFinish = finishOptions.find((id) => id !== beforeCommercialDefaults.initialState.finishId);
    assert.ok(initialFinishLabel, "initial finish has an accessible name");
    assert.ok(nextInitialFinish, "fixture contains a second eligible initial finish");
    await initialFinish.selectOption(nextInitialFinish);

    const initialHandle = await selectMaterialControl("[data-initial-handle]");
    const initialHandleLabel = await accessibleLabel(initialHandle);
    const handleOptions = await initialHandle.locator("option").evaluateAll((options) =>
      options.map((option) => option.value).filter(Boolean)
    );
    const nextInitialHandle = handleOptions.find((id) => id !== beforeCommercialDefaults.initialState.handleId);
    assert.ok(initialHandleLabel, "initial handle has an accessible name");
    assert.ok(nextInitialHandle, "fixture contains a second eligible initial handle");
    await initialHandle.selectOption(nextInitialHandle);

    const initialStone = await selectMaterialControl("[data-initial-stone]");
    const initialStoneLabel = await accessibleLabel(initialStone);
    const stoneOptions = await initialStone.locator("option").evaluateAll((options) =>
      options.map((option) => option.value).filter(Boolean)
    );
    const nextInitialStone = stoneOptions.find((id) => id !== beforeCommercialDefaults.initialState.stonePackageId);
    assert.ok(initialStoneLabel, "initial stone has an accessible name");
    assert.ok(nextInitialStone, "fixture contains a second eligible initial stone package");
    await initialStone.selectOption(nextInitialStone);

    assert.equal(new Set([initialFinishLabel, initialHandleLabel, initialStoneLabel]).size, 3,
      "finish, handle, and stone defaults have distinct accessible names");
    assert.equal(putCount, commercialWriteCount, "commercial defaults remain draft-only until explicit Save");
    assert.deepEqual(current, beforeCommercialDefaults, "commercial default drafts do not mutate stored V5");
    const expectedCommercialCandidate = administrationV5.normalize({
      ...beforeCommercialDefaults,
      initialState: {
        ...beforeCommercialDefaults.initialState,
        finishId: nextInitialFinish,
        handleId: nextInitialHandle,
        stonePackageId: nextInitialStone
      }
    });
    assert.deepEqual(administrationV5.validate(expectedCommercialCandidate, configuration, catalog, priceBook, scene), [],
      "selected defaults remain valid for the existing catalogue");
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, commercialWriteCount + 1, "one explicit save persists the three defaults together");
    assert.equal(lastPut.schemaVersion, administrationV5.SCHEMA, "defaults remain in the native V5 payload");
    assert.deepEqual(lastPut, expectedCommercialCandidate, "save changes only the three selected defaults");
    const expectedCommercialReadback = administrationV5.normalize({
      ...expectedCommercialCandidate,
      revision: beforeCommercialDefaults.revision + 1
    });
    assert.deepEqual(current, expectedCommercialReadback, "complete V5 readback preserves unrelated configuration");
    assert.deepEqual(current.pricing, beforeCommercialDefaults.pricing, "defaults do not change commercial price rules");
    assert.deepEqual(current.materialGroups, beforeCommercialDefaults.materialGroups,
      "defaults do not change material eligibility");
    assert.deepEqual(current.handleProducts, beforeCommercialDefaults.handleProducts,
      "defaults do not change handle-material associations");

    await page.reload({ waitUntil: "networkidle" });
    await selectAdminSection(page, "finishes");
    const finishReadback = await selectMaterialControl("[data-initial-finish]");
    assert.equal(await finishReadback.inputValue(), nextInitialFinish, "fresh readback restores the initial finish");
    assert.equal(await accessibleLabel(finishReadback), initialFinishLabel);
    const handleReadback = await selectMaterialControl("[data-initial-handle]");
    assert.equal(await handleReadback.inputValue(), nextInitialHandle, "fresh readback restores the initial handle");
    assert.equal(await accessibleLabel(handleReadback), initialHandleLabel);
    const stoneReadback = await selectMaterialControl("[data-initial-stone]");
    assert.equal(await stoneReadback.inputValue(), nextInitialStone, "fresh readback restores the initial stone package");
    assert.equal(await accessibleLabel(stoneReadback), initialStoneLabel);
    assert.equal(putCount, commercialWriteCount + 1, "commercial default readback performs no write");
    assert.deepEqual(current, expectedCommercialReadback);
    console.log("M2D_ADMIN_COMMERCIAL_DEFAULTS_ROUNDTRIP " + JSON.stringify({
      defaults: ["finish", "handle", "stonePackage"], accessibleNames: true,
      draftOnly: true, explicitSave: true, nativeV5: true,
      fullDocumentEqual: true, unrelatedRulesPreserved: true, reload: true
    }));
    const commercialDefaultsFixtureOutput = process.env.ADMIN_V5_COMMERCIAL_DEFAULTS_FIXTURE_OUTPUT;
    if (commercialDefaultsFixtureOutput) {
      assert.equal(current.schemaVersion, administrationV5.SCHEMA);
      assert.deepEqual(administrationV5.validate(current, configuration, catalog, priceBook, scene), []);
      fs.mkdirSync(path.dirname(commercialDefaultsFixtureOutput), { recursive: true });
      fs.writeFileSync(commercialDefaultsFixtureOutput, JSON.stringify(current, null, 2));
      console.log("M2D_ADMIN_V5_COMMERCIAL_DEFAULTS_FIXTURE_READY " + commercialDefaultsFixtureOutput);
    }

    // DOM-009 / CMP-017 / TST-021: preserve an authored content draft across a transient save failure.
    await selectAdminSection(page, "objects");
    await page.locator("#objectSelector").selectOption("0");
    const authoredDescription = object.locator("[data-object-description]");
    const beforeAuthoredFailure = structuredClone(current);
    const authoredDescriptionValue = "Descrição revisada após falha temporária";
    const authoredSaveCount = putCount;
    await authoredDescription.fill(authoredDescriptionValue);
    const tabSwitchWriteCount = putCount;
    await selectAdminSection(page, "stages");
    assert.equal(putCount, tabSwitchWriteCount, "switching Admin tabs does not persist authored content");
    await selectAdminSection(page, "objects");
    await page.locator("#objectSelector").selectOption("0");
    assert.equal(await authoredDescription.inputValue(), authoredDescriptionValue,
      "authored content draft survives switching away from and back to its tab");
    assert.deepEqual(current, beforeAuthoredFailure,
      "switching tabs leaves the persisted V5 fixture unchanged until explicit Save");
    assert.equal(putCount, authoredSaveCount, "authored content stays in the local draft before Save");
    console.log("M2D_ADMIN_AUTHORED_TAB_DRAFT_PRESERVATION PASS");
    failNextV5SaveWithServiceUnavailable = true;
    await page.locator("#saveButton").click();
    await page.waitForFunction(message => document.querySelector("#saveMessage")?.textContent === message,
      await page.evaluate(() => window.CASA_UI_COPY.admin.publication.publicationOutcomeUnknown));
    assert.equal(await page.locator("#saveMessage").getAttribute("aria-live"), "assertive",
      "authored-save feedback remains exposed through the live alert region");
    assert.equal(await page.locator("#saveMessage").getAttribute("role"), "alert",
      "uncertain authored publication is announced as an alert");
    assert.equal(await page.locator("#saveMessage").getAttribute("data-kind"), "error",
      "a failed authored-content save is announced as an error");
    assert.equal(await authoredDescription.inputValue(), authoredDescriptionValue,
      "the user's authored content remains in the editor after a transient failure");
    assert.equal(await page.locator("#saveButton").isDisabled(), false,
      "the authored-content Save action becomes available again after the failure");
    assert.equal(putCount, authoredSaveCount + 1, "the failed authored-content save sends one request");
    assert.equal(lastPut.objects[objectId].description, authoredDescriptionValue,
      "the failed request contains the exact authored field candidate");
    assert.deepEqual(current, beforeAuthoredFailure,
      "a rejected authored-content save does not mutate the persisted V5 fixture");
    const expectedAuthoredCandidate = administrationV5.normalize({
      ...beforeAuthoredFailure,
      objects: {
        ...beforeAuthoredFailure.objects,
        [objectId]: { ...beforeAuthoredFailure.objects[objectId], description: authoredDescriptionValue }
      }
    });
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(await page.locator("#saveMessage").getAttribute("role"), "status",
      "successful retry returns feedback to status semantics");
    const expectedAuthoredReadback = administrationV5.normalize({
      ...expectedAuthoredCandidate,
      revision: beforeAuthoredFailure.revision + 1
    });
    assert.equal(putCount, authoredSaveCount + 2, "retry after service recovery performs one additional save");
    assert.deepEqual(lastPut, expectedAuthoredCandidate,
      "retry submits the unchanged authored candidate without reverting the user's text");
    assert.deepEqual(current, expectedAuthoredReadback,
      "successful retry persists the authored field and preserves the rest of the V5 document");
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector('[data-hierarchy-stage="finishes"] [data-hierarchy-group="cabinet-finishes"]');
    await selectAdminSection(page, "objects");
    await page.locator("#objectSelector").selectOption("0");
    assert.equal(await object.locator("[data-object-description]").inputValue(), authoredDescriptionValue,
      "fresh Admin readback restores the saved authored content");
    assert.equal(putCount, authoredSaveCount + 2, "reloading authored content performs no additional write");
    console.log("M2D_ADMIN_AUTHORED_SAVE_FAILURE_RECOVERY PASS");

    // DOM-009 / TST-002: object re-render keeps authored drafts attached to each object.
    await selectAdminSection(page, "objects");
    const objectSelector = page.locator("#objectSelector");
    const secondObjectId = catalog.modules[1].entityId;
    assert.notEqual(secondObjectId, objectId, "fixture provides a second authored object");
    const secondObject = page.locator(`[data-object-id="${secondObjectId}"]`);
    const beforeObjectSelectionDraft = structuredClone(current);
    const objectSelectionWriteCount = putCount;
    const firstObjectTitleDraft = "Módulo um em rascunho";
    const firstObjectDescriptionDraft = "Descrição do primeiro objeto em rascunho";
    const secondObjectTitleDraft = "Módulo dois em rascunho";
    await objectSelector.selectOption("0");
    await object.getByRole("textbox", { name: objectFieldNames.title, exact: true }).fill(firstObjectTitleDraft);
    await object.getByRole("textbox", { name: objectFieldNames.description, exact: true }).fill(firstObjectDescriptionDraft);
    assert.equal(putCount, objectSelectionWriteCount, "first object edits remain draft-only");
    await objectSelector.selectOption("1");
    assert.equal(await secondObject.getByRole("textbox", { name: objectFieldNames.title, exact: true }).inputValue(),
      beforeObjectSelectionDraft.objects[secondObjectId].title, "selecting another object shows its own persisted title");
    const secondObjectBefore = beforeObjectSelectionDraft.objects[secondObjectId];
    await secondObject.getByRole("textbox", { name: objectFieldNames.title, exact: true }).fill(secondObjectTitleDraft);
    await objectSelector.selectOption("0");
    assert.equal(await object.getByRole("textbox", { name: objectFieldNames.title, exact: true }).inputValue(),
      firstObjectTitleDraft, "returning to the first object restores its title draft");
    assert.equal(await object.getByRole("textbox", { name: objectFieldNames.description, exact: true }).inputValue(),
      firstObjectDescriptionDraft, "returning to the first object restores its description draft");
    await objectSelector.selectOption("1");
    assert.equal(await secondObject.getByRole("textbox", { name: objectFieldNames.title, exact: true }).inputValue(),
      secondObjectTitleDraft, "returning to the second object restores its separate title draft");
    assert.equal(putCount, objectSelectionWriteCount, "switching authored objects performs no save");
    assert.deepEqual(current, beforeObjectSelectionDraft, "object-selection drafts do not mutate persisted V5");

    const expectedObjectSelectionCandidate = administrationV5.normalize({
      ...beforeObjectSelectionDraft,
      objects: {
        ...beforeObjectSelectionDraft.objects,
        [objectId]: {
          ...beforeObjectSelectionDraft.objects[objectId],
          title: firstObjectTitleDraft,
          description: firstObjectDescriptionDraft
        },
        [secondObjectId]: {
          ...secondObjectBefore,
          title: secondObjectTitleDraft
        }
      }
    });
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, objectSelectionWriteCount + 1, "explicit Save persists object drafts once");
    assert.deepEqual(lastPut, expectedObjectSelectionCandidate,
      "V5 payload contains only the two edited object records and their authored fields");
    const expectedObjectSelectionReadback = administrationV5.normalize({
      ...expectedObjectSelectionCandidate,
      revision: beforeObjectSelectionDraft.revision + 1
    });
    assert.deepEqual(current, expectedObjectSelectionReadback, "V5 readback preserves both object records");
    await page.reload({ waitUntil: "networkidle" });
    await selectAdminSection(page, "objects");
    await objectSelector.selectOption("0");
    assert.equal(await object.getByRole("textbox", { name: objectFieldNames.title, exact: true }).inputValue(),
      firstObjectTitleDraft, "reload restores the first object title");
    assert.equal(await object.getByRole("textbox", { name: objectFieldNames.description, exact: true }).inputValue(),
      firstObjectDescriptionDraft, "reload restores the first object description");
    await objectSelector.selectOption("1");
    assert.equal(await secondObject.getByRole("textbox", { name: objectFieldNames.title, exact: true }).inputValue(),
      secondObjectTitleDraft, "reload restores the second object title");
    assert.equal(await secondObject.getByRole("textbox", { name: objectFieldNames.description, exact: true }).inputValue(),
      secondObjectBefore.description, "second object's untouched description remains unchanged");
    assert.equal(putCount, objectSelectionWriteCount + 1, "object selection readback performs no extra write");
    assert.deepEqual(current, expectedObjectSelectionReadback);
    console.log("M2D_ADMIN_OBJECT_SWITCH_DRAFT_PRESERVATION PASS");

    // DOM-009 / CMP-017: authored hierarchy labels and presentation survive
    // re-rendering, reordering, one explicit V5 save and a fresh readback.
    const beforeHierarchyAuthoring = structuredClone(current);
    const hierarchyWriteCount = putCount;
    const expectedHierarchyAuthoring = structuredClone(beforeHierarchyAuthoring);
    const authoredStage = expectedHierarchyAuthoring.stages.find(stage => stage.id === "finishes");
    const authoredGroup = authoredStage.groups.find(group => group.id === "stone");
    const authoredSection = authoredGroup.sections.find(section => section.id === "stone-packages");
    assert.ok(authoredSection && authoredStage.groups.length > 1);
    const nextComponent = authoredSection.component === "choice-cards" ? "choice-grid" : "choice-cards";
    const nextSpan = authoredGroup.columnSpan === 1 ? 2 : 1;
    await selectAdminSection(page, "stages");
    await page.locator('[data-stage-label="finishes"]').fill("");
    await page.locator('[data-stage-enabled="finishes"]').setChecked(!authoredStage.enabled);
    assert.equal(await page.locator('[data-stage-label="finishes"]').inputValue(), "", "stage availability preserves the incomplete label");
    await page.locator('[data-group-label="finishes|stone"]').fill("Grupo de pedra");
    await page.locator('[data-section-label="finishes|stone|stone-packages"]').fill("Pacotes de pedra");
    await page.locator('[data-section-component="finishes|stone|stone-packages"]').selectOption(nextComponent);
    await page.locator('[data-group-span="finishes|stone"]').selectOption(String(nextSpan));
    await page.locator('[data-stage-label="finishes"]').fill("Acabamentos autorais");
    await page.locator('[data-move-hierarchy-group="finishes|stone|1"]').click();
    assert.equal(await page.evaluate(() => {
      const active = document.activeElement;
      return active?.closest('[data-hierarchy-group="stone"]') !== null;
    }), true, "reordering a group keeps focus in that group");
    assert.equal(putCount, hierarchyWriteCount, "hierarchy edits remain in the draft");
    assert.deepEqual(current, beforeHierarchyAuthoring, "hierarchy edits cannot mutate stored V5");
    authoredStage.label = "Acabamentos autorais";
    authoredStage.enabled = !authoredStage.enabled;
    authoredGroup.label = "Grupo de pedra";
    authoredGroup.columnSpan = nextSpan;
    authoredSection.label = "Pacotes de pedra";
    authoredSection.component = nextComponent;
    const groupIndex = authoredStage.groups.indexOf(authoredGroup);
    [authoredStage.groups[groupIndex], authoredStage.groups[groupIndex + 1]] =
      [authoredStage.groups[groupIndex + 1], authoredStage.groups[groupIndex]];
    const hierarchyCandidate = administrationV5.normalize(expectedHierarchyAuthoring);
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, hierarchyWriteCount + 1, "hierarchy authoring uses one explicit save");
    assert.deepEqual(lastPut, hierarchyCandidate, "the V5 candidate preserves all unrelated fields");
    assert.deepEqual(current, administrationV5.normalize({ ...hierarchyCandidate, revision: beforeHierarchyAuthoring.revision + 1 }));
    await page.reload({ waitUntil: "networkidle" });
    await selectAdminSection(page, "stages");
    assert.equal(await page.locator('[data-stage-label="finishes"]').inputValue(), "Acabamentos autorais");
    assert.equal(await page.locator('[data-group-label="finishes|stone"]').inputValue(), "Grupo de pedra");
    assert.equal(await page.locator('[data-section-label="finishes|stone|stone-packages"]').inputValue(), "Pacotes de pedra");
    assert.equal(await page.locator('[data-section-component="finishes|stone|stone-packages"]').inputValue(), nextComponent);
    assert.equal(await page.locator('[data-group-span="finishes|stone"]').inputValue(), String(nextSpan));
    assert.deepEqual(await page.locator('[data-hierarchy-stage="finishes"] [data-hierarchy-group]').evaluateAll(
      groups => groups.map(group => group.dataset.hierarchyGroup)
    ), authoredStage.groups.map(group => group.id), "group order survives fresh readback");
    assert.equal(putCount, hierarchyWriteCount + 1, "fresh readback does not write");
    console.log("M2D_ADMIN_HIERARCHY_AUTHORING_ROUNDTRIP PASS");

    // Structural edits remain in the draft while labels are temporarily empty.
    const beforeStructuralDraft = structuredClone(current);
    const structuralWriteCount = putCount;
    const draftStage = beforeStructuralDraft.stages.find(stage => stage.id === "finishes");
    const [firstGroup, secondGroup] = draftStage.groups;
    assert.ok(firstGroup && secondGroup, "fixture has two groups to reorder");
    const stageLabel = page.locator('[data-stage-label="finishes"]');
    const groupLabel = page.locator(`[data-group-label="finishes|${secondGroup.id}"]`);
    await stageLabel.fill("");
    await groupLabel.fill(" ");
    await page.locator(`[data-move-hierarchy-group="finishes|${firstGroup.id}|1"]`).click();
    const expectedOrder = [...draftStage.groups.map(group => group.id)];
    [expectedOrder[0], expectedOrder[1]] = [expectedOrder[1], expectedOrder[0]];
    assert.deepEqual(await page.locator('[data-hierarchy-stage="finishes"] [data-hierarchy-group]').evaluateAll(
      groups => groups.map(group => group.dataset.hierarchyGroup)
    ), expectedOrder, "reordering succeeds while labels are being edited");
    assert.equal(await stageLabel.inputValue(), "", "empty stage label remains in the draft");
    assert.equal(await groupLabel.inputValue(), " ", "whitespace group label remains in the draft");
    await page.locator("#saveButton").click();
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.dataset.kind === "error");
    assert.equal(putCount, structuralWriteCount, "invalid labels cannot be published");
    assert.deepEqual(current, beforeStructuralDraft, "structural editing has not changed the stored document");
    await stageLabel.fill(draftStage.label);
    await groupLabel.fill(secondGroup.label);
    const structuralSave = page.waitForResponse(response =>
      response.url().endsWith("/api/configuration") && response.request().method() === "PUT");
    await page.locator("#saveButton").click();
    assert.equal((await structuralSave).ok(), true);
    await page.waitForFunction(() => document.querySelector("#saveMessage")?.textContent.includes("v5 publicada e verificada"));
    assert.equal(putCount, structuralWriteCount + 1, "corrected draft is published once");
    assert.deepEqual(current.stages.find(stage => stage.id === "finishes").groups.map(group => group.id), expectedOrder);
    await page.reload({ waitUntil: "networkidle" });
    await selectAdminSection(page, "stages");
    assert.deepEqual(await page.locator('[data-hierarchy-stage="finishes"] [data-hierarchy-group]').evaluateAll(
      groups => groups.map(group => group.dataset.hierarchyGroup)
    ), expectedOrder, "structural draft is preserved after a fresh read");
    console.log("M2D_ADMIN_STRUCTURAL_DRAFT PASS");

    // TST-021 / CMP-017: an empty optional stage stays disabled and explains why.
    await selectAdminSection(page, "stages");
    const emptyAvailabilityPolicy = await page.evaluate(() =>
      window.CASA_UI_COPY.admin.stages.emptyAvailabilityPolicy
    );
    const emptyStageWriteCount = putCount;
    const beforeEmptyStage = structuredClone(current);
    await page.locator("#stageKindInput").selectOption("custom");
    page.once("dialog", (dialog) => dialog.accept("Teste vazio TST021"));
    await page.locator("#addStageButton").click();
    const emptyStageId = "stage-teste-vazio-tst021";
    const emptyStage = page.locator(`[data-hierarchy-stage="${emptyStageId}"]`);
    const emptyStageToggle = emptyStage.locator(`[data-stage-enabled="${emptyStageId}"]`);
    assert.equal(await emptyStage.count(), 1, "the optional empty stage is added to the Admin draft");
    assert.equal(await emptyStage.locator(".stage-drop-hint").count(), 1, "the stage has no item groups");
    assert.equal(await emptyStageToggle.isDisabled(), true, "an empty optional stage cannot be activated");
    const emptyReasonId = await emptyStageToggle.getAttribute("aria-describedby");
    assert.equal(emptyReasonId, `stage-policy-${emptyStageId}`);
    assert.equal(await page.locator(`#${emptyReasonId}`).textContent(), emptyAvailabilityPolicy,
      "the disabled empty-stage control describes how to make it available");
    assert.equal(putCount, emptyStageWriteCount, "adding a stage remains a draft and does not persist");
    assert.deepEqual(current, beforeEmptyStage, "the empty-stage draft does not mutate stored V5");

    // A retry's identity lookup may finish after the user has signed out.
    const retryPage = await browser.newPage();
    retryPage.setDefaultTimeout(10000);
    let failFirstConfiguration = true;
    await retryPage.route("**/api/configuration", async route => {
      if (failFirstConfiguration && route.request().method() === "GET") {
        failFirstConfiguration = false;
        return route.fulfill({ status: 503, json: { error: "fixture_unavailable" } });
      }
      return route.continue();
    });
    try {
      await retryPage.goto(base + "/admin-test.html", { waitUntil: "domcontentloaded" });
      const retry = retryPage.locator("#adminServiceError button");
      await retry.waitFor();
      await retryPage.evaluate(() => { window.__holdInitialAdminUser = true; });
      await retry.click();
      await retryPage.waitForFunction(() => window.__initialUserRequested === true);
      await retryPage.evaluate(async () => {
        window.__adminAuthChange("SIGNED_OUT", null);
        window.__holdInitialAdminUser = false;
        window.__releaseInitialAdminUser();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      assert.equal(await retryPage.locator("#loginPanel").isVisible(), true,
        "a stale retry cannot hide login after sign-out");
      assert.equal(await retryPage.locator("#editorPanel").isVisible(), false,
        "a stale retry cannot reopen the editor");
      console.log("M2D_ADMIN_RETRY_IDENTITY_RACE PASS");
    } finally {
      await retryPage.close();
    }

    // CMP-018: a cached editor rechecks identity and published inputs before restoring a draft.
    const historyPage = await browser.newPage();
    historyPage.setDefaultTimeout(10000);
    try {
      await historyPage.goto(base + "/admin-test.html", { waitUntil: "domcontentloaded" });
      await selectAdminSection(historyPage, "pricing");
      const price = historyPage.locator('input[data-price-role="itemBase"][data-price-id="module-01"]');
      await price.fill("7654.32");
      await price.press("Tab");
      const writesBefore = putCount;
      await historyPage.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
      assert.equal(await historyPage.locator("#editorPanel").isHidden(), true, "cached editor is hidden before leaving");
      await historyPage.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
      await historyPage.locator("#editorPanel").waitFor({ state: "visible" });
      assert.equal(await price.inputValue(), "7654.32", "same authorized session retains its draft");
      assert.equal(putCount, writesBefore, "restoring never publishes");
      await historyPage.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
        window.__currentAdminUser = null;
        window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      });
      await historyPage.locator("#loginPanel").waitFor({ state: "visible" });
      assert.equal(await historyPage.locator("#editorPanel").isHidden(), true, "signed-out session cannot restore the editor");
    } finally {
      await historyPage.close();
    }

    const changedHistoryPage = await browser.newPage();
    let changedPublication = false;
    await changedHistoryPage.route("**/api/configuration", async route => {
      if (changedPublication && route.request().method() === "GET") {
        return route.fulfill({ json: { ...current, revision: current.revision + 1 } });
      }
      return route.continue();
    });
    try {
      await changedHistoryPage.goto(base + "/admin-test.html", { waitUntil: "domcontentloaded" });
      await changedHistoryPage.locator("#editorPanel").waitFor({ state: "visible" });
      changedPublication = true;
      await changedHistoryPage.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
        window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      });
      await changedHistoryPage.locator("#adminServiceError button").waitFor();
      assert.equal(await changedHistoryPage.locator("#editorPanel").isHidden(), true, "changed publication cannot restore a stale draft");
      await changedHistoryPage.locator("#adminServiceError button").click();
      await changedHistoryPage.locator("#editorPanel").waitFor({ state: "visible" });
      // A provider may reject without an Error object. The editor must stay
      // closed and expose a retry instead of throwing while rendering feedback.
      await changedHistoryPage.evaluate(() => {
        const fetch = window.fetch;
        window.fetch = (...args) => {
          if (String(args[0]) === "/api/configuration") {
            window.fetch = fetch;
            return Promise.reject(null);
          }
          return fetch(...args);
        };
        window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
        window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      });
      await changedHistoryPage.locator("#adminServiceError button").waitFor();
      assert.equal(await changedHistoryPage.locator("#editorPanel").isHidden(), true);
      changedPublication = false;
      await changedHistoryPage.locator("#adminServiceError button").click();
      await changedHistoryPage.locator("#editorPanel").waitFor({ state: "visible" });
      console.log("M2D_ADMIN_HISTORY_REVALIDATION PASS");
    } finally {
      await changedHistoryPage.close();
    }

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
      await selectAdminSection(racePage, "pricing");
      const racePrice = racePage.locator('input[data-price-role="itemBase"][data-price-id="module-01"]');
      await racePrice.fill("777.77");
      await racePrice.press("Tab");
      const oldResponse = racePage.waitForResponse(response => response.url().endsWith("/api/configuration"));
      releaseOldLoad();
      await (await oldResponse).finished();
      await racePage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await racePrice.inputValue(), "777.77", "obsolete settings cannot overwrite a newer session's draft");
      assert.equal(configurationRequests, 2, "each session requested settings once");
      console.log("M2D_ADMIN_AUTH_LOAD_RACE PASS");
    } finally {
      releaseOldLoad();
      await racePage.close();
    }

    // A completed write may outlive its session. Its late readback must not
    // replace the next session's draft or release that session's publication lock.
    const saveRacePage = await browser.newPage();
    saveRacePage.setDefaultTimeout(10000);
    let releaseReadback, sawReadback, completedReadback;
    const readbackCompleted = new Promise(resolve => { completedReadback = resolve; });
    const heldReadback = new Promise(resolve => { releaseReadback = resolve; });
    const readbackRequested = new Promise(resolve => { sawReadback = resolve; });
    let saveStarted = false, held = false;
    await saveRacePage.route("**/api/configuration", async route => {
      if (route.request().method() === "PUT") { saveStarted = true; return route.continue(); }
      if (saveStarted && !held && route.request().method() === "GET") {
        held = true;
        const body = await (await route.fetch()).json();
        sawReadback();
        await heldReadback;
        await route.fulfill({ json: body });
        completedReadback();
        return;
      }
      return route.continue();
    });
    try {
      await saveRacePage.goto(base + "/admin-test.html", { waitUntil: "domcontentloaded" });
      await selectAdminSection(saveRacePage, "pricing");
      const price = saveRacePage.locator('input[data-price-role="itemBase"][data-price-id="module-01"]');
      await price.fill("2345.67");
      await price.press("Tab");
      await saveRacePage.locator("#saveButton").click();
      await Promise.race([readbackRequested, new Promise((_, reject) => setTimeout(() => reject(new Error("publication readback was not requested")), 10000))]).catch(async error => { throw new Error(error.message + ": " + await saveRacePage.locator("#saveMessage").textContent()); });
      assert.equal(await saveRacePage.locator("#saveButton").evaluate(el => getComputedStyle(el).cursor), "wait", "publication is busy");
      assert.equal(await saveRacePage.locator("#objectPrevious").evaluate(el => getComputedStyle(el).cursor), "not-allowed", "boundary controls remain unavailable");
      await saveRacePage.evaluate(() => {
        window.__adminAuthChange("SIGNED_OUT", null);
        window.__adminAuthChange("SIGNED_IN", {
          email: "admin@example.test", roles: ["admin"], app_metadata: { roles: ["admin"] }
        });
      });
      await selectAdminSection(saveRacePage, "pricing");
      await price.fill("9876.54");
      await price.press("Tab");
      releaseReadback();
      await Promise.race([readbackCompleted, new Promise((_, reject) => setTimeout(() => reject(new Error("readback delivery timed out")), 10000))]);
      await saveRacePage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await price.inputValue(), "9876.54", "old publication readback cannot overwrite the new session draft");
      assert.equal(await saveRacePage.locator("#editorPanel").getAttribute("aria-busy"), null);
      console.log("M2D_ADMIN_AUTH_PUBLICATION_RACE PASS");
    } finally {
      releaseReadback();
      await saveRacePage.close();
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

    // A lost response or confirmation must never cause a second write.
    for (const failure of ["put", "readback", "invalid-put", "invalid-readback"]) {
      const uncertainPage = await browser.newPage();
      let written = false;
      await uncertainPage.route("**/api/configuration", async route => {
        if (route.request().method() === "PUT") {
          const response = await route.fetch();
          assert.equal(response.status(), 200);
          written = true;
          if (failure === "put") return route.abort("failed");
          if (failure === "invalid-put") return route.fulfill({ status: 200, contentType: "application/json", body: "{" });
          return route.fulfill({ response });
        }
        if (written && failure === "invalid-readback") {
          written = false;
          return route.fulfill({ status: 200, contentType: "application/json", body: "{" });
        }
        if (written && failure === "readback") {
          written = false;
          return route.abort("failed");
        }
        return route.continue();
      });
      try {
        await uncertainPage.goto(base + "/admin-test.html", { waitUntil: "domcontentloaded" });
        await selectAdminSection(uncertainPage, "pricing");
        const price = uncertainPage.locator('input[data-price-role="itemBase"][data-price-id="module-01"]');
        const amount = { put: "3456.78", readback: "4567.89", "invalid-put": "5678.90", "invalid-readback": "6789.01" }[failure];
        await price.fill(amount);
        await price.press("Tab");
        const writesBefore = putCount;
        await uncertainPage.locator("#saveButton").click();
        await uncertainPage.waitForFunction(copy => document.querySelector("#saveMessage")?.textContent === copy,
          publicationSaveCopy.publicationOutcomeUnknown);
        assert.equal(await uncertainPage.locator("#saveMessage").getAttribute("data-kind"), "error");
        assert.equal(await uncertainPage.locator("#saveMessage").getAttribute("role"), "alert");
        assert.equal(await uncertainPage.locator("#saveMessage").getAttribute("aria-live"), "assertive");
        assert.equal(putCount, writesBefore + 1, "uncertain publication is never automatically retried");
        assert.equal(current.pricing.roles.itemBase["module-01"].cents, Math.round(Number(amount) * 100));
        await uncertainPage.reload({ waitUntil: "domcontentloaded" });
        await selectAdminSection(uncertainPage, "pricing");
        assert.equal(await price.inputValue(), amount, "reload confirms the persisted fixture");
        assert.equal(putCount, writesBefore + 1);
      } finally {
        await uncertainPage.close();
      }
    }

    // Compare and apply a non-overlapping conflict without writing until
    // the operator explicitly publishes the reviewed draft.
    const recoveryPage = await browser.newPage();
    try {
      await recoveryPage.goto(base + "/admin-test.html", { waitUntil: "networkidle" });
      await selectAdminSection(recoveryPage, "stages");
      const localLabel = "Serviços locais para recuperar";
      await recoveryPage.locator('[data-stage-label="services"]').fill(localLabel);
      const before = putCount;
      forceConflict = true;
      await recoveryPage.locator("#saveButton").click();
      const compare = recoveryPage.getByRole("button", { name: "Comparar com a publicação atual" });
      await compare.waitFor();
      await compare.focus();
      await recoveryPage.keyboard.press("Enter");
      const apply = recoveryPage.getByRole("button", { name: "Aplicar ao rascunho" });
      await apply.waitFor();
      assert.equal(putCount, before + 1);
      await apply.focus();
      await recoveryPage.keyboard.press("Enter");
      assert.equal(await recoveryPage.locator('[data-stage-label="services"]').inputValue(), localLabel);
      assert.equal(await recoveryPage.locator("#saveButton").evaluate(el => document.activeElement === el), true);
      assert.equal(putCount, before + 1, "recovery never publishes automatically");
      await recoveryPage.locator("#saveButton").click();
      await recoveryPage.waitForFunction(copy => document.querySelector("#saveMessage")?.textContent === copy,
        publicationSaveCopy.hierarchyPublished);
      assert.equal(putCount, before + 2);
      assert.equal(current.stages.find(stage => stage.id === "services").label, localLabel);
      assert.equal(current.stages.find(stage => stage.id === "finishes").label, "Acabamentos concorrentes");
    } finally { await recoveryPage.close(); }
    assert.deepEqual(errors, [], "v5 admin Save fixture has no uncaught browser errors");
    await page.close();
    console.log("admin native v5 browser save: PASS");
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}
main().catch((err) => { console.error(err); process.exitCode = 1; server.close(); });
