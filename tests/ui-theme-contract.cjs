"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");

const root = path.resolve(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const code = read("app/core/ui-theme.js");
const copy = require("../app/core/ui-copy.js");
for (const [visible, accessible] of [["entityVisibility", "entityVisibilityAriaLabel"], ["viewerVisibility", "viewerVisibilityAriaLabel"], ["serviceActive", "serviceActiveAriaLabel"]]) {
  assert.ok(copy.admin.initialState[accessible].startsWith(copy.admin.initialState[visible] + ": "), "accessible name includes visible label");
}
const privateMenuVersions = new Set();
for (const file of ["app/access/index.html", "app/access/manage.html", "app/admin.html", "app/config/index.html"]) {
  const version = read(file).match(/private-navigation\.bundle\.js\?v=([a-zA-Z0-9_-]+)/);
  assert(version, file + " loads a versioned private menu bundle");
  privateMenuVersions.add(version[1]);
}
assert.equal(privateMenuVersions.size, 1, "private pages share the same menu bundle revision");
assert.match(read("app/access/index.html"), /id="logoutButton"[^>]*data-private-logout=""/,
  "the access page delegates its existing logout control to the shared menu");
const privateMenu = read("app/core/private-navigation.js");
assert(privateMenu.includes('logoutButton.setAttribute("data-private-logout", "")') &&
  privateMenu.includes('logoutButton.addEventListener("click"') &&
  privateMenu.includes("logoutPending"), "shared navigation owns logout and prevents duplicate requests");
for (const file of ["app/admin/admin.js", "app/access/manage.js"]) {
  const source = read(file);
  assert(!source.includes('"/api/access/session/logout"'), file + " delegates session revocation to shared navigation");
}
const adminFallback = read("app/admin.html");
for (const key of ["restrictedEyebrow", "loginHeading", "loginIntro", "emailLabel", "passwordLabel", "submitLogin", "requestRecovery", "newPasswordLabel", "savePassword", "deniedHeading", "deniedIntroBefore", "deniedIntroAfter"]) {
  assert(adminFallback.includes(`data-admin-auth-copy="${key}">${copy.admin.authentication[key]}</`), `Admin retains the ${key} static login fallback`);
}
assert(adminFallback.includes(`data-admin-shell-copy="documentTitle">${copy.admin.shell.documentTitle}</title>`), "Admin retains its static document title");
assert.equal((adminFallback.match(/aria-label="Mostrar senha" title="Mostrar senha">Mostrar<\/button>/g) || []).length, 2,
  "both password reveal controls retain their static accessible name and label");
const shells = [
  "app/index.html", "app/about/index.html", "app/how-it-works/index.html",
  "app/viewer/index.html", "app/config/index.html", "app/admin.html",
  "app/access/manage.html", "app/access/index.html"
];
const faviconShells = new Set(shells.filter((file) => file !== "app/access/index.html"));
const themeScriptPattern = /<script\b[^>]*\ssrc="\/core\/ui-theme\.js(?:\?[^"]*)?"[^>]*>/;
const themeStylesheetPattern = /<link\b(?=[^>]*\srel="stylesheet")(?=[^>]*\shref="\/ui-theme\.css(?:\?[^"]*)?")[^>]*>/;
assert.equal(themeScriptPattern.test('<script data-src="/core/ui-theme.js?v=test"></script>'), false,
  "theme bootstrap requires a real src attribute");
assert.equal(themeStylesheetPattern.test('<link rel="preload" href="/ui-theme.css?v=test">'), false,
  "theme CSS requires a stylesheet link");
assert.equal(themeStylesheetPattern.test('<link rel="stylesheet" data-href="/ui-theme.css?v=test">'), false,
  "theme stylesheet requires a real href attribute");
