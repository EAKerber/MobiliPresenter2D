// Calibrated geometry for the home hero video inside the phone artwork.
// Source: lifestyle-phone-expanded.svg, whose embedded raster is stretched into a 1024x1536 viewBox.
"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const repoRoot = path.resolve(__dirname, "..");
const appRoot = path.join(repoRoot, "app");
const reportDir = path.resolve(process.argv[2] || path.join(repoRoot, "artifacts", "home-hero-phone-geometry"));
const expected = Object.freeze({ left: 305, top: 617, width: 350, height: 779 });
const expectedAssetSha256 = "b87416e232852489fdb310896776c6362aa5eba79d8fe696254a06d4b54fca0d";
const expectedPosterSha256 = "dcba120a318c43403d85d6b4acc9f96b911520eba7972fb84f7adbf9baa3da08";
const assetPath = path.join(appRoot, "landing", "assets", "hero", "lifestyle-phone-expanded.svg");
const posterPath = path.join(appRoot, "landing", "assets", "hero", "home-video-poster.png");
const asset = fs.readFileSync(assetPath);
const assetSha256 = crypto.createHash("sha256").update(asset).digest("hex");

assert.equal(assetSha256, expectedAssetSha256,
  "Phone artwork changed; recalibrate the screen bounds before updating this pin.");
const posterBytes = fs.readFileSync(posterPath);
const posterSha256 = crypto.createHash("sha256").update(posterBytes).digest("hex");
assert.equal(posterSha256, expectedPosterSha256, "The cleaned video poster changed; review its visible crop.");
assert.equal(posterBytes.readUInt32BE(16), 949, "The poster should keep its reviewed upscale width.");
assert.equal(posterBytes.readUInt32BE(20), 1658, "The poster should keep its reviewed upscale height.");

function readScreenAttributes(html, label) {
  const tag = html.match(/<div class="hero-phone-screen" id="heroPhoneScreen"[^>]*>/)?.[0];
  assert.ok(tag, label + " is missing #heroPhoneScreen");
  const fields = [
    ["left", "data-screen-left"],
    ["top", "data-screen-top"],
    ["width", "data-screen-width"],
    ["height", "data-screen-height"]
  ];
  const actual = {};
  for (const [key, attribute] of fields) {
    const value = tag.match(new RegExp(attribute + '="(\\d+)"'));
    assert.ok(value, label + " is missing " + attribute);
    actual[key] = Number(value[1]);
  }
  assert.deepEqual(actual, expected, label + " screen calibration");
}

const canonicalHtml = fs.readFileSync(path.join(repoRoot, "architecture", "pages", "root.page.html"), "utf8");
const publishedHtml = fs.readFileSync(path.join(appRoot, "index.html"), "utf8");
const canonicalHowHtml = fs.readFileSync(path.join(repoRoot, "architecture", "pages", "how-it-works.page.html"), "utf8");
const publishedHowHtml = fs.readFileSync(path.join(appRoot, "how-it-works", "index.html"), "utf8");
readScreenAttributes(canonicalHtml, "canonical root page");
readScreenAttributes(publishedHtml, "published home page");
for (const [html, label] of [[canonicalHtml, "canonical root page"], [publishedHtml, "published home page"]]) {
  assert.match(html, /home-video-poster\.png\?v=clean-v2/, label + " cleaned poster URL");
  assert.match(html, /hero-phone-poster__play/, label + " centered poster play button");
  assert.doesNotMatch(html, /hero-phone-controls|heroPhonePlayToggle/, label + " must use native YouTube controls");
}
for (const [html, label] of [[canonicalHtml, "canonical home page"], [publishedHtml, "published home page"], [canonicalHowHtml, "canonical how-it-works page"], [publishedHowHtml, "published how-it-works page"]]) {
  assert.match(html, /\/core\/public-video-fullscreen\.js\?v=public-video-fullscreen-v4/, label + " must load the shared fullscreen controller");
}

const landingJs = fs.readFileSync(path.join(appRoot, "landing", "landing.js"), "utf8");
const howJs = fs.readFileSync(path.join(appRoot, "how-it-works", "how-it-works.js"), "utf8");
const fullscreenController = fs.readFileSync(path.join(appRoot, "core", "public-video-fullscreen.js"), "utf8");
const landingCss = fs.readFileSync(path.join(appRoot, "landing", "landing.css"), "utf8");
assert.match(landingJs, /CasaPublicVideoFullscreen\.bind/, "home must use the shared fullscreen controller");
assert.match(howJs, /CasaPublicVideoFullscreen\.bind/, "how-it-works must use the shared fullscreen controller");
assert.match(fullscreenController, /webkitRequestFullscreen/, "shared controller must retain prefixed fullscreen support");
assert.match(fullscreenController, /webkitExitFullscreen/, "shared controller must retain prefixed fullscreen exit support");
assert.ok(landingJs.includes('controls: "1"'), "YouTube progress and native controls must remain enabled");
assert.ok(!landingJs.includes("cc_load_policy"), "caption visibility must follow the viewer preference");
assert.ok(landingCss.includes(".hero-phone-player { position: absolute; inset: 2px;"), "player must be inset 2px to reveal the phone bezel");
assert.ok(landingCss.includes(".hero-phone-media { position: absolute; inset: 0;"), "player media must fill its inset frame");
assert.ok(landingCss.includes("object-fit: contain; object-position: center;"), "poster must keep the native video aspect ratio without cropping");
for (const property of ["screenLeft", "screenTop", "screenWidth", "screenHeight"]) {
  assert.ok(landingJs.includes("screenElement.dataset." + property),
    "runtime must use calibrated " + property + " from the published page");
}

