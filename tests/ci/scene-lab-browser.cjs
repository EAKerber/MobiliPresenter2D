"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../..");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".webp": "image/webp", ".avif": "image/avif" };

function serve(req, res) {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname); }
  catch { res.writeHead(400).end(); return; }
  const file = path.resolve(root, "." + pathname);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (error, data) => {
    if (error) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" }).end(data);
  });
}
async function assertLoaded(page) {
  await page.waitForFunction(() => {
    const images = [...document.querySelectorAll(".stage img")];
    return images.length > 1 && images.every(image => image.complete && image.naturalWidth > 0);
  });
}
async function scenario(browser, url, viewport) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => { if (response.status() >= 400) errors.push(response.status() + " " + response.url()); });
  page.on("requestfailed", request => errors.push(request.url() + " " + request.failure()?.errorText));
  try {
    await page.goto(url);
    await assertLoaded(page);
    const scene = page.locator("#scene");
    assert.equal(await scene.inputValue(), "cozinha-01");
    const kitchenMasks = await page.locator(".finish-layer[data-mask-asset]").count();
    assert.ok(kitchenMasks > 0, "kitchen masks are present");
    for (const layer of await page.locator(".finish-layer[data-mask-asset]").all()) {
      assert.match(await layer.evaluate(node => node.style.getPropertyValue("--mask-image")), /^url\(/);
    }
    const mask = page.locator(".finish-layer[data-mask-asset]").first();
    const maskedId = await mask.evaluate(node => node.closest(".layer-group").dataset.entityId);
    const maskedIndex = await page.evaluate(id => CASA_EM_MODULOS_CATALOG.modules.findIndex(m => m.entityId === id), maskedId);
    assert.ok(maskedIndex >= 0, "masked group has a catalog control");
    assert.match(await mask.evaluate(node => getComputedStyle(node).maskImage), /^url\(/);
    const maskedToggle = page.locator("#controls input").nth(maskedIndex);
    const maskedGroup = page.locator('.layer-group[data-entity-id="' + maskedId + '"]');
    await maskedToggle.uncheck();
    assert.equal(await maskedGroup.isHidden(), true, "mask group hides with its entity");
    await maskedToggle.check();
    assert.equal(await maskedGroup.isVisible(), true, "mask group returns with its entity");
    const kitchenFirst = page.locator('[data-select-scene-entity="module-01"]');
    await kitchenFirst.focus();
    await page.keyboard.press("Enter");
    assert.equal(await kitchenFirst.getAttribute("aria-pressed"), "true");
    await page.keyboard.press("ArrowRight");
    const kitchenSecond = page.locator('[data-select-scene-entity="module-02"]');
    assert.equal(await kitchenSecond.getAttribute("aria-pressed"), "true");
    assert.equal(await kitchenSecond.evaluate(node => node === document.activeElement), true);
    await page.keyboard.press("ArrowLeft");
    assert.equal(await kitchenFirst.getAttribute("aria-pressed"), "true");
    const kitchenToggle = page.locator("#controls label").first().locator("input");
    await kitchenToggle.uncheck();
    assert.equal(await page.locator('.layer-group[data-entity-id="module-01"]').isHidden(), true);
    assert.equal(await kitchenFirst.isDisabled(), true);
    assert.equal(await kitchenFirst.getAttribute("aria-pressed"), "false");

    await scene.selectOption("lavanderia-estudo");
    await assertLoaded(page);
    assert.equal(await page.locator(".finish-layer").count(), 0, "no kitchen masks leak into laundry");
    assert.equal(await page.locator(".layer-group").count(), 2);
    assert.equal(await page.locator("#controls input:checked").count(), 2);
    // Compare study hit areas with the painted SVG pixels, including stroke edges.
    const paintedBounds = await page.evaluate(async () => {
      const study = window.CASA_LAUNDRY_STUDY;
      return Promise.all(study.scene.entities.map(async entity => {
        const image = new Image();
        image.src = "/app/" + entity.asset;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = study.scene.canvas.width;
        canvas.height = study.scene.canvas.height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(image, 0, 0);
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let left = canvas.width, top = canvas.height, right = 0, bottom = 0;
        for (let y = 0; y < canvas.height; y++) {
          for (let x = 0; x < canvas.width; x++) {
            if (data[(y * canvas.width + x) * 4 + 3] === 0) continue;
            left = Math.min(left, x); top = Math.min(top, y);
            right = Math.max(right, x + 1); bottom = Math.max(bottom, y + 1);
          }
        }
        const b = entity.alphaBounds;
        return { id: entity.id, actual: [left, top, right, bottom],
          declared: [b.x, b.y, b.x + b.width, b.y + b.height] };
      }));
    });
    for (const { id, actual, declared } of paintedBounds) {
      assert.ok(actual[0] < actual[2] && actual[1] < actual[3], id + " has painted pixels");
      // Allow one pixel of rasterizer variation at antialiased edges.
      actual.forEach((edge, index) => assert.ok(Math.abs(edge - declared[index]) <= 1,
        id + " painted bounds " + actual + " differ from declared " + declared));
    }
    const upper = page.locator('[data-select-scene-entity="laundry-upper"]');
    const base = page.locator('[data-select-scene-entity="laundry-base"]');
    assert.equal(await upper.getAttribute("aria-pressed"), "true");
    await upper.focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(await base.getAttribute("aria-pressed"), "true");
    assert.equal(await base.evaluate(node => node === document.activeElement), true);
    await page.keyboard.press("ArrowLeft");
    assert.equal(await upper.getAttribute("aria-pressed"), "true");
    await base.focus();
    await page.keyboard.press("Enter");
    assert.equal(await base.getAttribute("aria-pressed"), "true");
    assert.equal(await upper.getAttribute("aria-pressed"), "false");
    const baseToggle = page.locator("#controls label").nth(1).locator("input");
    await baseToggle.uncheck();
    assert.equal(await page.locator('.layer-group[data-entity-id="laundry-base"]').isHidden(), true);
    assert.equal(await base.isDisabled(), true);
    assert.equal(await base.getAttribute("aria-pressed"), "false");
    assert.equal(await upper.getAttribute("aria-pressed"), "false", "selection is cleared when hidden");
    await upper.focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(await upper.getAttribute("aria-pressed"), "true", "arrow selects the remaining visible module");
    await page.keyboard.press("2");
    assert.equal(await base.getAttribute("aria-pressed"), "false", "hidden modules cannot be selected");
    await page.keyboard.press("1");
    assert.equal(await upper.getAttribute("aria-pressed"), "true", "visible module remains selectable");
    await baseToggle.check();
    assert.equal(await base.isEnabled(), true);
    assert.equal(await page.locator('.layer-group[data-entity-id="laundry-base"]').isVisible(), true);

    const reload = page.locator("#reload-study");
    assert.equal(await reload.isVisible(), true);
    await page.locator("#controls label").first().locator("input").uncheck();
    assert.equal(await page.locator('.layer-group[data-entity-id="laundry-upper"]').isHidden(), true);
    await reload.click();
    assert.match(await page.locator("#status").textContent(), /lavanderia-estudo@r2-lab/);
    assert.equal(await page.locator('.layer-group[data-entity-id="laundry-upper"]').isVisible(), true,
      "replacement resets prior visibility to the new revision defaults");
    assert.equal(await page.locator('.layer-group[data-entity-id="laundry-base"]').isHidden(), true);
    assert.equal(await base.isDisabled(), true);
    await reload.click();
    assert.match(await page.locator("#status").textContent(), /lavanderia-estudo@r1/);
    assert.equal(await base.isEnabled(), true);
    assert.equal(await page.locator('.layer-group[data-entity-id="laundry-base"]').isVisible(), true);

    await scene.selectOption("cozinha-01");
    assert.equal(await reload.isHidden(), true);
    await assertLoaded(page);
    assert.equal(await page.locator(".finish-layer[data-mask-asset]").count(), kitchenMasks);
    assert.equal(await page.locator("#controls input:checked").count(), await page.locator("#controls input").count());
    assert.equal(await kitchenFirst.getAttribute("aria-pressed"), "true");
    assert.equal(await kitchenFirst.isEnabled(), true);
    assert.equal(await page.locator('[data-select-scene-entity="laundry-base"]').count(), 0);
    assert.deepEqual(errors, [], "no page or asset errors");
  } finally { await context.close(); }
}
(async () => {
  const server = http.createServer(serve);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true, ...(process.env.M2D_CHROMIUM_EXECUTABLE ? { executablePath: process.env.M2D_CHROMIUM_EXECUTABLE } : {}) });
    const url = "http://127.0.0.1:" + server.address().port + "/tests/fixtures/scene-lab/index.html";
    for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
      await scenario(browser, url, viewport);
      console.log("SCN04-06 local scene lab PASS", viewport.width + "x" + viewport.height);
    }
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