for (const file of shells) {
  const html = read(file);
  const themeScript = html.match(themeScriptPattern);
  const themeStylesheet = html.match(themeStylesheetPattern);
  assert(themeScript, file + " theme bootstrap");
  const copyRevision = file === "app/admin.html" ? "admin-initial-label-name-v1" :
    file === "app/access/index.html" ? "loc006-access-confirmation-1" :
    file === "app/access/manage.html" ? "loc006-access-management-3" :
    file === "app/config/index.html" ? "dimension-handle-copy-1" :
    file === "app/viewer/index.html" ? "viewer-recovery-copy-1" :
    file === "app/index.html" ? "home-environment-copy-1" :
    file === "app/how-it-works/index.html" ? "video-feedback-000" :
    file === "app/about/index.html" ? "public-editorial-1" : "shared-technical-copy-1";
  assert(html.includes(`src="/core/ui-copy.js?v=${copyRevision}"`), file + " shared copy catalog");
  assert(html.indexOf("ui-copy.js") < themeScript.index, file + " catalog loads before the theme");
  assert(themeScript[0].includes("theme-history-v0002"), file + " refreshes the theme bootstrap");
  assert(themeStylesheet, file + " theme CSS");
  assert(themeScript.index < themeStylesheet.index, file + " theme before stylesheet");
  if (faviconShells.has(file)) {
    assert(html.includes('href="/branding/favicon.ico"'), file + " favicon");
    assert(html.includes('href="/branding/apple-touch-icon.png"'), file + " apple touch icon");
  }
  if (file !== "app/config/index.html") {
    assert(html.includes("data-brand-variant"), file + " proper brand logo");
  } else {
    assert(html.includes('class="brand__logo brand__logo--light" src="/branding/logo-light-380.png"') &&
      html.includes('class="brand__logo brand__logo--dark" src="/branding/logo-dark-380.png"'),
      "Configurator owns separate approved light and dark logo elements");
    assert(html.includes('.private-header--config .brand__logo--dark { display: none; }') &&
      html.includes('html[data-theme="dark"] .private-header--config .brand__logo--light { display: none; }') &&
      html.includes('html[data-theme="dark"] .private-header--config .brand__logo--dark { display: block; }'),
      "Configurator displays exactly the logo for its header theme");
  }
  assert(!html.includes('aria-hidden="true">▱</span>'), file + " no fake mark");
}
const themeCSS = read("app/ui-theme.css");
// MD-010: the two pre-extraction rules in parent 94560aa9 were identical.
// Source blobs: admin 81b115d4a15409d5c46ba5590a19ef587d785a0,
// Config eb346a41ad91f6dc53875cb954e9018fdc1dd713. Extracted by be7b279b.
const legacyHiddenRule = ".visually-hidden { position:absolute!important; width:1px!important; height:1px!important; padding:0!important; margin:-1px!important; overflow:hidden!important; clip:rect(0,0,0,0)!important; white-space:nowrap!important; border:0!important; }";
const currentHiddenRule = themeCSS.match(/\.visually-hidden\s*\{[^}]*\}/)?.[0];
assert.equal(currentHiddenRule, legacyHiddenRule,
  "shared utility preserves the exact declarations of both pre-extraction consumers");