const contentTypes = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".webp", "image/webp"]
]);

const server = http.createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, "http://127.0.0.1").pathname;
    const decodedPath = decodeURIComponent(pathname === "/" ? "/index.html" : pathname);
    const relative = decodedPath.endsWith("/") ? decodedPath.slice(1) + "index.html" : decodedPath.replace(/^\/+/, "");
    const filePath = path.resolve(appRoot, relative);
    if (filePath !== appRoot && !filePath.startsWith(appRoot + path.sep)) {
      response.writeHead(403).end();
      return;
    }
    const body = await fs.promises.readFile(filePath);
    response.writeHead(200, {
      "cache-control": "no-store",
      "content-type": contentTypes.get(path.extname(filePath).toLowerCase()) || "application/octet-stream"
    });
    response.end(body);
  } catch {
    response.writeHead(404).end("Not found");
  }
});

async function startServer() {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return "http://127.0.0.1:" + server.address().port;
}

function closeEnough(actual, expectedValue, tolerance = 1.25) {
  return Math.abs(actual - expectedValue) <= tolerance;
}

async function fullscreenCopyTransition(page, buttonSelector, targetSelector) {
  return page.evaluate(({ buttonSelector, targetSelector }) => {
    const button = document.querySelector(buttonSelector);
    const target = document.querySelector(targetSelector);
    const copy = window.CASA_UI_COPY.video.fullscreen;
    const open = { label: button.getAttribute("aria-label"), title: button.getAttribute("title"), pressed: button.getAttribute("aria-pressed") };
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => target });
    document.dispatchEvent(new Event("fullscreenchange"));
    const close = { label: button.getAttribute("aria-label"), title: button.getAttribute("title"), pressed: button.getAttribute("aria-pressed") };
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => null });
    document.dispatchEvent(new Event("fullscreenchange"));
    const reopened = { label: button.getAttribute("aria-label"), title: button.getAttribute("title"), pressed: button.getAttribute("aria-pressed") };
    return { open, close, reopened, copy };
  }, { buttonSelector, targetSelector });
}

// Exercise the browser Fullscreen API as well as the deterministic control fixtures.
// An external exit emits the same fullscreenchange event used when Escape exits.
async function verifyNativeFullscreen(page, buttonSelector, targetSelector) {
  const button = page.locator(buttonSelector);
  const copy = await page.evaluate(() => window.CASA_UI_COPY.video.fullscreen);
  await button.click();
  await page.waitForFunction(({ buttonSelector, targetSelector, copy }) => {
    const button = document.querySelector(buttonSelector);
    return document.fullscreenElement === document.querySelector(targetSelector)
      && button.getAttribute("aria-pressed") === "true"
      && button.getAttribute("aria-label") === copy.close && button.title === copy.close;
  }, { buttonSelector, targetSelector, copy });
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForFunction(({ buttonSelector, copy }) => {
    const button = document.querySelector(buttonSelector);
    return document.fullscreenElement === null && button.getAttribute("aria-pressed") === "false"
      && button.getAttribute("aria-label") === copy.open && button.title === copy.open;
  }, { buttonSelector, copy });
}

async function fullscreenButtonActions(page, buttonSelector, targetSelector) {
  return page.evaluate(async ({ buttonSelector, targetSelector }) => {
    const button = document.querySelector(buttonSelector);
    const target = document.querySelector(targetSelector);
    let requested = null;
    let exited = false;
    Object.defineProperty(target, "requestFullscreen", {
      configurable: true,
      value() { requested = this; return Promise.resolve(); }
    });
    Object.defineProperty(document, "exitFullscreen", {
      configurable: true,
      value() { exited = true; return Promise.resolve(); }
    });
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => null
    });
    button.click();
    await Promise.resolve();
    const entered = requested === target;
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => target
    });
    document.dispatchEvent(new Event("fullscreenchange"));
    button.click();
    await Promise.resolve();
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => null
    });
    document.dispatchEvent(new Event("fullscreenchange"));
    return {
      entered,
      exited,
      restoredLabel: button.getAttribute("aria-label"),
      restoredPressed: button.getAttribute("aria-pressed")
    };
  }, { buttonSelector, targetSelector });
}

async function verifyFullscreenFailure(page, buttonSelector, targetSelector) {
  const result = await page.evaluate(async ({ buttonSelector, targetSelector }) => {
    const button = document.querySelector(buttonSelector);
    const target = document.querySelector(targetSelector);
    const original = Object.getOwnPropertyDescriptor(target, "requestFullscreen");
    const fullscreen = Object.getOwnPropertyDescriptor(document, "fullscreenElement");
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => null });
    Object.defineProperty(target, "requestFullscreen", {
      configurable: true, value: () => Promise.reject(new Error("permission denied"))
    });
    try {
      await new Promise(resolve => setTimeout(resolve, 0));
      button.click();
      await new Promise(resolve => setTimeout(resolve, 0));
      const status = target.querySelector('.video-fullscreen-status[role="status"]');
      const failure = status.textContent;
      const pressed = button.getAttribute("aria-pressed");
      document.dispatchEvent(new Event("fullscreenchange"));
      return { failure, pressed, cleared: status.textContent, expected: window.CASA_UI_COPY.video.fullscreen.failure };
    } finally {
      if (original) Object.defineProperty(target, "requestFullscreen", original);
      else delete target.requestFullscreen;
      if (fullscreen) Object.defineProperty(document, "fullscreenElement", fullscreen);
      else delete document.fullscreenElement;
    }
  }, { buttonSelector, targetSelector });
  assert.deepEqual(result, { failure: result.expected, pressed: "false", cleared: "", expected: result.expected });
  assert.ok(result.expected);
}

