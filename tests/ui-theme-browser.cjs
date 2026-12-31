"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const shells = [
  { path: "/", placement: ".site-header .header-actions", order: { before: ".menu-toggle" }, keyboard: { start: ".brand", key: "Tab" }, target: { mobile: 44, desktop: 44 } },
  { path: "/about/", placement: ".site-header .header-actions", order: { before: ".menu-toggle" }, keyboard: { start: ".brand", key: "Tab" }, target: { mobile: 44, desktop: 44 } },
  { path: "/how-it-works/", placement: ".site-header .header-actions", order: { before: ".menu-toggle" }, keyboard: { start: ".brand", key: "Tab" }, target: { mobile: 44, desktop: 44 } },
  { path: "/viewer/", placement: ".viewer-header .header-actions", order: { after: ".back-link", before: ".viewer-header__menu-toggle" }, keyboard: { start: ".viewer-brand", key: "Tab" }, target: { mobile: 44, desktop: 44 } },
  { path: "/config/", placement: ".private-header__actions", order: { after: "#restoreButton", before: ".private-menu-toggle" }, keyboard: { start: "#restoreButton", key: "Tab" }, target: { mobile: 44, desktop: 40 } },
  { path: "/admin.html", placement: ".private-header__actions", order: { first: true }, keyboard: { start: ".private-header__brand", key: "Tab" }, target: { mobile: 44, desktop: 40 } },
  { path: "/access/manage.html", placement: ".private-header__actions", order: { first: true }, keyboard: { start: ".private-header__brand", key: "Tab" }, target: { mobile: 44, desktop: 40 } },
  { path: "/access/", placement: ".private-header__actions", order: { first: true }, keyboard: { start: ".private-header__brand", key: "Tab" }, target: { mobile: 44, desktop: 40 } }
];
const viewports = [
  { name: "mobile", width: 375, height: 812 },
  { name: "desktop", width: 1280, height: 900 }
];
const visuallyHiddenRule = /\.visually-hidden\s*\{/g;
const sharedCss = fs.readFileSync(path.join(__dirname, "../app/ui-theme.css"), "utf8");
const adminCss = fs.readFileSync(path.join(__dirname, "../app/admin/admin.css"), "utf8");
assert.equal((sharedCss.match(visuallyHiddenRule) || []).length, 1,
  "ui-theme.css owns the single shared visually-hidden definition");
assert.equal((adminCss.match(visuallyHiddenRule) || []).length, 0,
  "Admin CSS does not duplicate the shared visually-hidden definition");
const configCss = fs.readFileSync(path.join(__dirname, "../app/styles.css"), "utf8");
assert.equal((configCss.match(visuallyHiddenRule) || []).length, 0,
  "Configurator CSS does not duplicate the shared visually-hidden definition");

const targetUrl = new URL(process.env.MOBILE_INTERACTIONS_URL || "http://127.0.0.1:8123/config/");
assert(["127.0.0.1", "localhost"].includes(targetUrl.hostname),
  "theme shell browser gate must use the anonymous local V5 fixture, not a deployed site");
const origin = targetUrl.origin;
const outputDir = process.argv[2] || "/tmp/mobile-browser-review";

// P-TOKEN-02A1 changed exactly two global outline-color declarations in
// #268 (2babbebd -> 1a69ff76). Reverse only those values on the live CSSOM;
// compare the very same focused element and cascade in each palette.
const focusReference = {
  light: { legacy: "#684d1e", approved: "rgb(139, 106, 64)" },
  dark: { legacy: "#e0c478", approved: "rgb(216, 188, 124)" },
};
async function compareFocusAlias(locator, palette, label) {
  const reference = focusReference[palette];
  const result = await locator.evaluate((element, { palette, legacy }) => {
    const root = document.documentElement;
    const sheet = [...document.styleSheets].find(item => item.href &&
      new URL(item.href, document.baseURI).pathname === "/ui-theme.css");
    if (!sheet) throw new Error("Shared theme stylesheet missing");
    const selector = 'html[data-theme="' + palette + '"] :focus-visible';
    const rules = [...sheet.cssRules].filter(rule => rule.selectorText === selector);
    if (rules.length !== 1) throw new Error("Expected one global focus rule: " + selector);
    const rule = rules[0], value = rule.style.getPropertyValue("outline-color");
    const priority = rule.style.getPropertyPriority("outline-color");
    if (value.trim() !== "var(--ui-theme-focus)") throw new Error("Expected integrated alias: " + value);
    const read = () => {
      const style = getComputedStyle(element);
      return {
        active: document.activeElement === element,
        focusVisible: element.matches(":focus-visible"),
        color: style.outlineColor, style: style.outlineStyle,
        width: style.outlineWidth, offset: style.outlineOffset,
        boxShadow: style.boxShadow,
      };
    };
    const current = read();
    let baseline;
    try {
      rule.style.setProperty("outline-color", legacy, priority);
      baseline = read();
    } finally {
      rule.style.setProperty("outline-color", value, priority);
    }
    return { palette: root.dataset.theme, current, baseline, restored: read() };
  }, { palette, legacy: reference.legacy });
  assert.equal(result.palette, palette, label + " palette");
  assert.equal(result.current.active, true, label + " actual focused control");
  assert.equal(result.current.focusVisible, true, label + " real keyboard focus-visible");
  assert.deepEqual(result.current, result.baseline, label + " alias preserves literal-baseline computed focus");
  assert.deepEqual(result.restored, result.current, label + " CSSOM restored after isolated comparison");
  // Record, never force, the separate approved VIS-002 reference.
  const referenceComparison = {
    color: result.current.color === reference.approved,
    width: result.current.width === "4px",
    offset: result.current.offset === "3px",
  };
  return { control: label, palette, computed: result.current, equivalent: true, referenceComparison };
}

async function assertModuleCardScopes(browser, origin) {
  const page = await browser.newPage({ reducedMotion: "reduce", serviceWorkers: "block" });
  await page.route("**/*", route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  try {
    await page.goto(origin + "/config/", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === "validated");
    const card = page.locator(".module-list > .module-card").first();
    await card.waitFor();
    await card.evaluate(node => { node.style.transition = "none"; });
    for (const theme of ["light", "dark"]) {
      await page.evaluate(mode => window.CASA_UI_THEME.setMode(mode), theme);
      await page.mouse.move(0, 0);
      const read = () => card.evaluate(node => getComputedStyle(node).backgroundColor);
      const resting = await read();
      await card.hover();
      const hover = await read();
      await page.mouse.move(0, 0);
      await card.evaluate(node => node.classList.add("is-selected"));
      const selected = await read();
      await card.evaluate(node => node.classList.remove("is-selected"));
      assert.notEqual(hover, resting, theme + " configurator card hover remains visible");
      assert.notEqual(selected, resting, theme + " configurator selection remains visible");
    }
    await page.goto(origin + "/how-it-works/", { waitUntil: "load" });
    for (const theme of ["light", "dark"]) {
      await page.evaluate(mode => window.CASA_UI_THEME.setMode(mode), theme);
      await page.waitForFunction(mode => {
        const card = document.querySelector(".module-grid > .module-card");
        const probe = document.createElement("span");
        probe.style.backgroundColor = "var(--public-surface)";
        document.body.append(probe);
        const expected = mode === "dark" ? getComputedStyle(probe).backgroundColor : "rgb(246, 241, 234)";
        probe.remove();
        return getComputedStyle(card).backgroundColor === expected;
      }, theme);
      const colors = await page.evaluate(() => {
        const probe = document.createElement("span");
        probe.style.backgroundColor = "var(--public-surface)";
        document.body.append(probe);
        const dark = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return { dark, card: getComputedStyle(document.querySelector(".module-grid > .module-card")).backgroundColor };
      });
      assert.equal(colors.card, theme === "dark" ? colors.dark : "rgb(246, 241, 234)",
        theme + " editorial card retains its own surface");
    }
  } finally {
    await page.close();
  }
}

async function assertBrandSwapDuringSlowLoad(browser, origin) {
  const page = await browser.newPage({ colorScheme: "dark", serviceWorkers: "block" });
  let releaseLight;
  const lightGate = new Promise(resolve => { releaseLight = resolve; });
  try {
    await page.addInitScript(() => localStorage.setItem("casa-ui-theme-mode-v1", "dark"));
    await page.route("**/branding/logo-light-splash-1548.png", async route => {
      await lightGate;
      try { await route.continue(); } catch (_) { /* Request may have been canceled. */ }
    });
    await page.goto(origin + "/config/", { waitUntil: "domcontentloaded" });
    const readBrand = () => page.evaluate(() => {
      const header = document.querySelector(".private-header--config");
      const light = header.querySelector(".brand__logo--light");
      const dark = header.querySelector(".brand__logo--dark");
      return {
        theme: document.documentElement.dataset.theme,
        background: getComputedStyle(header).backgroundColor,
        light: { visible: getComputedStyle(light).display !== "none", src: light.getAttribute("src") },
        dark: { visible: getComputedStyle(dark).display !== "none", src: dark.getAttribute("src") }
      };
    });
    await page.waitForFunction(() => {
      const dark = document.querySelector(".private-header--config .brand__logo--dark");
      return dark.complete && dark.naturalWidth > 0 && getComputedStyle(dark).display !== "none";
    });
    assert.deepEqual(await readBrand(), {
      theme: "dark", background: "rgb(23, 24, 22)",
      light: { visible: false, src: "/branding/logo-light-splash-1548.png" },
      dark: { visible: true, src: "/branding/logo-dark-splash-1548.png" }
    });
    await page.evaluate(() => window.CASA_UI_THEME.setMode("light"));
    assert.deepEqual(await readBrand(), {
      theme: "light", background: "rgb(255, 255, 255)",
      light: { visible: true, src: "/branding/logo-light-splash-1548.png" },
      dark: { visible: false, src: "/branding/logo-dark-splash-1548.png" }
    }, "the dark logo never remains visible on the light header while the light asset loads");
    await page.evaluate(() => window.CASA_UI_THEME.setMode("dark"));
    assert.equal((await readBrand()).dark.visible, true);
    releaseLight();
    await page.evaluate(() => window.CASA_UI_THEME.setMode("light"));
    await page.waitForFunction(() => {
      const light = document.querySelector(".private-header--config .brand__logo--light");
      return light.complete && light.naturalWidth > 0 && getComputedStyle(light).display !== "none";
    });
    assert.equal((await readBrand()).dark.visible, false);
  } finally {
    releaseLight();
    await page.close();
  }
}

// Read the actual consumer's computed style against its inherited theme token.
async function assertConsumerToken(locator, property, token, label) {
  await locator.waitFor({ state: "attached", timeout: 10000 });
  const result = await locator.evaluate((element, { property, token }) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${token})`;
    element.appendChild(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();
    return { actual: getComputedStyle(element)[property], expected };
  }, { property, token });
  assert.equal(result.actual, result.expected, label);
}

async function assertCachedThemeRefresh(browser) {
  const context = await browser.newContext({ colorScheme: "light", serviceWorkers: "block" });
  try {
    const cached = await context.newPage();
    await cached.addInitScript(() => window.addEventListener("storage", event => event.stopImmediatePropagation(), true));
    await cached.goto(origin + "/about/", { waitUntil: "domcontentloaded" });
    await cached.evaluate(() => window.CASA_UI_THEME.setMode("light"));
    const other = await context.newPage();
    await other.goto(origin + "/about/", { waitUntil: "domcontentloaded" });
    await other.evaluate(() => window.CASA_UI_THEME.setMode("dark"));
    assert.equal(await cached.evaluate(() => window.CASA_UI_THEME.getMode()), "light");
    await cached.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    assert.equal(await cached.locator("html").getAttribute("data-theme"), "dark", "restored page reads the latest theme");
    await other.evaluate(() => localStorage.clear());
    await cached.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    assert.equal(await cached.locator("html").getAttribute("data-theme-mode"), "auto", "restored page handles cleared storage");
  } finally {
    await context.close();
  }
}

// Verify the Admin controls against the existing theme focus alias in their real cascade.
async function assertAdminFocusAlias(browser, origin) {
  const page = await browser.newPage({ reducedMotion: "reduce", serviceWorkers: "block" });
  await page.route("**/*", route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  try {
    await page.goto(origin + "/admin.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => Boolean(window.CASA_UI_THEME));
    await page.evaluate(() => {
      const fixture = document.createElement("div");
      fixture.id = "admin-focus-fixture";
      const start = document.createElement("button");
      start.textContent = "Início do teste";
      const button = document.createElement("button");
      button.textContent = "Controle";
      const label = document.createElement("label");
      label.className = "pricing-publication-switch";
      const input = document.createElement("input");
      input.type = "checkbox";
      label.append(input, "Publicação");
      fixture.append(start, button, label);
      document.body.append(fixture);
    });
    for (const theme of ["light", "dark"]) {
      await page.evaluate(mode => window.CASA_UI_THEME.setMode(mode), theme);
      const expected = await page.evaluate(() => {
        const sample = document.createElement("span");
        sample.style.color = "var(--ui-theme-focus)";
        document.body.append(sample);
        const color = getComputedStyle(sample).color;
        sample.remove();
        return color;
      });
      await page.locator("#admin-focus-fixture button").first().focus();
      for (const [selector, width] of [["#admin-focus-fixture button:nth-child(2)", "2px"],
        ["#admin-focus-fixture input", "3px"]]) {
        await page.keyboard.press("Tab");
        const result = await page.locator(selector).evaluate(element => {
          const style = getComputedStyle(element);
          return { active: document.activeElement === element, visible: element.matches(":focus-visible"),
            color: style.outlineColor, width: style.outlineWidth, offset: style.outlineOffset };
        });
        assert.deepEqual(result, { active: true, visible: true, color: expected, width, offset: "3px" },
          theme + " " + selector + " uses the shared focus role");
      }
    }
  } finally {
    await page.close();
  }
}

// Scene containers clip overflow. Keep the keyboard ring inside each hotspot
// so it remains visible even at the edge of the image.
async function assertSceneFocusInset(browser) {
  const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
  const readCss = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  const shared = readCss("app/core/scene-component.css");
  const themeCss = readCss("app/ui-theme.css");
  try {
    for (const [sheet, container, width] of [
      ["app/styles.css", "viewer", 3],
      ["app/viewer/viewer.css", "scene-stage", 4]
    ]) {
      const css = (container === "scene-stage" ? readCss("app/public-theme.css") : "") + readCss(sheet);
      for (const theme of ["light", "dark"]) for (const forcedColors of ["none", "active"]) {
        await page.emulateMedia({ forcedColors });
        await page.setContent('<html data-theme="' + theme + '"><head><style>' + shared + css + themeCss
          + '</style></head><body><div class="' + container
          + '" style="position:fixed;left:0;top:0;width:200px;height:100px;overflow:hidden">'
          + '<button class="scene-hotspot" style="left:0;top:0;width:28px;height:28px">1</button></div></body></html>');
        await page.keyboard.press("Tab");
        const ring = await page.locator(".scene-hotspot").evaluate(element => {
          const style = getComputedStyle(element);
          return { visible: element.matches(":focus-visible"), style: style.outlineStyle,
            width: parseFloat(style.outlineWidth), offset: parseFloat(style.outlineOffset),
            shadow: style.boxShadow, x: element.getBoundingClientRect().x,
            y: element.getBoundingClientRect().y };
        });
        assert.equal(ring.visible, true, sheet + " keyboard focus");
        assert.equal(ring.style, "solid", sheet + " visible outline");
        assert.equal(ring.width, width);
        assert.ok(ring.offset + ring.width <= 0, sheet + " ring stays inside clipped bounds");
        assert.equal(ring.x, 0);
        assert.equal(ring.y, 0);
        if (forcedColors === "none") assert.match(ring.shadow, /inset/, sheet + " local contrast");
      }
    }
  } finally { await page.close(); }
}

// Compare the shared tag with the former consumer declarations in the same cascade.
async function assertSceneTagSkin(browser) {
  const page = await browser.newPage();
  const readCss = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  try {
    for (const [sheet, color] of [["app/styles.css", "var(--accent-strong)"], ["app/viewer/viewer.css", "#d8cbbb"]]) {
      for (const theme of ["light", "dark"]) for (const state of ["", "is-selected"]) {
        await page.setContent('<html data-theme="' + theme + '"><head><style>'
          + readCss("app/core/scene-component.css") + readCss("app/public-theme.css")
          + readCss(sheet) + readCss("app/ui-theme.css")
          + '</style></head><body><button class="scene-hotspot ' + state + '">'
          + '<span class="scene-hotspot__tag">1</span>'
          + '<span id="legacy" style="border:1px solid rgba(226,201,145,.8);border-radius:50%;'
          + 'background:#1b1c1a;font-size:11px;font-weight:800;color:' + color + '">1</span>'
          + '</button></body></html>');
        const values = await page.evaluate(() => {
          const properties = ["borderTopColor", "borderTopWidth", "borderTopStyle", "borderTopLeftRadius",
            "backgroundColor", "fontSize", "fontWeight", "color"];
          return [".scene-hotspot__tag", "#legacy"].map(selector => {
            const style = getComputedStyle(document.querySelector(selector));
            return properties.map(property => style[property]);
          });
        });
        assert.deepEqual(values[0], values[1], sheet + " " + theme + " " + state + " tag skin");
      }
    }
  } finally { await page.close(); }
}

async function main() {
  fs.mkdirSync(outputDir, { recursive: true });
  const browser = await chromium.launch({ headless: true,
    ...(process.env.M2D_CHROMIUM_CHANNEL ? { channel: process.env.M2D_CHROMIUM_CHANNEL } : {}) });
  const results = [];

  try {
    await assertAdminFocusAlias(browser, origin);
    await assertModuleCardScopes(browser, origin);
    await assertSceneFocusInset(browser);
    await assertSceneTagSkin(browser);
    await assertBrandSwapDuringSlowLoad(browser, origin);
    await assertCachedThemeRefresh(browser);
    for (const viewport of viewports) {
      for (const shell of shells) {
        const page = await browser.newPage({
          viewport: { width: viewport.width, height: viewport.height },
          deviceScaleFactor: 1,
          colorScheme: "light",
          reducedMotion: "reduce",
          serviceWorkers: "block"
        });
        await page.route("**/*", (route) => {
          const requestOrigin = new URL(route.request().url()).origin;
          return requestOrigin === origin ? route.continue() : route.abort();
        });

        try {
          const response = await page.goto(origin + shell.path, {
            waitUntil: "domcontentloaded",
            timeout: 20000
          });
          assert.equal(response && response.status(), 200, shell.path + " HTTP");
          if (shell.path === "/config/") {
            const aligned = await page.locator(".private-header--config").evaluate(header => {
              const brand = header.querySelector(".private-header__brand").getBoundingClientRect();
              const actions = header.querySelector(".private-header__actions").getBoundingClientRect();
              return Math.abs((brand.top + brand.bottom) - (actions.top + actions.bottom)) <= 2
                && brand.right <= actions.left;
            });
            assert(aligned, "Configurator brand and actions share one header row at this viewport");
            assert.equal(await page.locator(".private-header--config .private-header__page-name").isVisible(), false,
              "Configurator title is available to assistive technology without occupying header space");
          }
          const hiddenSelector = shell.path === "/admin.html"
            ? ".private-header__brand strong.visually-hidden"
            : shell.path === "/config/"
              ? "h1.visually-hidden"
              : null;
          const visuallyHiddenUtility = hiddenSelector ? page.locator(hiddenSelector) : null;
          if (visuallyHiddenUtility) {
            const utility = visuallyHiddenUtility;
            assert.equal(await utility.count(), 1, shell.path + " has one visually-hidden consumer");
            const measuredUtility = await utility.evaluate((element) => {
              const style = getComputedStyle(element);
              return {
                text: element.textContent.trim(),
                position: style.position,
                width: style.width,
                height: style.height,
                overflow: style.overflow,
                clip: style.clip,
                margin: style.margin,
                whiteSpace: style.whiteSpace,
                rectWidth: element.getBoundingClientRect().width,
                rectHeight: element.getBoundingClientRect().height,
                tabIndex: element.tabIndex,
                ariaHidden: element.getAttribute("aria-hidden")
              };
            });
            assert.equal(measuredUtility.text, "Casa em Módulos", shell.path + " retains its accessible text");
            assert.equal(measuredUtility.position, "absolute", shell.path + " visually-hidden utility is applied");
            assert.equal(measuredUtility.width, "1px", shell.path + " utility width");
            assert.equal(measuredUtility.height, "1px", shell.path + " utility height");
            assert.equal(measuredUtility.overflow, "hidden", shell.path + " utility clips overflow");
            assert.equal(measuredUtility.clip, "rect(0px, 0px, 0px, 0px)", shell.path + " utility clips the full visual box");
            assert.equal(measuredUtility.margin, "-1px", shell.path + " utility removes its one-pixel box from layout");
            assert.equal(measuredUtility.whiteSpace, "nowrap", shell.path + " utility text does not wrap");
            assert.equal(measuredUtility.rectWidth, 1, shell.path + " utility box stays one pixel wide");
            assert.equal(measuredUtility.rectHeight, 1, shell.path + " utility box stays one pixel high");
            assert.equal(measuredUtility.tabIndex, -1, shell.path + " utility is not a keyboard stop");
            assert.equal(measuredUtility.ariaHidden, null, shell.path + " text remains in the accessibility tree");
            const accessibleConsumer = shell.path === "/admin.html"
              ? page.getByRole("link", { name: "Casa em Módulos, início" })
              : page.getByRole("heading", { name: "Casa em Módulos" });
            assert.equal(await accessibleConsumer.count(), 1,
              shell.path + " keeps its accessible brand name or heading");
            await utility.evaluate((element) => element.focus());
            assert.equal(await utility.evaluate((element) => document.activeElement === element), false,
              shell.path + " visually-hidden text cannot receive focus");
          }

          const control = page.locator("[data-ui-theme-toggle]");
          await control.waitFor({ state: "visible", timeout: 10000 });
          assert.equal(await control.count(), 1, shell.path + " has exactly one theme control");

          const measured = await control.evaluate((button, expected) => {
            const rect = button.getBoundingClientRect();
            const style = getComputedStyle(button);
            const parent = button.parentElement;
            const previous = expected.after ? parent && parent.querySelector(expected.after) : null;
            const next = expected.before ? parent && parent.querySelector(expected.before) : null;
            const followsPrevious = !expected.after || Boolean(previous &&
              (previous.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING));
            const precedesNext = !expected.before || Boolean(next &&
              (button.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING));
            return {
              parentMatches: Boolean(parent && parent.matches(expected.parent)),
              orderMatches: expected.first ? parent.firstElementChild === button : followsPrevious && precedesNext,
              visible: rect.width > 0 && rect.height > 0 && style.visibility !== "hidden",
              width: rect.width,
              height: rect.height,
              minWidth: style.minWidth,
              minHeight: style.minHeight,
              ariaLabel: button.getAttribute("aria-label"),
              title: button.getAttribute("title")
            };
          }, { ...shell.order, parent: shell.placement });
          assert(measured.parentMatches, shell.path + " control belongs to " + shell.placement);
          assert(measured.orderMatches, shell.path + " control keeps its expected position within the action group");
          assert(measured.visible, shell.path + " control has a visible browser box");
          const minTarget = shell.target[viewport.name];
          assert(measured.width >= minTarget, shell.path + " measured width is at least " + minTarget + "px at " + viewport.name);
          assert(measured.height >= minTarget, shell.path + " measured height is at least " + minTarget + "px at " + viewport.name);
          assert(measured.ariaLabel && measured.ariaLabel.length > 8, shell.path + " has an accessible name");
          assert(measured.title, shell.path + " has a concise title");

          // Check the names exposed by Chromium, including controls whose names
          // come from labels or descendant text rather than aria-label.
          const cdp = await page.context().newCDPSession(page);
          let accessibleControls;
          try {
            const { nodes } = await cdp.send("Accessibility.getFullAXTree");
            const interactiveRoles = new Set(["button", "link", "checkbox", "combobox", "textbox", "switch"]);
            accessibleControls = nodes.filter(node => !node.ignored && interactiveRoles.has(node.role?.value));
            const unnamed = accessibleControls.filter(node => !String(node.name?.value || "").trim());
            assert.equal(unnamed.length, 0, shell.path + " exposed controls have accessible names: " +
              JSON.stringify(unnamed.map(node => ({ role: node.role?.value, nodeId: node.nodeId }))));
          } finally {
            await cdp.detach();
          }

          const keyboardStart = page.locator(shell.keyboard.start).first();
          await keyboardStart.focus();
          assert(await keyboardStart.evaluate((element) => document.activeElement === element),
            shell.path + " keyboard sequence starts from the expected focusable control");
          let reachedByKeyboard = false;
          for (let step = 0; step < 20; step += 1) {
            await page.keyboard.press(shell.keyboard.key);
            if (visuallyHiddenUtility) {
              assert.equal(await visuallyHiddenUtility.evaluate((element) => document.activeElement === element), false,
                shell.path + " Tab navigation skips the non-interactive hidden text");
            }
            reachedByKeyboard = await control.evaluate((button) => document.activeElement === button);
            if (reachedByKeyboard) break;
          }
          assert(reachedByKeyboard, shell.path + " theme control is reachable by keyboard");
          const focusVisible = await control.evaluate((button) => {
            const style = getComputedStyle(button);
            return button.matches(":focus-visible") && style.outlineStyle !== "none"
              && parseFloat(style.outlineWidth) >= 2;
          });
          assert(focusVisible, shell.path + " keyboard focus is visibly indicated");

          await page.keyboard.press("Enter");
          const activated = await control.evaluate((button) => ({
            mode: button.getAttribute("data-mode"),
            label: button.getAttribute("aria-label"),
            stored: localStorage.getItem("casa-ui-theme-mode-v1")
          }));
          assert.equal(activated.mode, "light", shell.path + " keyboard activation selects light mode");
          assert.equal(activated.stored, "light", shell.path + " keyboard activation persists the mode");
          assert(activated.label.includes("Ativar Escuro"), shell.path + " announces the next mode");

          const focusMeasurements = [];
          const brandMeasurements = [];
          for (const palette of ["light", "dark"]) {
            // Preserve keyboard modality from the real Tab/Enter interaction.
            // The theme service changes only the palette, not focus.
            if (shell.path === "/config/" && palette === "light")
              await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
            await page.evaluate(mode => window.CASA_UI_THEME.setMode(mode), palette);
            if (await control.evaluate(button => Boolean(button.closest(".site-header, .private-header")))) {
              await page.waitForFunction(() => {
                const button = document.querySelector("[data-ui-theme-toggle]");
                if (!button) return false;
                const probe = document.createElement("span");
                probe.style.color = "var(--ui-theme-control-border)";
                button.append(probe);
                const matches = getComputedStyle(button).borderTopColor === getComputedStyle(probe).color;
                probe.remove();
                return matches;
              });
              await assertConsumerToken(control, "borderTopColor", "--ui-theme-control-border", shell.path + " theme header border");
              const headerBorder = await control.evaluate(button => {
                const style = getComputedStyle(button);
                return [style.borderTopStyle, style.borderTopWidth];
              });
              assert.deepEqual(headerBorder, ["solid", "1px"], shell.path + " uses the shared outlined theme control");
            }
            // Reduced-motion styles still apply a short transition. Read the settled surface.
            if (shell.path === "/config/") {
              await page.waitForFunction(expected => {
                const header = document.querySelector(".private-header--config");
                return header && getComputedStyle(header).backgroundColor === expected;
              }, palette === "light" ? "rgb(255, 255, 255)" : "rgb(23, 24, 22)", { timeout: 3000 });
            }
            // DS-04 consumer checks use the existing local browser fixture.
            if (shell.path === "/config/") {
              await assertConsumerToken(page.locator(".viewer-card__footer"), "color", "--muted", "Configurator footer uses the muted text token");
              await assertConsumerToken(page.locator(".config-section > h3").first(), "color", "--text", "Configurator section headings use the text token");
              await assertConsumerToken(page.locator("#configurationValue strong"), "color", "--text", "Configurator dock value uses the text token");
              await page.locator('.flow-nav [data-step="summary"]').evaluate(el => el.click());
              const breakdown = page.locator("#summaryContent .price-state__breakdown dt").first();
              await breakdown.waitFor({ state: "visible", timeout: 10000 });
              if (palette === "light") {
                assert.equal(await breakdown.evaluate(el => getComputedStyle(el).color), "rgb(41, 39, 35)",
                  "Summary breakdown labels retain dark text on the light surface");
                assert.equal(await page.locator("#summaryContent .price-state").evaluate(el => getComputedStyle(el).backgroundColor),
                  "rgb(240, 237, 232)", "Summary breakdown uses its light surface");
              }
              await page.locator('.flow-nav [data-step="modules"]').evaluate(el => el.click());
              const swatch = page.locator(".swatch.is-selected").first();
              await swatch.waitFor({ state: "attached", timeout: 10000 });
              assert.equal(await swatch.evaluate(el => getComputedStyle(el).borderTopColor), "rgb(41, 39, 35)", "Selected swatches retain their dark outline");
            }
            if (shell.path === "/access/") {
              const confirm = page.locator("#confirmAccess");
              await assertConsumerToken(confirm, "backgroundColor", "--public-accent-dark", "Access confirmation uses the accent background");
              const colors = await confirm.evaluate(el => {
                const style = getComputedStyle(el);
                return { text: style.color, background: style.backgroundColor };
              });
              assert.equal(colors.text, palette === "dark" ? "rgb(41, 39, 35)" : "rgb(255, 255, 255)",
                "Access confirmation text follows the palette");
              const luminance = rgb => {
                const values = rgb.match(/^rgb\(([^)]+)\)$/);
                assert(values, "Confirmation contrast requires opaque RGB colors");
                const [r, g, b] = values[1].split(",").map(Number).map(v => {
                  const c = v / 255;
                  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
                });
                return 0.2126 * r + 0.7152 * g + 0.0722 * b;
              };
              const a = luminance(colors.text), b = luminance(colors.background);
              assert((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5,
                "Access confirmation text meets 4.5:1 in " + palette);
            }
            if (shell.path === "/access/manage.html" && palette === "dark") {
              await page.waitForFunction(() => {
                const button = document.querySelector('#loginForm button[type="submit"]');
                return document.documentElement.dataset.theme === "dark" && button
                  && getComputedStyle(button).color === "rgb(41, 39, 35)";
              }, undefined, { timeout: 5000 });
              const submit = page.locator('#loginForm button[type="submit"]');
              assert.equal(await submit.evaluate(el => getComputedStyle(el).color), "rgb(41, 39, 35)", "Access submit text contrasts with the dark-theme accent");
              await assertConsumerToken(submit, "backgroundColor", "--public-accent-dark", "Access submit uses the accent background");
            }
            const brandReadback = await page.locator("img[data-brand-variant], .private-header--config .brand__logo").evaluateAll(async (images) => {
              const visibleImages = images.filter(image => {
                const rect = image.getBoundingClientRect();
                return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight;
              });
              await Promise.all(visibleImages.map(image => new Promise((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error("Visible brand image decode timed out")), 5000);
                image.decode().then(() => { clearTimeout(timer); resolve(); }, error => {
                  clearTimeout(timer);
                  reject(error);
                });
              })));
              const theme = document.documentElement.dataset.theme;
              return images.filter(image => !image.closest(".private-header--config") ||
                getComputedStyle(image).display !== "none").map(image => {
                const configHeader = image.closest(".private-header--config");
                const configBrand = Boolean(configHeader);
                const expectedVariant = theme;
                const rect = image.getBoundingClientRect();
                return {
                  src: image.getAttribute("src"),
                  expectedSrc: "/branding/logo-" + expectedVariant + "-splash-1548.png",
                  declaredLight: image.getAttribute("data-src-light"),
                  declaredDark: image.getAttribute("data-src-dark"),
                  configBrand,
                  theme,
                  configHeaderBackground: configHeader ? getComputedStyle(configHeader).backgroundColor : null,
                  visible: rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight,
                  complete: image.complete,
                  naturalWidth: image.naturalWidth,
                  naturalHeight: image.naturalHeight,
                  width: rect.width,
                  height: rect.height,
                  objectFit: getComputedStyle(image).objectFit
                };
              });
            });
            assert(brandReadback.length > 0, shell.path + " exposes a themed brand image");
            assert(brandReadback.every(image => image.theme === palette), shell.path + " resolves " + palette);
            if (shell.path === "/config/") {
              const header = brandReadback.find(image => image.configBrand);
              assert(header, "Configurator exposes its header brand");
              assert.equal(header.configHeaderBackground, palette === "light" ? "rgb(255, 255, 255)" : "rgb(23, 24, 22)",
                "Configurator header background follows the selected palette");
              assert.equal(header.src, palette === "light" ? "/branding/logo-light-splash-1548.png" : "/branding/logo-dark-splash-1548.png",
                "Configurator uses the logo with contrast against its actual background");
              if (palette === "light") await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
            }
            // Compare against canonical paths independently of the page's
            // attributes, so swapping both declarations cannot hide a regression.
            assert(brandReadback.filter(image => !image.configBrand).every(image =>
              image.declaredLight === "/branding/logo-light-splash-1548.png" &&
              image.declaredDark === "/branding/logo-dark-splash-1548.png"),
              shell.path + " declares both canonical brand variants");
            assert(brandReadback.every(image => image.src && image.src === image.expectedSrc),
              shell.path + " brand asset follows its surface contract in " + palette + " mode");
            const visibleBrandImages = brandReadback.filter(image => image.visible);
            assert(visibleBrandImages.length > 0, shell.path + " has a visible brand image in " + palette + " mode");
            assert(visibleBrandImages.every(image => image.complete && image.naturalWidth > 0),
              shell.path + " visible brand asset is loaded in " + palette + " mode");
            for (const image of visibleBrandImages) {
              assert.equal(image.naturalWidth, 1548, shell.path + " approved logo width");
              assert.equal(image.naturalHeight, 553, shell.path + " approved logo height");
              const ratioError = Math.abs((image.width / image.height) /
                (image.naturalWidth / image.naturalHeight) - 1);
              assert(image.objectFit === "contain" || image.objectFit === "scale-down" || ratioError < 0.03,
                shell.path + " logo preserves its intrinsic proportions in " + palette + ": " + JSON.stringify(image));
            }
            brandMeasurements.push({ theme: palette, images: brandReadback });
            await control.focus();
            const themeFocus = await compareFocusAlias(control, palette, "theme");
            assert.notEqual(themeFocus.computed.style, "none", shell.path + " theme outline remains visible");
            assert(parseFloat(themeFocus.computed.width) >= 2, shell.path + " theme outline retains visible width");
            focusMeasurements.push(themeFocus);
            await keyboardStart.focus();
            focusMeasurements.push(await compareFocusAlias(keyboardStart, palette, shell.keyboard.start));
            // Measure the actual menu when present and visible; desktop
            // primary navigation exposes links instead of the toggle.
            const menu = page.locator("#menuToggle:visible, .private-menu-toggle:visible").first();
            if (await menu.count()) {
              await menu.focus();
              focusMeasurements.push(await compareFocusAlias(menu, palette, "menu"));
            } else {
              const firstLink = page.locator("#primaryNav a[href]:visible").first();
              if (await firstLink.count()) {
                await firstLink.focus();
                focusMeasurements.push(await compareFocusAlias(firstLink, palette, "desktop-nav-link"));
              }
            }
          }
          console.log("M2D_FOCUS_ALIAS_CASE " + JSON.stringify({
            shell: shell.path, viewport: viewport.name, focusMeasurements
          }));
          results.push({
            shell: shell.path,
            viewport: viewport.name,
            placement: shell.placement,
            measuredTargetMinimumCssPx: minTarget,
            measuredWidthCssPx: measured.width,
            measuredHeightCssPx: measured.height,
            keyboardFocusVisible: focusVisible,
            keyboardActivation: activated.mode,
            exposedNamedControls: accessibleControls.length,
            brandReadbacks: brandMeasurements,
            focusMeasurements
          });
        } finally {
          await page.close();
        }
      }
    }

    fs.writeFileSync(path.join(outputDir, "ui-theme-browser-review.json"), JSON.stringify({
      target: "anonymous local V5 static shell fixture",
      shellCount: shells.length,
      viewportCount: viewports.length,
      focusAlias: {
        historicalParent: "2babbebd73f4187daf1c0f9562c5ec0aa8abeff6",
        historicalCommit: "1a69ff76a5f36e3245a288773bb409aa662e4e62",
        method: "Same focused element and live cascade, reverse only the two global alias values, restore after comparison",
        designSystemRef: "f5bf6d929aa925c6079da9210edf689053b5805d",
        qualification: "Computed outline equality is not full raster, occlusion, contrast or VIS-002 approval."
      },
      cases: results
    }, null, 2) + "\n");
    console.log("TST-015 eight shells x two viewports, one control, placement, keyboard focus/activation and measured target: PASS");
    const measurements = results.flatMap(entry => entry.focusMeasurements);
    assert(measurements.length >= 64, "Both palettes and two real consumers per shell/viewport");
    console.log("M2D_FOCUS_ALIAS_COMPLETE " + JSON.stringify({
      cases: results.length, measurements: measurements.length,
      equivalent: measurements.filter(item => item.equivalent).length,
      referenceExact: measurements.filter(item => Object.values(item.referenceComparison).every(Boolean)).length,
      referenceScope: "color/width/offset only; not full conformity"
    }));
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