assert.equal((themeCSS.match(/\.visually-hidden\s*\{/g) || []).length, 1, "shared utility has one owner");
assert(!read("app/admin/admin.css").includes(".visually-hidden {") && !read("app/styles.css").includes(".visually-hidden {"),
  "route styles do not duplicate the shared utility");
const navCSS = read("app/landing/landing.css");
assert(navCSS.includes('.site-header nav a[aria-current="page"]'), "shared active navigation styling");
for (const file of ["app/index.html", "app/about/index.html", "app/how-it-works/index.html"]) {
  assert(read(file).includes('aria-current="page"'), file + " active route announced");
}
assert(code.includes('.site-header .header-actions') &&
  code.includes('presentationActions.insertBefore(button, presentationActions.querySelector(".menu-toggle") || null)'),
  "presentation pages mount compact theme control inside their sticky header");
assert(code.includes('.viewer-heading > .eyebrow') &&
  !code.includes('.environment-feature:not([hidden])'), "only viewer uses contextual first-screen introduction");
assert(code.includes('contextRow.appendChild(contextEyebrow)') &&
  code.includes('contextRow.appendChild(button)'), "viewer eyebrow and toggle share a contextual row");
assert(code.includes("ui-theme-utility") && code.includes("header.parentNode.insertBefore(utility, header.nextSibling)"),
  "remaining functional fallback remains at top of page");
assert(themeCSS.includes('.ui-theme-context-row > .ui-theme-toggle') &&
  themeCSS.includes('min-height: 44px; min-width: 44px;'),
  "contextual control keeps the required 44px touch target");
assert(themeCSS.includes('.ui-theme-context-row .ui-theme-toggle__label-short'),
  "small-screen layout preserves a textual mode label");
assert(themeCSS.includes(".site-header .ui-theme-toggle--header") &&
  themeCSS.includes("@media (max-width: 1150px)"),
  "header theme control is compact across desktop/mobile");
// DS-01 #206: homologated variant A is dark-sheet + light geometry.
assert(themeCSS.includes('html[data-theme="dark"] .technical-view {') &&
  themeCSS.includes('background: #252622;') &&
  themeCSS.includes('stroke: #ddd5c9;'),
  "approved technical variant A is the default dark palette");
// DS-01 #205-#206: palette only, technical geometry and labels unchanged.
assert(themeCSS.includes('html[data-theme="dark"] .detail-row {') &&
  themeCSS.includes('background: var(--public-surface-soft);'), "dark detail cards use shell tokens");
assert(themeCSS.includes('html[data-theme="dark"] .technical-view {') &&
  themeCSS.includes('background: #252622;') && themeCSS.includes('stroke: #ddd5c9;'),
  "dark technical sheets use light strokes");
assert(themeCSS.includes('html[data-theme="dark"][data-technical-palette="neutral"] .technical-view {'),
  "previous marfim palette available for A/B");
assert(read("app/viewer/viewer.js").includes('search.get("technical") === "neutral"'),
  "query override does not modify technical drawing generator");
// Public presentation header and comparison align with already approved brand assets.
const how = read("app/how-it-works/index.html");
const about = read("app/about/index.html");
const howStyles = read("app/how-it-works/how-it-works.css");
assert(howStyles.includes('.integration-image-frame { display: block; position: relative; width: min(100%, 320px); height: auto; max-height: 160px;') &&
  howStyles.includes('aspect-ratio: 2 / 1; border-radius: 10px;') &&
  howStyles.includes('.integration-image-frame > img { display: block; width: 100%; height: 100%; object-fit: contain; border-radius: inherit;') &&
  howStyles.includes('.integration-image-frame { width: min(100%, 250px); max-height: 125px; }'),
  "integration illustration uses a normalized 2:1 clipped frame at desktop and mobile sizes");
assert(how.includes('class="header-cta" href="https://wa.me/"') &&
  how.includes('Fale conosco pelo WhatsApp') &&
  how.includes('src="/landing/assets/icons/ui/white/whatsapp.svg"'),
  "how-it-works contact CTA matches the shared public header");
assert(about.includes('href="https://wa.me/"'), "contact target matches existing public pages");
assert(!howStyles.includes('.how-page .header-cta span:first-child { display: none; }'),
  "how-it-works no longer replaces the WhatsApp contact icon with a bare arrow on mobile");
assert(how.includes('class="comparison-brand-logo" data-brand-variant') &&
  how.includes('data-src-light="/branding/logo-light-380.png"') &&
  how.includes('data-src-dark="/branding/logo-dark-380.png"') &&
  !how.includes('src="assets/comparacao-casa-em-modulos.svg"'),
  "comparison uses complete approved logos for both modes");
assert(themeCSS.includes('html[data-theme="dark"] .integration-callout {') &&
  themeCSS.includes('html[data-theme="dark"] .integration-callout p { color: var(--public-muted); }') &&
  themeCSS.includes('html[data-theme="dark"] .integration-callout img { mix-blend-mode: normal; }'),
  "dark integration card uses theme tokens without editing its image");
const landing = read("app/index.html");
assert(landing.includes('id="introSplash"') && landing.includes('logo-light-splash-1548.png'));
assert(landing.includes('id="environmentTrack"'));
assert(landing.includes('id="featureAvailability"') &&
  landing.includes("Visualização em breve") && landing.includes('id="featureImageFallback"'),
  "coming-soon and fallback present");
const landingJS = read("app/landing/landing.js");
const landingData = read("app/landing/data.js");
const landingSandbox = { window: { CASA_UI_COPY: copy } };
vm.runInNewContext(landingData, landingSandbox);
const landingCatalog = landingSandbox.window.CASA_PUBLIC_LANDING;
assert.equal(landingCatalog.title, copy.publicPages.home.title);
assert.equal(landingCatalog.tagline, copy.home.hero.lead);
for (const environment of landingCatalog.environments) {
  const canonical = copy.home.environments.items[environment.id];
  for (const key of ["name", "alt", "description", "action"]) {
    assert.equal(environment[key], canonical[key], environment.id + " " + key);
  }
}
for (const [index, key] of ["quality", "modularity", "price", "installation"].entries()) {
  assert.equal(landingCatalog.benefits[index].label, copy.home.environments.benefitLabels[key]);
}
assert.deepEqual(Array.from(landingSandbox.window.CASA_PUBLIC_LANDING.environments)
  .filter((environment) => Boolean(environment.destination)).map((environment) => environment.id),
  ["cozinha"], "only kitchen has an actual viewer destination");
assert(landingJS.includes("const version = ++selectionVersion") &&
  landingJS.includes("if (version !== selectionVersion) return") &&
  landingJS.includes("preparedFeatureImage(environment.featureImage)"),
  "decoded image required before updates; stale clicks ignored");
assert(landingJS.includes("featureImage.replaceWith(image)") &&
  landingJS.includes("featureAvailability.hidden = available") &&
  landingJS.includes("featureAction.hidden = !available"), "atomic availability and image switch");
assert(navCSS.includes(".feature-copy > p.feature-availability[hidden]") &&
  navCSS.includes(".feature-art #featureImage[hidden]"), "hidden state respects higher specificity");
assert(landing.includes('class="environment-art environment-art--feature"') &&
  landing.includes('id="featureImage"'), "feature composition retains the accessible interior image");
const sceneJS = read("app/landing/landing.js");
assert(sceneJS.includes('art.className = "environment-art"') &&
  sceneJS.includes('card.append(art, title, copy)'), "card composition shares the same wrapper");
assert(navCSS.includes(".environment-art::after") &&
  navCSS.includes('html[data-theme="dark"] .environment-art::after'), "frame is theme-dependent in CSS");
assert(!navCSS.includes('canvas('), "no runtime canvas or scene assets");
const names = ["cozinha", "sala", "quarto", "escritorio", "lavanderia"];
for (const name of names) for (const dimension of ["large", "small"]) {
  const file = "app/landing/assets/icons/" + dimension + "/" + name + ".webp";
  const bytes = fs.readFileSync(path.join(root, file));
  assert.equal(bytes.toString("ascii", 0, 4), "RIFF", "webp RIFF signature: " + file);
  assert.equal(bytes.toString("ascii", 8, 12), "WEBP", "webp format signature: " + file);
}
for (const theme of ["light", "dark"]) {
  const svg = read("app/landing/assets/icons/frame-" + theme + ".svg");
  assert(svg.includes('viewBox="0 0 900 738"') && svg.includes('#AE5B09'),
    "approved SVG frame geometry and brand color: " + theme);
}
assert(read("app/about/index.html").includes('aria-controls="primaryNav"'));
assert(read("app/about/index.html").includes('header-menu.js'));
assert(read("app/admin.html").includes('id="loginForm"'));
assert(read("app/config/index.html").includes('id="restoreButton"'));

const expectedBlobs = {
  "app/branding/logo-light-380.png": "636b0e72187d6dc00d760dbce5f05d11c99cc5f4",
  "app/branding/logo-dark-380.png": "7b6391a2c003089f937a0c83ad767e495e36f187",
  "app/branding/logo-light-splash-1548.png": "8cec3ce04e8aec8fa57588b80de1b645268f3afe",
  "app/branding/logo-dark-splash-1548.png": "11a776419b62429f95813eeaaea32b395b87343b",
  "app/branding/favicon.ico": "b5e83a00d7900df9b56887bc3357dfbae58833bd",
  "app/branding/favicon-32.png": "47a89a6a3d04ad785884ae2e11b4f6f15a6b2107",
  "app/branding/apple-touch-icon.png": "67ff91be09892b10a4a3dd492ab63974d4d78361",
  "app/branding/android-chrome-192.png": "f7b17b47bd0830709569faea35d1cabf51a5faf2"
};
for (const [file, expected] of Object.entries(expectedBlobs)) {
  const bytes = fs.readFileSync(path.join(root, file));
  const hash = crypto.createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
  assert.equal(hash, expected, "homologated asset unchanged: " + file);
}
function harness(osDark, initialMode, withCatalog = true) {
  const saved = initialMode ? { "casa-ui-theme-mode-v1": initialMode } : {};
  const hooks = {};
  const media = { matches: osDark, addEventListener: (name, cb) => { hooks["media:" + name] = cb; } };
  const attrs = {};
  const rootElement = { style: {}, setAttribute: (k,v) => { attrs[k] = v; } };
  const images = [], controls = [];
  const document = {
    documentElement: rootElement,
    readyState: "loading",
    querySelectorAll(selector) {
      return selector === "img[data-brand-variant]" ? images : selector === "[data-ui-theme-toggle]" ? controls : [];
    },
    querySelector() { return null; },
    addEventListener(name, fn) { hooks["doc:" + name] = fn; }
  };
  const window = {
    CASA_UI_COPY: withCatalog ? copy : undefined,
    matchMedia() { return media; },
    localStorage: { getItem(k) { return saved[k] || null; }, setItem(k,v) { saved[k] = v; } },
    addEventListener(name, fn) { hooks["win:" + name] = fn; }
  };
  vm.runInNewContext(code, { window, document }, { filename: "app/core/ui-theme.js" });
  return { hooks, media, attrs, saved, window, images, controls };
}
const darkDefault = harness(true);
assert.equal(darkDefault.window.CASA_UI_THEME.getCopy("viewer.shell.heading", "fallback"), copy.viewer.shell.heading);
assert.equal(harness(false, null, false).window.CASA_UI_THEME.getCopy("viewer.shell.heading", "fallback"), "fallback",
  "theme and Viewer copy retain a readable fallback if the catalog is unavailable");
const controlAttributes = {}, controlText = {};
darkDefault.controls.push({
  setAttribute(name, value) { controlAttributes[name] = value; },
  querySelector(selector) {
    return { set textContent(value) { controlText[selector] = value; } };
  }
});
assert.equal(darkDefault.window.CASA_UI_THEME.getMode(), "auto");
assert.equal(darkDefault.window.CASA_UI_THEME.getResolved(), "dark");
assert.equal(darkDefault.attrs["data-theme"], "dark");
assert.equal(Object.keys(darkDefault.saved).length, 0, "auto default must not persist");
assert.equal(darkDefault.window.CASA_UI_THEME.setMode("light"), true);
assert.equal(controlAttributes["aria-label"], "Tema atual: Claro. Ativar Escuro.");
assert.equal(controlAttributes.title, "Tema: Claro (próximo: Escuro)");
assert.equal(controlText[".ui-theme-toggle__label-long"], "Claro");
assert.equal(darkDefault.attrs["data-theme"], "light");
assert.equal(darkDefault.saved["casa-ui-theme-mode-v1"], "light");
assert.equal(darkDefault.window.CASA_UI_THEME.setMode("invalid"), false);
assert.equal(darkDefault.attrs["data-theme"], "light");
darkDefault.hooks["win:storage"]({ key: "casa-ui-theme-mode-v1", newValue: "auto" });
assert.equal(darkDefault.attrs["data-theme"], "dark");
darkDefault.media.matches = false;
darkDefault.hooks["media:change"]();
assert.equal(darkDefault.attrs["data-theme"], "light");
const cachedTheme = harness(false);
cachedTheme.window.CASA_UI_THEME.setMode("light");
cachedTheme.saved["casa-ui-theme-mode-v1"] = "dark";
cachedTheme.hooks["win:pageshow"]({ persisted: false });
assert.equal(cachedTheme.window.CASA_UI_THEME.getMode(), "light");
cachedTheme.hooks["win:pageshow"]({ persisted: true });
assert.equal(cachedTheme.window.CASA_UI_THEME.getMode(), "dark");
delete cachedTheme.saved["casa-ui-theme-mode-v1"];
cachedTheme.hooks["win:pageshow"]({ persisted: true });
assert.equal(cachedTheme.window.CASA_UI_THEME.getMode(), "auto");
cachedTheme.window.CASA_UI_THEME.setMode("dark");
cachedTheme.hooks["win:storage"]({ key: null, newValue: null });
assert.equal(cachedTheme.window.CASA_UI_THEME.getMode(), "auto");
const lightSaved = harness(true, "light");
assert.equal(lightSaved.attrs["data-theme"], "light", "explicit wins over OS");
lightSaved.media.matches = false;
lightSaved.hooks["media:change"]();
assert.equal(lightSaved.window.CASA_UI_THEME.getMode(), "light");
function makeBrandImage(attributes) {
  const listeners = {};
  return {
    style: { visibility: "" }, currentSrc: attributes.src, complete: true, naturalWidth: 380,
    get src() { return attributes.src || ""; },
    getAttribute(name) { return attributes[name] ?? null; },
    setAttribute(name, value) { attributes[name] = value; if (name === "src") this.complete = false; },
    removeAttribute(name) { delete attributes[name]; },
    addEventListener(name, listener) { (listeners[name] ||= new Set()).add(listener); },
    removeEventListener(name, listener) { listeners[name]?.delete(listener); },
    load() {
      this.currentSrc = this.src;
      this.complete = true;
      this.naturalWidth = 380;
      for (const listener of [...(listeners.load || [])]) listener();
    }
  };
}
const attributes = {
  "data-src-light": "/branding/logo-light-380.png",
  "data-src-dark": "/branding/logo-dark-380.png",
  src: "/branding/logo-light-380.png"
};
const defaultBrand = makeBrandImage(attributes);
darkDefault.images.push(defaultBrand);
darkDefault.window.CASA_UI_THEME.setMode("dark");
assert.equal(attributes.src, "/branding/logo-dark-380.png");
assert.equal(defaultBrand.style.visibility, "hidden");
defaultBrand.load();
assert.equal(defaultBrand.style.visibility, "");
darkDefault.window.CASA_UI_THEME.setMode("light");
assert.equal(attributes.src, "/branding/logo-light-380.png");
defaultBrand.load();
assert.equal(defaultBrand.style.visibility, "");
console.log("DS-01 asset hashes, eight shells, theme auto/explicit/sync and image switching: PASS");

assert(/data-src-light="\/branding\/logo-light-380.png"[^>]*src="\/branding\/logo-light-380.png"/.test(read("app/admin.html")),
  "Admin has a light logo fallback before theme synchronization");