async function fullscreenKeyboardActions(page, buttonSelector, targetSelector) {
  await page.evaluate(({ buttonSelector, targetSelector }) => {
    const button = document.querySelector(buttonSelector);
    const target = document.querySelector(targetSelector);
    let active = null;
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => active
    });
    Object.defineProperty(target, "requestFullscreen", {
      configurable: true,
      value() {
        active = target;
        document.dispatchEvent(new Event("fullscreenchange"));
        return Promise.resolve();
      }
    });
    Object.defineProperty(document, "exitFullscreen", {
      configurable: true,
      value() {
        active = null;
        document.dispatchEvent(new Event("fullscreenchange"));
        return Promise.resolve();
      }
    });
  }, { buttonSelector, targetSelector });

  const button = page.locator(buttonSelector);
  await button.focus();
  await page.keyboard.press("Enter");
  const entered = await page.evaluate(({ buttonSelector, targetSelector }) => ({
    active: document.fullscreenElement === document.querySelector(targetSelector),
    pressed: document.querySelector(buttonSelector).getAttribute("aria-pressed"),
    label: document.querySelector(buttonSelector).getAttribute("aria-label"),
    focusRetained: document.activeElement === document.querySelector(buttonSelector)
  }), { buttonSelector, targetSelector });

  await page.keyboard.press("Space");
  const exited = await page.evaluate(({ buttonSelector }) => ({
    active: document.fullscreenElement === null,
    pressed: document.querySelector(buttonSelector).getAttribute("aria-pressed"),
    label: document.querySelector(buttonSelector).getAttribute("aria-label"),
    focusRetained: document.activeElement === document.querySelector(buttonSelector)
  }), { buttonSelector });

  return { entered, exited };
}

// The hero entrance and the CTA hover both use transform. A completed
// entrance must release that property so the declared hover can take effect.
async function verifyHeroActionHover(browser, origin) {
  for (const theme of ["light", "dark"]) {
    for (const motion of ["no-preference", "reduce"]) {
      const page = await browser.newPage({ viewport: { width: 1366, height: 900 },
        colorScheme: theme, reducedMotion: motion, serviceWorkers: "block" });
      try {
        await page.route("**/*", route => new URL(route.request().url()).origin === origin
          ? route.continue() : route.abort());
        await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
        const action = page.locator(".hero-copy > .button-dark");
        await action.evaluate(async element => {
          await Promise.all(element.getAnimations().map(animation => animation.finished));
        });
        const offset = () => {
          const transform = getComputedStyle(document.querySelector(".hero-copy > .button-dark")).transform;
          return transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m42;
        };
        assert.equal(await page.evaluate(offset), 0, theme + " " + motion + " resting position");
        const waitOffset = target => page.waitForFunction(expected => {
          const transform = getComputedStyle(document.querySelector(".hero-copy > .button-dark")).transform;
          const y = transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m42;
          return Math.abs(y - expected) < 0.1;
        }, target, { timeout: 1500 });
        await action.hover();
        await waitOffset(motion === "reduce" ? 0 : -2);
        await page.mouse.move(0, 0);
        await waitOffset(0);
        const card = page.locator(".environment").first();
        await card.hover();
        await page.waitForFunction(expected => {
          const value = getComputedStyle(document.querySelector(".environment")).transform;
          return Math.abs((value === "none" ? 0 : new DOMMatrixReadOnly(value).m42) - expected) < .1;
        }, motion === "reduce" ? 0 : -4);
        await page.mouse.move(0, 0);
        await page.locator(".environment-feature").evaluate(element => element.classList.add("is-changing"));
        await page.waitForFunction(expected => {
          const value = getComputedStyle(document.querySelector(".environment-feature")).transform;
          return Math.abs((value === "none" ? 0 : new DOMMatrixReadOnly(value).m42) - expected) < .1;
        }, motion === "reduce" ? 0 : 4);
        await page.locator(".environment-feature").evaluate(element => element.classList.remove("is-changing"));
        assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme);
      } finally {
        await page.close();
      }
    }
  }
  console.log("HOME_HERO_ACTION_HOVER_PASS", JSON.stringify({ themes: ["light", "dark"], motion: ["normal", "reduced"] }));
}

