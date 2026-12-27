"use strict";

const { chromium } = require("playwright");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "../../app");
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };
const server = http.createServer((request, response) => {
  const pathname = new URL(request.url, "http://127.0.0.1").pathname;
  let file = path.resolve(root, "." + decodeURIComponent(pathname));
  if (file !== root && !file.startsWith(root + path.sep)) {
    response.writeHead(403).end();
    return;
  }
  if (pathname.endsWith("/")) file = path.join(file, "index.html");
  try {
    const data = fs.readFileSync(file);
    const extension = path.extname(file);
    response.writeHead(200, {
      "Content-Type": types[extension] || "application/octet-stream",
      // Simulate a warm browser cache. Hosted cache headers are a separate contract.
      "Cache-Control": extension === ".css" ? "public, max-age=3600" : "no-store",
    });
    response.end(data);
  } catch {
    response.writeHead(404).end();
  }
});

(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    headless: true,
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  });
  try {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    const versions = new Map();
    const shared = ["/public-theme.css", "/ui-theme.css", "/landing/landing.css"];
    for (const route of ["/", "/about/", "/how-it-works/", "/viewer/", "/access/", "/admin.html", "/config/", "/"]) {
      const response = await page.goto(origin + route, { waitUntil: "load" });
      assert.equal(response.status(), 200);
      const resources = await page.evaluate(() =>
        [...document.querySelectorAll('link[rel="stylesheet"]')].map((link) => ({
          url: new URL(link.href).pathname, query: new URL(link.href).search,
        }))
      );
      const expected = route === "/" || route === "/about/" || route === "/how-it-works/"
        ? shared : route === "/admin.html" || route === "/config/" ? ["/ui-theme.css"] : shared.slice(0, 2);
      for (const url of expected) {
        assert.equal(resources.filter((resource) => resource.url === url).length, 1, route + " " + url);
      }
      for (const item of resources.filter((resource) => shared.includes(resource.url))) {
        assert.ok(item.query, item.url + " must be versioned");
        if (versions.has(item.url)) assert.equal(item.query, versions.get(item.url), item.url);
        versions.set(item.url, item.query);
      }
      if (route !== "/how-it-works/" && route !== "/config/") continue;
      const backgrounds = [];
      for (const theme of ["light", "dark"]) {
        const style = await page.evaluate(({ route, theme }) => {
          document.documentElement.dataset.theme = theme;
          let card;
          if (route === "/how-it-works/") {
            card = document.querySelector(".module-grid > .module-card");
          } else {
            document.querySelector("#probe")?.remove();
            const list = document.createElement("div");
            list.id = "probe";
            list.className = "module-list";
            list.innerHTML = '<div class="module-card"><span class="module-card__toggle"></span></div>'
              + '<div class="module-card is-selected"><span class="module-card__toggle"></span>'
              + '<button class="module-card__inspect">Inspecionar</button></div>'
              + '<div class="module-card is-blocked"><span class="module-card__toggle"></span></div>';
            document.body.append(list);
            card = list.querySelector(".is-selected");
          }
          const css = getComputedStyle(card);
          const background = css.backgroundColor;
          const blocked = document.querySelector("#probe .is-blocked .module-card__toggle");
          const ordinary = document.querySelector("#probe .module-card:not(.is-selected):not(.is-blocked)");
          // Editorial cards have no selection state, even if a consumer uses the same class name.
          let editorialUnchanged = null;
          if (route === "/how-it-works/") {
            card.classList.add("is-selected", "is-blocked");
            editorialUnchanged = getComputedStyle(card).backgroundColor === background;
            card.classList.remove("is-selected", "is-blocked");
          }
          return {
            display: css.display, background, editorialUnchanged,
            ordinaryBackground: ordinary ? getComputedStyle(ordinary).backgroundColor : null,
            blocked: blocked ? getComputedStyle(blocked).opacity : null,
          };
        }, { route, theme });
        assert.equal(style.display, route === "/how-it-works/" ? "flex" : "grid");
        if (route === "/config/") {
          assert.equal(style.blocked, "0.62", theme + " blocked toggle");
          assert.notEqual(style.background, style.ordinaryBackground, theme + " selected card");
          await page.keyboard.press("Tab");
          const inspect = page.locator("#probe .module-card__inspect");
          await inspect.focus();
          const focus = await inspect.evaluate(element => {
            const css = getComputedStyle(element);
            return { visible: element.matches(":focus-visible"), style: css.outlineStyle, width: css.outlineWidth };
          });
          assert.deepEqual(focus, { visible: true, style: "solid", width: "2px" }, theme + " keyboard focus");
        } else {
          assert.equal(style.editorialUnchanged, true, theme + " editorial card stays independent");
        }
        backgrounds.push(style.background);
      }
      assert.notEqual(backgrounds[0], backgrounds[1], route + " theme backgrounds");
    }
    const cache = await page.evaluate(() =>
      performance.getEntriesByType("resource").filter((entry) => entry.name.includes("ui-theme.css"))
        .map((entry) => ({ transfer: entry.transferSize, body: entry.encodedBodySize }))
    );
    assert.ok(cache.some((entry) => entry.transfer === 0 && entry.body > 0), "warm shared stylesheet cache");
    assert.equal(versions.size, shared.length);
    await context.close();
    console.log("Shared stylesheet identity, local cache and card scope: PASS");
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
  server.close();
});
