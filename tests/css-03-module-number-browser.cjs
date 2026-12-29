"use strict";

// CSS-03 exact-head readback: actual Configurator DOM, no remote APIs or auth.
// The CSS change itself was approved and integrated; this records rendering
// and geometry without mutating styles or treating a computed ratio as full
// visual/contrast approval.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

const repositoryRoot = path.resolve(__dirname, "..");
const appRoot = path.resolve(__dirname, "../app");
const outputDir = path.resolve(process.argv[2] || "artifacts/css-03/module-number-readback");
const widths = [320, 390, 768, 1050, 1051, 1366];
const themes = ["light", "dark"];

function gitOutput(args) {
  return execFileSync("git", ["-c", `safe.directory=${repositoryRoot}`, ...args], {
    cwd: repositoryRoot,
    encoding: "utf8",
  }).trim();
}

function contentType(file) {
  return ({
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".ico": "image/x-icon",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml; charset=utf-8",
    ".webp": "image/webp",
  })[path.extname(file).toLowerCase()] || "application/octet-stream";
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

async function main() {
  fs.mkdirSync(outputDir, { recursive: true });
  const { createLocalBuyerFixture } = await import("./ci/local-buyer-config-fixture.mjs");
  const buyerFixture = createLocalBuyerFixture();
  const server = http.createServer((request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405).end();
      return;
    }
    let pathname;
    try { pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname); }
    catch { response.writeHead(400).end(); return; }
    if (pathname === "/api/buyer-configuration") {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      response.end(JSON.stringify(buyerFixture.payload));
      return;
    }
    if (pathname.endsWith("/")) pathname += "index.html";
    const file = path.resolve(appRoot, "." + pathname);
    if (!file.startsWith(appRoot + path.sep)) { response.writeHead(403).end(); return; }
    fs.readFile(file, (error, data) => {
      if (error) { response.writeHead(404).end(); return; }
      response.writeHead(200, { "content-type": contentType(file), "cache-control": "no-store" });
      if (request.method === "HEAD") response.end();
      else response.end(data);
    });
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  let browser;
  const report = {
    schema: "CSS03.ModuleNumberReadback/1",
    createdAt: new Date().toISOString(),
    source: {
      ref: gitOutput(["rev-parse", "HEAD"]),
      appJsBlob: gitOutput(["rev-parse", "HEAD:app/app.js"]),
      stylesCssBlob: gitOutput(["rev-parse", "HEAD:app/styles.css"]),
      uiThemeCssBlob: gitOutput(["rev-parse", "HEAD:app/ui-theme.css"]),
      appJsSha256: sha256(path.join(appRoot, "app.js")),
      stylesCssSha256: sha256(path.join(appRoot, "styles.css")),
      uiThemeCssSha256: sha256(path.join(appRoot, "ui-theme.css")),
      runnerSha256: sha256(__filename),
      fixtureSha256: sha256(path.join(__dirname, "ci/local-buyer-config-fixture.mjs")),
    },
    method: "Exact Product Configurator source on loopback; actual app JS and default local module data; Chromium CSSOM, layout geometry, and focused screenshots.",
    scenarios: [],
    themeGeometryComparisons: [],
    limits: [
      "Versioned synthetic buyer projection from local defaults; no Netlify Edge, Functions, Identity, Blob, hosted preview, or Production behavior.",
      "Computed CSS and element crops do not prove every painted surface, device, or human visual approval.",
      "The stylesheet remains scoped to .module-number; no global token or other component is evaluated as approved.",
    ],
  };

  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1366, height: 1000 },
      deviceScaleFactor: 1,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    const page = await context.newPage();
    await page.route("**/*", (route) => {
      try {
        return new URL(route.request().url()).origin === origin ? route.continue() : route.abort();
      } catch { return route.abort(); }
    });

    const profileByWidth = new Map();
    for (const width of widths) {
      // Initialize in the visible desktop flow, then resize the live DOM. At
      // 320px the mobile shell can begin with the stage panel collapsed.
      await page.setViewportSize({ width: 1366, height: 1000 });
      let baselineGeometry = null;
      let baselineAbsoluteGeometry = null;
      for (const theme of themes) {
        await page.addInitScript((mode) => localStorage.setItem("casa-ui-theme-mode-v1", mode), theme);
        const response = await page.goto(`${origin}/config/`, { waitUntil: "domcontentloaded", timeout: 30000 });
        assert.equal(response && response.status(), 200, `Configurator HTTP ${width}/${theme}`);
        await page.waitForFunction((expected) =>
          document.documentElement.dataset.theme === expected &&
          document.querySelectorAll("#moduleList .module-number").length === 7,
        theme, { timeout: 20000 });
        await page.locator('.flow-nav [data-step="modules"]').click();
        await page.waitForFunction(() => !document.getElementById("modulesPanel").hidden);
        await page.setViewportSize({ width, height: 1000 });
        await page.waitForFunction(() => window.CASA_EM_MODULOS_DEBUG?.getLayoutProfile?.() ===
          document.documentElement.dataset.layoutProfile);
        if (await page.locator('[data-stage-view-id="modules-list"]').isHidden()) {
          await page.keyboard.press("Escape");
        }
        await page.waitForFunction(() => !document.querySelector('[data-stage-view-id="modules-list"]').hidden);
        await page.evaluate(() => document.fonts && document.fonts.ready);

        const observation = await page.evaluate(() => {
          const parse = (value) => {
            const m = value.match(/rgba?\(\s*([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[, /]+([\d.]+))?\s*\)/);
            return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])] : null;
          };
          const blend = (front, back) => front.slice(0, 3).map((v, i) => v * front[3] + back[i] * (1 - front[3]));
          const luminance = (rgb) => {
            const linear = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
            return 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
          };
          const boxes = [...document.querySelectorAll("#moduleList .module-number")].map((node) => {
            const style = getComputedStyle(node);
            const rect = node.getBoundingClientRect();
            const card = node.closest(".module-card");
            const cardRect = card.getBoundingClientRect();
            const ancestors = [];
            for (let el = node; el && el.nodeType === 1; el = el.parentElement) ancestors.unshift(el);
            let backdrop = [255, 255, 255];
            const flags = new Set();
            for (const el of ancestors) {
              const cs = getComputedStyle(el);
              const bg = parse(cs.backgroundColor);
              if (bg) backdrop = blend(bg, backdrop);
              if (cs.backgroundImage !== "none") flags.add("background-image");
              if (cs.filter !== "none") flags.add("filter");
              if (cs.backdropFilter && cs.backdropFilter !== "none") flags.add("backdrop-filter");
              if (cs.mixBlendMode !== "normal") flags.add("mix-blend-mode");
              if (cs.opacity !== "1") flags.add("opacity");
            }
            const fg = parse(style.color);
            const effectiveFg = fg ? blend(fg, backdrop) : null;
            const l1 = effectiveFg && luminance(effectiveFg);
            const l2 = luminance(backdrop);
            const contrast = l1 === null ? null : Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
            return {
              text: node.textContent.trim(),
              color: style.color,
              background: style.backgroundColor,
              display: style.display,
              width: Number(rect.width.toFixed(2)),
              height: Number(rect.height.toFixed(2)),
              borderRadius: style.borderRadius,
              x: Number(rect.x.toFixed(2)),
              y: Number(rect.y.toFixed(2)),
              card: {
                x: Number(cardRect.x.toFixed(2)), y: Number(cardRect.y.toFixed(2)),
                width: Number(cardRect.width.toFixed(2)), height: Number(cardRect.height.toFixed(2)),
              },
              containedInCard: rect.x >= cardRect.x && rect.y >= cardRect.y &&
                rect.right <= cardRect.right && rect.bottom <= cardRect.bottom,
              effectiveContrast: contrast,
              uncertaintyFlags: [...flags],
            };
          });
          return {
            width: innerWidth,
            theme: document.documentElement.dataset.theme,
            layoutProfile: document.documentElement.dataset.layoutProfile,
            numbers: boxes,
          };
        });

        assert.equal(observation.width, width);
        assert.equal(observation.theme, theme);
        assert.equal(observation.numbers.length, 7, `seven visible module labels at ${width}/${theme}`);
        if (observation.numbers.some((item) => item.width !== 32 || item.height !== 32)) {
          const debug = await page.evaluate(() => ["#moduleList", ".module-stage-panes", ".module-card", ".module-number"]
            .map((selector) => {
              const node = document.querySelector(selector);
              if (!node) return { selector, found: false };
              const style = getComputedStyle(node), rect = node.getBoundingClientRect();
              return { selector, found: true, display: style.display, visibility: style.visibility, opacity: style.opacity,
                width: rect.width, height: rect.height, dataStage: node.dataset.stage, profile: document.documentElement.dataset.layoutProfile };
            }));
          console.error("CSS03_MODULE_NUMBER_ZERO_BOX " + JSON.stringify({ width, theme, debug }));
        }
        const expected = theme === "light"
          ? { color: [34, 33, 31, 1], background: [34, 33, 31, 0.08] }
          : { color: [255, 255, 255, 0.65], background: [0, 0, 0, 0.2] };
        for (const item of observation.numbers) {
          assert.equal(item.width, 32, `${item.text} width ${width}/${theme}`);
          assert.equal(item.height, 32, `${item.text} height ${width}/${theme}`);
          assert.equal(item.borderRadius, "8px", `${item.text} shape ${width}/${theme}`);
          assert.equal(item.display, "grid", `${item.text} layout ${width}/${theme}`);
          assert.equal(item.containedInCard, true, `${item.text} stays within its card ${width}/${theme}`);
          assert.deepEqual(item.uncertaintyFlags, [], `${item.text} paint ancestry ${width}/${theme}`);
          assert.ok(item.effectiveContrast >= 4.5, `${item.text} computed contrast ${width}/${theme}: ${item.effectiveContrast}`);
          const color = item.color.match(/rgba?\(\s*([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[, /]+([\d.]+))?\s*\)/);
          const background = item.background.match(/rgba?\(\s*([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[, /]+([\d.]+))?\s*\)/);
          assert.ok(color && background, `${item.text} valid computed colors ${width}/${theme}`);
          const actualColor = [Number(color[1]), Number(color[2]), Number(color[3]), color[4] === undefined ? 1 : Number(color[4])];
          const actualBackground = [Number(background[1]), Number(background[2]), Number(background[3]), background[4] === undefined ? 1 : Number(background[4])];
          expected.color.forEach((value, i) => assert.ok(Math.abs(actualColor[i] - value) < 0.01, `${item.text} foreground channel ${i} ${width}/${theme}`));
          expected.background.forEach((value, i) => assert.ok(Math.abs(actualBackground[i] - value) < 0.01, `${item.text} background channel ${i} ${width}/${theme}`));
        }

        const geometry = observation.numbers.map(({ text, x, y, width: boxWidth, height, card }) => ({
          text, x: Number((x - card.x).toFixed(2)), y: Number((y - card.y).toFixed(2)), width: boxWidth, height,
        }));
        const absoluteGeometry = observation.numbers.map(({ text, x, y }) => ({ text, x, y }));
        if (baselineGeometry === null) {
          baselineGeometry = geometry;
          baselineAbsoluteGeometry = absoluteGeometry;
        } else {
          for (const [index, item] of geometry.entries()) {
            const baseline = baselineGeometry[index];
            assert.equal(item.text, baseline.text, `module order must stay stable at ${width}/${theme}`);
            assert.ok(Math.abs(item.x - baseline.x) <= 0.05,
              `${item.text} card-relative x changed by more than 0.05px at ${width}/${theme}`);
            assert.ok(Math.abs(item.y - baseline.y) <= 0.05,
              `${item.text} card-relative y changed by more than 0.05px at ${width}/${theme}`);
            assert.equal(item.width, baseline.width, `${item.text} width changed at ${width}/${theme}`);
            assert.equal(item.height, baseline.height, `${item.text} height changed at ${width}/${theme}`);
          }
          const xOffsets = absoluteGeometry.map((item, index) => Number((item.x - baselineAbsoluteGeometry[index].x).toFixed(2)));
          const yOffsets = absoluteGeometry.map((item, index) => Number((item.y - baselineAbsoluteGeometry[index].y).toFixed(2)));
          report.themeGeometryComparisons.push({
            width, relativeComponentGeometryMatches: true,
            absolutePageOffset: { minX: Math.min(...xOffsets), maxX: Math.max(...xOffsets), minY: Math.min(...yOffsets), maxY: Math.max(...yOffsets) },
          });
        }
        if (!profileByWidth.has(width)) profileByWidth.set(width, observation.layoutProfile);
        else assert.equal(profileByWidth.get(width), observation.layoutProfile, `theme must not change layout profile at ${width}`);

        if (process.env.M2D_CSS03_CAPTURE_REVIEW === "1" && process.env.M2D_CSS03_SKIP_CROPS !== "1" && (width === 1050 || width === 1051)) {
          const file = path.join(outputDir, `module-number-${width}-${theme}.png`);
          await page.locator("#moduleList .module-card").first().screenshot({ path: file });
          observation.crop = path.basename(file);
          observation.cropSha256 = sha256(file);
        }
        report.scenarios.push(observation);
        console.log("CSS03_MODULE_NUMBER_OBS " + JSON.stringify({
          width, theme, profile: observation.layoutProfile, count: observation.numbers.length,
          box: "32x32", borderRadius: "8px", contrastMin: Math.min(...observation.numbers.map((x) => x.effectiveContrast)),
          colors: { color: observation.numbers[0].color, background: observation.numbers[0].background },
        }));
      }
    }

    assert.equal(profileByWidth.get(1050), "stacked", "1050px is the current stacked boundary");
    assert.equal(profileByWidth.get(1051), "side-rail", "1051px begins the current side-rail profile");
    report.layoutBoundary = { "1050": profileByWidth.get(1050), "1051": profileByWidth.get(1051) };
    report.summary = { scenarios: report.scenarios.length, themes: themes.length, widths: widths.length, moduleLabelsPerScenario: 7 };
    await fs.promises.writeFile(path.join(outputDir, "readback.json"), JSON.stringify(report, null, 2) + "\n");
    console.log("CSS03_MODULE_NUMBER_READBACK_PASS " + JSON.stringify({ ...report.summary, layoutBoundary: report.layoutBoundary }));
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});