// Model the external API locally so a playback error and late callbacks are deterministic.
async function verifyHeroVideoRecovery(browser, origin) {
  const mockApi = `window.__m2dHeroPlayers = [];
    window.YT = { PlayerState: { PLAYING: 1 }, Player: function(frame, options) {
      const record = { frame, events: options.events, destroyed: false };
      record.target = { getIframe: () => frame, playVideo: () => {},
        destroy: () => { record.destroyed = true; frame.remove(); } };
      window.__m2dHeroPlayers.push(record);
      return record.target;
    }}; window.onYouTubeIframeAPIReady();`;
  for (const failFirstLoad of [false, true]) {
    const page = await browser.newPage({ reducedMotion: "reduce", serviceWorkers: "block" });
    let apiLoads = 0;
    try {
      await page.route("**/*", async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        if (url.origin === "https://www.youtube.com" && url.pathname === "/iframe_api") {
          apiLoads++;
          return failFirstLoad && apiLoads === 1 ? route.abort("failed")
            : route.fulfill({ contentType: "application/javascript", body: mockApi });
        }
        if (url.origin === "https://www.youtube-nocookie.com" && url.pathname.startsWith("/embed/"))
          return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Test player</title>" });
        return route.abort();
      });
      await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
      const poster = page.locator("#heroPhonePoster");
      await poster.focus();
      await page.keyboard.press("Enter");
      assert.equal(await poster.evaluate(element => document.activeElement === element), true,
        "keyboard playback keeps focus on the poster while loading");
      if (failFirstLoad) {
        await page.waitForFunction(() => document.querySelector("#heroPhonePoster").getAttribute("aria-disabled") !== "true");
        assert.equal(await page.locator("#casaYouTubeIframeApi").count(), 0, "failed API script is removed");
        assert.equal(await page.getByRole("status").filter({ hasText: "Não foi possível reproduzir o vídeo. Tente novamente." }).count(), 1, "failed load announces recovery");
        await poster.click();
      }
      await page.waitForFunction(() => window.__m2dHeroPlayers?.length === 1);
      await page.evaluate(() => {
        const player = window.__m2dHeroPlayers[0];
        player.events.onReady({ target: player.target });
        player.events.onStateChange({ target: player.target, data: 1 });
      });
      assert.equal(await page.locator("#heroPhoneMedia.is-playing").count(), 1, "playback is visible");
      assert.equal(await page.locator("#heroPhoneMedia iframe").evaluate(frame => document.activeElement === frame), true,
        "playback transfers keyboard focus to the visible player");
      await page.evaluate(() => {
        const player = window.__m2dHeroPlayers[0];
        player.events.onError({ target: player.target, data: 100 });
      });
      assert.deepEqual(await page.evaluate(() => {
        const media = document.querySelector("#heroPhoneMedia"), poster = document.querySelector("#heroPhonePoster");
        return { playing: media.classList.contains("is-playing"), frames: media.querySelectorAll("iframe").length,
          disabled: poster.getAttribute("aria-disabled") === "true", hidden: poster.getAttribute("aria-hidden"), destroyed: window.__m2dHeroPlayers[0].destroyed };
      }), { playing: false, frames: 0, disabled: false, hidden: null, destroyed: true }, "failed playback restores the retry control");
      assert.equal(await poster.evaluate(element => document.activeElement === element), true,
        "a failed player returns keyboard focus to the retry control");
      assert.equal(await page.locator(".hero-phone-playback-status").textContent(), await page.evaluate(() => window.CASA_UI_COPY.video.playbackFailure));
      await poster.click();
      assert.equal(await page.locator(".hero-phone-playback-status").textContent(), "", "retry clears old status");
      await page.waitForFunction(() => window.__m2dHeroPlayers?.length === 2);
      await page.evaluate(() => {
        const [oldPlayer, newPlayer] = window.__m2dHeroPlayers;
        newPlayer.events.onStateChange({ target: newPlayer.target, data: 1 });
        oldPlayer.events.onError({ target: oldPlayer.target, data: 100 });
        oldPlayer.events.onStateChange({ target: oldPlayer.target, data: 1 });
      });
      assert.equal(await page.locator("#heroPhoneMedia.is-playing iframe").count(), 1, "late callbacks cannot alter the retry");
      await page.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
        const previous = window.__m2dHeroPlayers[1];
        previous.events.onStateChange({ target: previous.target, data: 1 });
      });
      assert.deepEqual(await page.evaluate(() => ({
        frames: document.querySelectorAll("#heroPhoneMedia iframe").length,
        playing: document.querySelector("#heroPhoneMedia").classList.contains("is-playing"),
        disabled: document.querySelector("#heroPhonePoster").getAttribute("aria-disabled") === "true",
        destroyed: window.__m2dHeroPlayers[1].destroyed
      })), { frames: 0, playing: false, disabled: false, destroyed: true },
      "a cached page stops playback and ignores old callbacks");
      await poster.click();
      await page.waitForFunction(() => window.__m2dHeroPlayers?.length === 3);
      await page.evaluate(() => {
        const current = window.__m2dHeroPlayers[2];
        current.events.onStateChange({ target: current.target, data: 1 });
      });
      assert.equal(await page.locator("#heroPhoneMedia.is-playing iframe").count(), 1, "playback can restart after restoration");
      await page.locator("#heroPhoneFullscreen").focus();
      await page.evaluate(() => {
        const current = window.__m2dHeroPlayers[2];
        current.events.onError({ target: current.target, data: 100 });
      });
      assert.equal(await page.locator("#heroPhoneFullscreen").evaluate(button => document.activeElement === button), true,
        "playback failure does not steal focus after the user moves elsewhere");
      assert.equal(apiLoads, failFirstLoad ? 2 : 1, "the API is loaded only as needed");
    } finally {
      await page.close();
    }
  }
  console.log("HOME_HERO_VIDEO_RECOVERY_PASS");
}

// A silent API or player must release the poster and allow another attempt.
async function verifySilentHeroRecovery(browser, origin, leaveWhileLoading = false) {
  const page = await browser.newPage({ reducedMotion: "reduce", serviceWorkers: "block" });
  let loads = 0;
  try {
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.origin === "https://www.youtube.com" && url.pathname === "/iframe_api") {
        loads++;
        return route.fulfill({ contentType: "application/javascript", body: loads === 1 ? "" :
          `window.__m2dPlayers = []; window.YT = { PlayerState: { PLAYING: 1 },
           Player: function(frame, options) {
             const player = { events: options.events, destroy() { frame.remove(); } };
             window.__m2dPlayers.push(player); return player;
           }}; window.onYouTubeIframeAPIReady();` });
      }
      if (url.origin === "https://www.youtube-nocookie.com")
        return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Test player</title>" });
      return route.abort();
    });
    await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
    await page.evaluate(() => {
      const set = window.setTimeout.bind(window);
      window.__m2dTimeouts = {};
      window.setTimeout = (callback, delay, ...args) => {
        if (delay === 12000 || delay === 20000) {
          window.__m2dTimeouts[delay] = () => callback(...args);
          return set(callback, 60000, ...args);
        }
        return set(callback, delay, ...args);
      };
    });
    const poster = page.locator("#heroPhonePoster");
    await poster.click();
    await page.waitForFunction(() => Boolean(window.__m2dTimeouts[12000]));
    await page.evaluate((leave) => {
      if (leave) window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      else window.__m2dTimeouts[12000]();
    }, leaveWhileLoading);
    await page.waitForFunction(() => document.querySelector("#heroPhonePoster").getAttribute("aria-disabled") !== "true");
    assert.equal(await page.locator("#casaYouTubeIframeApi").count(), 0, "stalled API is removed");
    await poster.click();
    await page.waitForFunction(() => window.__m2dPlayers?.length === 1);
    await page.evaluate(() => window.__m2dTimeouts[20000]());
    await page.waitForFunction(() => document.querySelector("#heroPhonePoster").getAttribute("aria-disabled") !== "true");
    assert.equal(await page.locator("#heroPhoneMedia iframe").count(), 0, "stalled player is removed");
    await poster.click();
    await page.waitForFunction(() => window.__m2dPlayers?.length === 2);
    await page.evaluate(() => {
      const [oldPlayer, current] = window.__m2dPlayers;
      current.events.onStateChange({ data: 1 });
      oldPlayer.events.onError({ target: oldPlayer });
    });
    assert.equal(await page.locator("#heroPhoneMedia.is-playing iframe").count(), 1, "retry remains playing");
    assert.equal(loads, 2, "successful API is reused");
  } finally {
    await page.close();
  }
}

async function verifyCarouselHistory(browser, origin) {
  const page = await browser.newPage({ reducedMotion: "reduce", serviceWorkers: "block" });
  let releaseImage;
  const held = new Promise(resolve => { releaseImage = resolve; });
  let requested;
  const imageRequested = new Promise(resolve => { requested = resolve; });
  await page.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      return decode.call(this).then(() => {
        if (this.src.includes("/large/sala.webp")) window.__salaDecoded = true;
      });
    };
    Element.prototype.scrollIntoView = function () { window.__scrollCalls = (window.__scrollCalls || 0) + 1; };
  });
  await page.route("**/landing/assets/icons/large/sala.webp", async route => {
    requested();
    await held;
    await route.continue();
  });
  try {
    await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !document.querySelector("#environmentFeature").hasAttribute("aria-busy"));
    const initial = await page.locator("#featureTitle").textContent();
    await page.locator('[data-environment-id="sala"]').click();
    await imageRequested;
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
    releaseImage();
    await page.waitForFunction(() => window.__salaDecoded === true);
    assert.equal(await page.locator("#featureTitle").textContent(), initial, "hidden page ignores the pending selection");
    assert.equal(await page.evaluate(() => window.__scrollCalls || 0), 0, "hidden page does not scroll");
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await page.waitForFunction(() => !document.querySelector("#environmentFeature").hasAttribute("aria-busy"));
    assert.equal(await page.locator("#featureTitle").textContent(),
      await page.locator('[data-environment-id="sala"] strong').textContent(), "restored page resumes the selected image");
    assert.equal(await page.evaluate(() => window.__scrollCalls || 0), 0, "restoration does not replay the old scroll");
  } finally {
    releaseImage();
    await page.close();
  }
  console.log("HOME_CAROUSEL_HISTORY_PASS");
}

async function main() {
  await fs.promises.mkdir(reportDir, { recursive: true });
  const origin = await startServer();
  const browser = await chromium.launch({ headless: true });
  const results = [];
  try {
    await verifyHeroVideoRecovery(browser, origin);
    await verifyCarouselHistory(browser, origin);
    await verifySilentHeroRecovery(browser, origin);
  await verifySilentHeroRecovery(browser, origin, true);
    await verifyHeroActionHover(browser, origin);
    for (const width of [390, 516, 1024, 1366]) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        deviceScaleFactor: 1,
        reducedMotion: "reduce",
        serviceWorkers: "block"
      });
      await page.route("**/*", (route) => {
        const requestOrigin = new URL(route.request().url()).origin;
        return requestOrigin === origin ? route.continue() : route.abort();
      });
      const context = "home hero phone screen at " + width + "px";
      try {
        const response = await page.goto(origin + "/", { waitUntil: "domcontentloaded", timeout: 30000 });
        assert.equal(response?.status(), 200, context + " HTTP");
        await page.locator("#pagination .page-dot").first().waitFor({ state: "attached" });
        assert.deepEqual(await page.locator("#pagination .page-dot").evaluateAll(dots => dots.map(dot => dot.getAttribute("aria-label"))),
          ["Mostrar grupo 1", "Mostrar grupo 2"], context + " pagination accessible names");
        await page.waitForFunction(() => {
          const image = document.querySelector(".hero-image-frame > img");
          const screen = document.getElementById("heroPhoneScreen");
          return image?.complete && image.naturalWidth === 1024
            && image.naturalHeight === 1536 && screen && !screen.hidden;
        }, null, { timeout: 15000 });
        if (width === 390) {
          await verifyNativeFullscreen(page, "#heroPhoneFullscreen", ".hero-phone-player");
          await verifyFullscreenFailure(page, "#heroPhoneFullscreen", ".hero-phone-player");
        }
        const fullscreenLabels = await fullscreenCopyTransition(page, "#heroPhoneFullscreen", ".hero-phone-player");
        assert.deepEqual(fullscreenLabels.open, { label: fullscreenLabels.copy.open, title: fullscreenLabels.copy.open, pressed: "false" }, context + " open fullscreen label");
        assert.deepEqual(fullscreenLabels.close, { label: fullscreenLabels.copy.close, title: fullscreenLabels.copy.close, pressed: "true" }, context + " close fullscreen label");
        assert.deepEqual(fullscreenLabels.reopened, { label: fullscreenLabels.copy.open, title: fullscreenLabels.copy.open, pressed: "false" }, context + " restored fullscreen label");
        if (width === 390) {
          assert.deepEqual(await fullscreenButtonActions(page, "#heroPhoneFullscreen", ".hero-phone-player"), {
            entered: true, exited: true, restoredLabel: fullscreenLabels.copy.open, restoredPressed: "false"
          }, context + " shared fullscreen button actions");
          assert.deepEqual(await fullscreenKeyboardActions(page, "#heroPhoneFullscreen", ".hero-phone-player"), {
            entered: { active: true, pressed: "true", label: fullscreenLabels.copy.close, focusRetained: true },
            exited: { active: true, pressed: "false", label: fullscreenLabels.copy.open, focusRetained: true }
          }, context + " Enter and Space fullscreen actions retain state and focus");
        }
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
        });

        const measured = await page.evaluate(() => {
          const frame = document.querySelector(".hero-image-frame");
          const image = frame.querySelector("img");
          const screen = document.getElementById("heroPhoneScreen");
          const player = screen.querySelector(".hero-phone-player");
          const media = screen.querySelector(".hero-phone-media");
          const poster = screen.querySelector(".hero-phone-poster");
          const play = screen.querySelector(".hero-phone-poster__play");
          const frameBox = frame.getBoundingClientRect();
          const imageBox = image.getBoundingClientRect();
          const screenBox = screen.getBoundingClientRect();
          const playerBox = player.getBoundingClientRect();
          const mediaBox = media.getBoundingClientRect();
          const posterBox = poster.getBoundingClientRect();
          const playBox = play.getBoundingClientRect();
          const posterImageFit = getComputedStyle(poster.querySelector("img")).objectFit;
          const scale = imageBox.width / 1024;
          // Independently anchor the CSS rectangle to the dark screen opening
          // in the exact, hash-pinned artwork. Rasterize the stretched SVG at
          // its 1024x1536 viewBox so the embedded image's native dimensions do
          // not skew the measurement.
          const canvas = document.createElement("canvas");
          canvas.width = 1024;
          canvas.height = 1536;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
          const luminance = (x, y) => {
            const offset = (y * canvas.width + x) * 4;
            return (pixels[offset] + pixels[offset + 1] + pixels[offset + 2]) / 3;
          };
          const longestDarkRun = (axis, fixed) => {
            const start = axis === "row" ? 256 : 512;
            const end = axis === "row" ? 768 : 1450;
            const runs = [];
            let runStart = null;
            for (let position = start; position <= end; position += 1) {
              const x = axis === "row" ? position : fixed;
              const y = axis === "row" ? fixed : position;
              const isDark = luminance(x, y) < 20;
              if (isDark && runStart === null) runStart = position;
              if ((!isDark || position === end) && runStart !== null) {
                const runEnd = isDark && position === end ? position : position - 1;
                runs.push({ start: runStart, end: runEnd, length: runEnd - runStart + 1 });
                runStart = null;
              }
            }
            return runs.sort((left, right) => right.length - left.length)[0] || null;
          };
          const artworkAnchor = {
            threshold: "mean RGB < 20",
            horizontal: [900, 1000, 1200].map((y) => ({ y, run: longestDarkRun("row", y) })),
            vertical: [480, 500].map((x) => ({ x, run: longestDarkRun("column", x) }))
          };
          return {
            screen: {
              left: Number(screen.dataset.screenLeft),
              top: Number(screen.dataset.screenTop),
              width: Number(screen.dataset.screenWidth),
              height: Number(screen.dataset.screenHeight)
            },
            frame: { left: frameBox.left, top: frameBox.top, right: frameBox.right, bottom: frameBox.bottom },
            image: { left: imageBox.left, top: imageBox.top, width: imageBox.width, height: imageBox.height },
            actual: { left: screenBox.left, top: screenBox.top, width: screenBox.width, height: screenBox.height },
            player: { left: playerBox.left, top: playerBox.top, width: playerBox.width, height: playerBox.height },
            media: { left: mediaBox.left, top: mediaBox.top, width: mediaBox.width, height: mediaBox.height },
            poster: { left: posterBox.left, top: posterBox.top, width: posterBox.width, height: posterBox.height },
            play: { left: playBox.left, top: playBox.top, width: playBox.width, height: playBox.height },
            posterImageFit,
            artworkAnchor,
            expected: {
              left: imageBox.left + 305 * scale,
              top: imageBox.top + 617 * scale,
              width: 350 * scale,
              height: 779 * scale
            }
          };
        });
        assert.deepEqual(measured.screen, expected, context + " calibration");
        for (const anchor of measured.artworkAnchor.horizontal) {
          assert.ok(anchor.run && Math.abs(anchor.run.start - expected.left) <= 1
            && Math.abs(anchor.run.length - expected.width) <= 1,
          context + " artwork horizontal screen edge drift: " + JSON.stringify(measured.artworkAnchor));
        }
        for (const anchor of measured.artworkAnchor.vertical) {
          assert.ok(anchor.run && Math.abs(anchor.run.start - expected.top) <= 1
            && Math.abs(anchor.run.length - expected.height) <= 1,
          context + " artwork vertical screen edge drift (1px antialias tolerance): " + JSON.stringify(measured.artworkAnchor));
        }
        for (const edge of ["left", "top", "width", "height"]) {
          assert.ok(closeEnough(measured.actual[edge], measured.expected[edge]),
            context + " " + edge + " drift: " + JSON.stringify(measured));
        }
        assert.ok(measured.actual.left >= measured.frame.left - 1
          && measured.actual.left + measured.actual.width <= measured.frame.right + 1,
        context + " screen exceeds horizontal art crop: " + JSON.stringify(measured));
        assert.ok(measured.actual.top >= measured.frame.top - 1
          && measured.actual.top + measured.actual.height <= measured.frame.bottom + 1,
        context + " screen exceeds vertical art crop: " + JSON.stringify(measured));
        assert.ok(closeEnough(measured.player.left, measured.actual.left + 2, 0.1)
          && closeEnough(measured.player.top, measured.actual.top + 2, 0.1)
          && closeEnough(measured.player.width, measured.actual.width - 4, 0.1)
          && closeEnough(measured.player.height, measured.actual.height - 4, 0.1),
        context + " player bezel inset is not exactly 2px: " + JSON.stringify(measured));
        for (const layer of ["media", "poster"]) {
          for (const edge of ["left", "top", "width", "height"]) {
            assert.ok(closeEnough(measured[layer][edge], measured.player[edge], 0.25),
              context + " " + layer + " does not fill player: " + JSON.stringify(measured));
          }
        }
        assert.equal(measured.posterImageFit, "contain", context + " poster crop must match the native player aspect ratio");
        assert.ok(closeEnough(measured.play.left + measured.play.width / 2, measured.media.left + measured.media.width / 2, 0.25)
          && closeEnough(measured.play.top + measured.play.height / 2, measured.media.top + measured.media.height / 2, 0.25),
        context + " poster play control is not centered: " + JSON.stringify(measured));
        assert.ok(measured.player.width >= 200 && measured.player.height >= 200,
          context + " YouTube viewport is below the documented 200px minimum: " + JSON.stringify(measured));

        if (process.env.M2D_CAPTURE_REVIEW === "1") {
          await page.locator(".hero-art").screenshot({
            path: path.join(reportDir, "home-hero-phone-" + width + ".png")
          });
        }
        if (width === 390) {
          const title = await page.evaluate(() => {
            window.YT = { Player: function () {}, PlayerState: { PLAYING: 1 } };
            return window.CASA_UI_COPY.video.presentationTitle;
          });
          await page.locator("#heroPhonePoster").click();
          assert.equal(await page.locator(".hero-phone-media__iframe").getAttribute("title"), title,
            "Home video iframe uses the shared accessible title");
        }
        results.push({ width, ...measured });
        console.log("HOME_HERO_PHONE_GEOMETRY_CASE " + JSON.stringify({ width, actual: measured.actual }));
      } finally {
        await page.close();
      }
    }
    const howPage = await browser.newPage({ viewport: { width: 1024, height: 900 }, serviceWorkers: "block" });
    await howPage.route("**/*", (route) => {
      const requestOrigin = new URL(route.request().url()).origin;
      return requestOrigin === origin ? route.continue() : route.abort();
    });
    try {
      const response = await howPage.goto(origin + "/how-it-works/", { waitUntil: "domcontentloaded", timeout: 30000 });
      assert.equal(response?.status(), 200, "How it works fullscreen labels HTTP");
      // The editorial panel follows the selected card's row across responsive layouts.
      for (const width of [390, 1024]) {
        await howPage.setViewportSize({ width, height: 900 });
        const cards = howPage.locator("[data-economy]");
        assert.equal(await cards.count(), 6, "all editorial cards are available");
        for (let index = 0; index < 6; index++) {
          await cards.nth(index).click();
          const state = await howPage.evaluate((selected) => {
            const grid = document.querySelector(".economy-grid");
            const items = [...grid.querySelectorAll("[data-economy]")];
            const panel = document.getElementById("economyDetail");
            const columns = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length);
            const last = Math.min(items.length - 1, Math.ceil((selected + 1) / columns) * columns - 1);
            return {
              expanded: items.map(card => card.getAttribute("aria-expanded")),
              visible: !panel.hidden,
              inRow: items[last].nextElementSibling === panel,
              content: Boolean(panel.querySelector("h3")?.textContent && panel.querySelector("p")?.textContent)
            };
          }, index);
          assert.deepEqual(state.expanded, Array.from({ length: 6 }, (_, i) => String(i === index)));
          assert.ok(state.visible && state.inRow && state.content, "editorial panel follows its selected row");
          await cards.nth(index).click();
          assert.equal(await howPage.locator("#economyDetail").isHidden(), true, "selected card closes its panel");
        }
      }
      await howPage.locator("#howVideoFullscreen").waitFor({ state: "attached" });
      const videoTitle = await howPage.evaluate(() => window.CASA_UI_COPY.video.presentationTitle);
      assert.equal(await howPage.locator("#howVideoPlayer").getAttribute("title"), videoTitle,
        "How it works video iframe uses the same shared accessible title");
      await verifyNativeFullscreen(howPage, "#howVideoFullscreen", ".video-embed");
      await verifyFullscreenFailure(howPage, "#howVideoFullscreen", ".video-embed");
      const fullscreenLabels = await fullscreenCopyTransition(howPage, "#howVideoFullscreen", ".video-embed");
      assert.deepEqual(fullscreenLabels.open, { label: fullscreenLabels.copy.open, title: fullscreenLabels.copy.open, pressed: "false" }, "How it works open fullscreen label");
      assert.deepEqual(fullscreenLabels.close, { label: fullscreenLabels.copy.close, title: fullscreenLabels.copy.close, pressed: "true" }, "How it works close fullscreen label");
      assert.deepEqual(fullscreenLabels.reopened, { label: fullscreenLabels.copy.open, title: fullscreenLabels.copy.open, pressed: "false" }, "How it works restored fullscreen label");
      assert.deepEqual(await fullscreenButtonActions(howPage, "#howVideoFullscreen", ".video-embed"), {
        entered: true, exited: true, restoredLabel: fullscreenLabels.copy.open, restoredPressed: "false"
      }, "How it works shared fullscreen button actions");
      assert.deepEqual(await fullscreenKeyboardActions(howPage, "#howVideoFullscreen", ".video-embed"), {
        entered: { active: true, pressed: "true", label: fullscreenLabels.copy.close, focusRetained: true },
        exited: { active: true, pressed: "false", label: fullscreenLabels.copy.open, focusRetained: true }
      }, "How it works Enter and Space fullscreen actions retain state and focus");
      const panelLifecycle = await howPage.evaluate(() => {
        const card = document.querySelector("[data-economy]");
        const panel = document.getElementById("economyDetail");
        card.click();
        const request = window.requestAnimationFrame, cancel = window.cancelAnimationFrame;
        const frames = new Map();
        let next = 0;
        window.requestAnimationFrame = callback => { frames.set(++next, callback); return next; };
        window.cancelAnimationFrame = id => frames.delete(id);
        try {
          window.dispatchEvent(new Event("resize"));
          window.dispatchEvent(new Event("resize"));
          const coalesced = frames.size === 1;
          window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
          const cancelled = frames.size === 0;
          window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
          const resumed = frames.size === 1;
          for (const callback of frames.values()) callback();
          frames.clear();
          const visible = !panel.hidden;
          window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false }));
          card.click();
          window.dispatchEvent(new Event("resize"));
          return { coalesced, cancelled, resumed, visible, disposed: !panel.hidden && frames.size === 0 };
        } finally {
          window.requestAnimationFrame = request;
          window.cancelAnimationFrame = cancel;
        }
      });
      assert.deepEqual(panelLifecycle, {
        coalesced: true, cancelled: true, resumed: true, visible: true, disposed: true
      }, "editorial panel cancels pending placement, resumes from history and disposes listeners");
      console.log("HOME_HERO_PHONE_FULLSCREEN_COPY_CASE PASS");
      console.log("HOW_IT_WORKS_FULLSCREEN_COPY_CASE PASS");
    } finally {
      await howPage.close();
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  await fs.promises.writeFile(
    path.join(reportDir, "home-hero-phone-geometry.json"),
    JSON.stringify({
      schema: "HomeHeroPhoneGeometry/1.0",
      sourceAssetSha256: assetSha256,
      calibration: expected,
      localOnly: true,
      results
    }, null, 2) + "\n"
  );
  console.log("HOME_HERO_PHONE_GEOMETRY_PASS " + JSON.stringify({ viewports: results.map(item => item.width) }));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
