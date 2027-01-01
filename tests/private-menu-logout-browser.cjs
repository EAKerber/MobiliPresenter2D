const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const menuSource = fs.readFileSync(path.join(__dirname, "../app/core/private-navigation.js"), "utf8");
// Real authored header subtrees, not synthetic DOM elements; unrelated
// private application controllers and the hosted provider remain isolated.
const appRoot = path.join(__dirname, "../app");
const shells = [
  ["/config/", "config/index.html"], ["/admin.html", "admin.html"],
  ["/access/manage.html", "access/manage.html"]
].map(([route, file]) => {
  const html = fs.readFileSync(path.join(appRoot, file), "utf8");
  const headers = [...html.matchAll(/<header\b[^>]*data-private-header[\s\S]*?<\/header>/g)];
  assert.equal(headers.length, 1, file + " owns one private header");
  assert.equal((html.match(/src="\/core\/private-navigation\.bundle\.js(?:\?[^"]*)?"/g) || []).length, 1);
  assert.doesNotMatch(html, /src="[^"]*\/landing\/header-menu\.js/);
  return { route, header: headers[0][0] };
});
const deferredIdentity = 'let seq=0; const pending=new Map(); let callback;'
  + 'window.__identityFixture={pending:()=>[...pending.keys()],resolve(id,user){const fn=pending.get(id);if(!fn)throw Error("unknown lookup");pending.delete(id);fn(user)},emit(event,user){callback(event,user)}};'
  + 'export function getUser(){return new Promise((resolve,reject)=>pending.set(++seq,user=>user==="__fixture_failure__"?reject(Error("provider unavailable")):resolve(user)))} export async function logout(){} export function onAuthChange(listener){callback=listener;return()=>{}}';
// Build the real private page controllers against a deterministic Identity
// provider. The browser loads the authored pages and shared menu together.
const ownershipIdentity = `
export async function getUser() { return { email: "admin@example.test", roles: ["admin"] }; }
export function onAuthChange() { return () => {}; }
export async function logout() {
  if (++window.__ownership.identityCalls === 1) throw Error("identity unavailable");
}
export async function login() {}
export async function handleAuthCallback() { return null; }
export async function requestPasswordRecovery() {}
export async function recoverPassword() {}
export async function acceptInvite() {}
export async function updateUser() {}
`;
const ownershipBundles = new Map();
async function buildOwnershipBundles() {
  const { build } = require("esbuild");
  for (const [url, entry] of [
    ["/core/private-navigation.bundle.js", "core/private-navigation.js"],
    ["/admin/admin.bundle.js", "admin/admin.js"],
    ["/access/manage.bundle.js", "access/manage.js"],
  ]) {
    const result = await build({
      entryPoints: [path.join(appRoot, entry)], bundle: true, format: "esm",
      write: false, platform: "browser",
      plugins: [{ name: "identity-fixture", setup(builder) {
        builder.onResolve({ filter: /^@netlify\/identity$/ }, () => ({ path: "identity", namespace: "fixture" }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: ownershipIdentity, loader: "js" }));
      } }],
    });
    ownershipBundles.set(url, result.outputFiles[0].text);
  }
}
function serveOwnership(request, response, target) {
  if (target.searchParams.has("ownership") && ["/admin.html", "/access/manage.html"].includes(target.pathname)) {
    const file = target.pathname === "/admin.html" ? "admin.html" : "access/manage.html";
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    response.end(fs.readFileSync(path.join(appRoot, file)));
    return true;
  }
  if (ownershipBundles.has(target.pathname)) {
    response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
    response.end(ownershipBundles.get(target.pathname));
    return true;
  }
  if (["/api/configuration", "/api/access/grants"].includes(target.pathname)) {
    response.writeHead(503, { "Content-Type": "application/json" });
    response.end('{"error":"fixture unavailable"}');
    return true;
  }
  if (target.pathname.endsWith(".html")) return false;
  const filename = path.resolve(appRoot, "." + target.pathname);
  if (!filename.startsWith(appRoot + path.sep) || !fs.existsSync(filename) || !fs.statSync(filename).isFile()) return false;
  const types = { ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".ico": "image/x-icon", ".svg": "image/svg+xml" };
  response.writeHead(200, { "Content-Type": types[path.extname(filename)] || "application/octet-stream" });
  fs.createReadStream(filename).pipe(response);
  return true;
}
let logoutRequests = 0;
const server = http.createServer((request, response) => {
  const target = new URL(request.url, "http://127.0.0.1");
  if (serveOwnership(request, response, target)) return;
  const shell = shells.find(item => item.route === target.pathname);
  if (shell) {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    response.end('<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1">'
      + '<script src="/core/ui-copy.js"></script><script src="/core/ui-theme.js"></script><link rel="stylesheet" href="/ui-theme.css">'
      + '<script type="importmap">{"imports":{"@netlify/identity":"/identity-race.js"}}</script></head><body>'
      + shell.header + '<main><button id="outside" style="position:fixed;bottom:10px;left:10px" type="button">Outside fixture</button></main>'
      + '<script type="module" src="/private-navigation.js"></script></body></html>');
    return;
  }
  if (target.pathname === "/identity-race.js") {
    response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
    response.end(deferredIdentity);
    return;
  }
  if (["/core/ui-copy.js", "/core/ui-theme.js", "/ui-theme.css", "/branding/logo-light-splash-1548.png", "/branding/logo-dark-splash-1548.png"].includes(target.pathname)) {
    const type = target.pathname.endsWith(".js") ? "text/javascript" : target.pathname.endsWith(".css") ? "text/css" : "image/png";
    response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
    fs.createReadStream(path.join(appRoot, target.pathname.slice(1))).pipe(response);
    return;
  }
  if (target.pathname === "/access/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(`<!doctype html><html><head><script type="importmap">{"imports":{"@netlify/identity":"/identity.js"}}</script></head><body>
      <header data-private-header><button data-private-menu-toggle aria-expanded="false">Menu</button>
      <nav data-private-menu hidden><div data-private-links></div><div data-private-account hidden>
      <p data-private-email></p><button id="logoutButton" data-private-logout="" hidden>Sair</button></div></nav></header>
      <script type="module" src="/private-navigation.js"></script></body></html>`);
    return;
  }
  if (target.pathname === "/identity.js") {
    response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
    response.end('export async function getUser(){return window.__identityLogoutFixture ? {email:"admin@example.test",roles:["admin"]} : null}'
      + ' export async function logout(){const fixture=window.__identityLogoutFixture;if(fixture && ++fixture.calls===1)throw Error("provider unavailable")}'
      + ' export function onAuthChange(){}');
    return;
  }
  if (target.pathname === "/private-navigation.js") {
    response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
    response.end(menuSource);
    return;
  }
  if (target.pathname === "/api/access/session") {
    const authenticated = (request.headers.cookie || "").includes("synthetic_session=active");
    response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    response.end(JSON.stringify({ authenticated, ...(authenticated ? { email: "fixture@example.test", accessType: "temporary" } : {}) }));
    return;
  }
  if (target.pathname === "/api/access/session/logout") {
    logoutRequests += 1;
    if (logoutRequests === 1) {
      // A gateway error never reaches the handler and does not clear the cookie.
      response.writeHead(503, { "Content-Type": "text/plain" });
      response.end("unavailable");
    } else {
      response.writeHead(200, { "Content-Type": "application/json", "Set-Cookie": "synthetic_session=; Max-Age=0; HttpOnly; Path=/" });
      response.end('{"ok":true}');
    }
    return;
  }
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end("Public page");
});

async function verifyHeaderSessions(browser, origin) {
  const admin = { email: "admin@example.test", app_metadata: { roles: ["admin"] } };
  const staff = { email: "staff@example.test", roles: ["staff"] };
  const denied = { email: "denied@example.test", roles: ["buyer"] };
  const privateRoutes = ["/config/", "/admin.html", "/access/manage.html", "/commercial/"];
  const publicRoutes = ["/#ambientes", "/viewer/", "/how-it-works/", "/about/", "https://wa.me/"];
  for (const shell of shells) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      let seq = 0;
      const pending = new Map();
      await page.route("**/api/access/session", async route => {
        assert.equal(route.request().method(), "POST");
        assert.deepEqual(route.request().postDataJSON(), {});
        const id = ++seq;
        const result = await new Promise(resolve => pending.set(id, resolve));
        pending.delete(id);
        await route.fulfill({ status: result.status, contentType: "application/json", body: JSON.stringify(result.body) });
      });
      const awaitSession = async id => {
        for (let attempt=0; attempt<200 && !pending.has(id); attempt++) await new Promise(resolve=>setTimeout(resolve,20));
        assert(pending.has(id), "expected deferred session request " + id);
      };
      const release = async (id, status, body) => {
        await awaitSession(id);
        const done = page.waitForResponse(response => response.url() === origin + "/api/access/session" && response.status() === status);
        pending.get(id)({ status, body });
        await done;
      };
      const lookup = async () => {
        await page.waitForFunction(()=>window.__identityFixture?.pending().length>0);
        return page.evaluate(()=>window.__identityFixture.pending()[0]);
      };
      const resolveIdentity = (id, user) => page.evaluate(({id,user})=>window.__identityFixture.resolve(id,user), {id,user});
      const emit = (event, user) => page.evaluate(({event,user})=>window.__identityFixture.emit(event,user), {event,user});
      const menu = page.locator("[data-private-menu]");
      const toggle = page.locator("[data-private-menu-toggle]");
      const account = page.locator("[data-private-account]");
      const email = page.locator("[data-private-email]");
      const privateGroup = page.locator("[data-private-links] .private-menu__group").first();
      const publicGroup = page.locator("[data-private-links] .private-menu__group").last();
      const hrefs = locator=>locator.locator("a").evaluateAll(links=>links.map(link=>link.getAttribute("href")));
      const note = privateGroup.locator(".private-menu__note");
      const expectState = async (links, noteText, userEmail) => {
        assert.deepEqual(await hrefs(privateGroup), links, shell.route + " exact private link allowlist");
        assert.deepEqual(await hrefs(publicGroup), publicRoutes, shell.route + " stable public links");
        if (noteText) assert.equal(await note.textContent(), noteText);
        else assert.equal(await note.count(), 0);
        assert.equal(await account.getAttribute("hidden") !== null, !userEmail);
        assert.equal(await email.textContent(), userEmail || "");
      };
      await page.goto(origin + shell.route, { waitUntil: "domcontentloaded" });
      const initialLookup = await lookup();
      const copy = await page.evaluate(()=>window.CASA_UI_COPY.navigation);
      assert.equal(await menu.isHidden(), true);
      assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      await expectState([], copy.privateAccessState.loading, null);
      await toggle.click();
      await page.waitForFunction(()=>window.__identityFixture.pending().length===2);
      const openingLookup = await page.evaluate(()=>window.__identityFixture.pending().at(-1));
      assert.notEqual(initialLookup, openingLookup);
      await expectState([], copy.privateAccessState.loading, null);
      assert.equal(await toggle.getAttribute("aria-expanded"),"true");
      assert.equal(await toggle.getAttribute("aria-label"),copy.menu.close);
      // Async session rendering must retain keyboard focus on the same link.
      await publicGroup.locator("a").first().focus();
      await resolveIdentity(openingLookup, null);
      await release(1, 200, {authenticated:false});
      await page.waitForLoadState("networkidle");
      await expectState(["/admin.html"], null, null);
      assert.equal(await publicGroup.locator("a").first().evaluate(link => document.activeElement === link), true,
        shell.route + " session refresh preserves focused public link");
      assert.equal(await privateGroup.locator("a").textContent(),copy.privateAccessState.anonymousAdminEntry);
      // Stale privileged Identity resolution after a newer anonymous state.
      await resolveIdentity(initialLookup, admin);
      await page.evaluate(async()=>{await Promise.resolve();await Promise.resolve();});
      await expectState(["/admin.html"], null, null);

      await emit("login", admin);
      await expectState(privateRoutes,null,admin.email);
      assert.equal(await privateGroup.locator('a[aria-current="page"]').getAttribute("href"),shell.route);
      await page.route("**/api/access/session/logout", route => route.fulfill({ status: 503, body: "{}" }));
      await page.locator("[data-private-logout]").click();
      const logoutFeedback = page.locator("[data-private-account] p[aria-atomic=true]");
      await page.waitForFunction(() => document.querySelector('[data-private-account] p[role=alert]')?.textContent.length > 0);
      await page.unroute("**/api/access/session/logout");
      await privateGroup.locator('a[href="/config/"]').focus();
      await emit("login",staff);
      assert.equal(await privateGroup.locator('a[href="/config/"]').evaluate(link => document.activeElement === link), true,
        shell.route + " shared private link keeps focus after role update");
      await expectState(["/config/","/access/manage.html"],null,staff.email);
      assert.equal(await logoutFeedback.getAttribute("role"), "status");
      assert.equal(await logoutFeedback.getAttribute("aria-live"), "polite");
      assert.equal(await logoutFeedback.textContent(), "");
      await privateGroup.locator('a[href="/access/manage.html"]').focus();
      await emit("login",denied);
      assert.equal(await toggle.evaluate(button => document.activeElement === button), true,
        shell.route + " removed private link returns focus to menu toggle");
      await expectState([],copy.privateAccessState.denied,denied.email);
      // A seller receives the commercial entry only after the server confirms a grant.
      let commercialLookups = 0;
      await page.route("**/api/commercial-access", route => route.fulfill({
        status: ++commercialLookups === 1 ? 503 : 200, contentType: "application/json",
        body: JSON.stringify({ allowed: commercialLookups > 1 })
      }));
      await emit("login", { id: "seller-1", email: "seller@example.test", roles: ["seller"] });
      const retryCommercial = privateGroup.getByRole("button", { name: "Tentar novamente" });
      await retryCommercial.waitFor({ state: "visible" });
      assert.equal(await privateGroup.locator('a[href="/commercial/"]').count(), 0);
      await retryCommercial.focus();
      await page.keyboard.press("Enter");
      await privateGroup.locator('a[href="/commercial/"]').waitFor({ state: "visible" });
      assert.equal(commercialLookups, 2);
      assert.equal(await privateGroup.locator('a[href="/commercial/"]').evaluate(el => document.activeElement === el), true);
      await expectState(["/commercial/"], null, "seller@example.test");
      await page.unroute("**/api/commercial-access");
      // Staff and Seller permissions are additive, but seller access
      // still requires the server's assignment decision.
      let allowMixed = false;
      await page.route("**/api/commercial-access", route => route.fulfill({
        status: 200, contentType: "application/json", body: JSON.stringify({ allowed: allowMixed })
      }));
      const mixed = { id: "mixed-1", email: "mixed@example.test", roles: ["staff", "seller"] };
      await emit("login", mixed);
      await privateGroup.getByText(copy.commercialAccess.denied).waitFor({ state: "visible" });
      await expectState(["/config/", "/access/manage.html"], copy.commercialAccess.denied, mixed.email);
      allowMixed = true;
      await emit("login", { ...mixed });
      await privateGroup.locator('a[href="/commercial/"]').waitFor({ state: "visible" });
      await expectState(["/config/", "/access/manage.html", "/commercial/"], null, mixed.email);
      await page.unroute("**/api/commercial-access");

      // Old temporary success arrives after newer lookup failure.
      await emit("logout",null);
      await resolveIdentity(await lookup(),null);
      await awaitSession(2);
      await emit("logout",null);
      await resolveIdentity(await lookup(),null);
      await release(3,503,{error:"fixture transport failure"});
      await page.waitForFunction(text=>document.querySelector("[data-private-links] .private-menu__note")?.textContent===text,copy.privateAccessState.lookupFailure);
      await expectState([],copy.privateAccessState.lookupFailure,null);
      await release(2,200,{authenticated:true,email:"stale@example.test"});
      await page.waitForLoadState("networkidle");
      await expectState([],copy.privateAccessState.lookupFailure,null);
      await toggle.click();
      assert.equal(await menu.isHidden(),true);
      await toggle.click();
      await resolveIdentity(await lookup(),null);
      await release(4,200,{authenticated:true,email:"temporary@example.test"});
      await page.waitForFunction(() => {
        const email = document.querySelector("[data-private-email]")?.textContent;
        const links = [...document.querySelectorAll("[data-private-links] .private-menu__group:first-child a")].map(link => link.getAttribute("href"));
        return email === "temporary@example.test" && links.includes("/config/");
      });
      await expectState(["/config/"],null,"temporary@example.test");
      const before = seq;
      await page.evaluate(()=>window.CASA_UI_THEME.setMode("dark"));
      await expectState(["/config/"],null,"temporary@example.test");
      assert.equal(seq,before);
      await privateGroup.locator("a").focus();
      await page.keyboard.press("Escape");
      assert.equal(await menu.isHidden(),true);
      assert.equal(await toggle.getAttribute("aria-expanded"),"false");
      assert.equal(await toggle.getAttribute("aria-label"),copy.menu.open);
      assert.equal(await toggle.evaluate(element=>document.activeElement===element),true);
      await toggle.click();
      await resolveIdentity(await lookup(),staff);
      await page.waitForLoadState("networkidle");
      await expectState(["/config/","/access/manage.html"],null,staff.email);
      await emit("logout",null);
      await resolveIdentity(await lookup(),"__fixture_failure__");
      await release(5,200,{authenticated:false});
      await page.waitForFunction(text=>document.querySelector("[data-private-links] .private-menu__note")?.textContent===text,copy.privateAccessState.lookupFailure);
      await expectState([],copy.privateAccessState.lookupFailure,null);
      await page.locator("#outside").click();
      assert.equal(await menu.isHidden(),true);
      assert.deepEqual(errors,[]);
      console.log("M2D_PRIVATE_HEADER_SESSION_CASE "+JSON.stringify({
        route:shell.route, states:["loading","anonymous","admin","staff","denied","lookup-failure","temporary"],
        stalePrivilegedIdentityIgnored:true, staleTemporaryHttpIgnored:true, themeIndependent:true,
        escapeFocus:true, outsideClose:true, publicLinksStable:true
      }));
    } finally {
      await context.close();
    }
  }
}

async function verifyPageLogoutOwnership(browser, origin) {
  for (const route of ["/admin.html", "/access/manage.html"]) {
    const context = await browser.newContext();
    await context.addInitScript(() => { window.__ownership = { identityCalls: 0 }; });
    const page = await context.newPage();
    let requests = 0;
    await page.route("**/api/access/session/logout", async request => {
      requests += 1;
      await request.fulfill({ status: requests === 1 ? 503 : 200, contentType: "application/json", body: "{}" });
    });
    await page.goto(origin + route + "?ownership=1", { waitUntil: "networkidle" });
    await page.locator("[data-private-menu-toggle]").click();
    const button = page.locator("#logoutButton");
    const status = page.locator("[data-private-account] [role=alert]");
    await button.waitFor({ state: "visible" });
    const liveStatus = page.locator("[data-private-account] p[role=status][aria-atomic=true]");
    await liveStatus.waitFor({ state: "attached" });
    assert.equal(await liveStatus.getAttribute("hidden"), null, "the live region stays mounted");
    assert.equal(await liveStatus.textContent(), "", "no logout message before failure");
    await button.click();
    await status.waitFor({ state: "visible" });
    assert.equal(requests, 1, route + " one owner on session failure");
    assert.equal(await page.evaluate(() => window.__ownership.identityCalls), 0);
    assert.equal(new URL(page.url()).pathname, route);
    await button.click();
    await page.waitForFunction(() => window.__ownership.identityCalls === 1);
    await status.waitFor({ state: "visible" });
    assert.equal(requests, 2, route + " one request per retry");
    assert.equal(new URL(page.url()).pathname, route);
    await button.click();
    const destination = route === "/admin.html" ? origin + "/" : origin + "/admin.html?returnTo=%2Faccess%2Fmanage.html";
    await page.waitForURL(destination);
    assert.equal(requests, 3, route + " no duplicate session revocation");
    await context.close();
    console.log(route + " shared logout ownership: PASS");
  }
}

async function main() {
  await buildOwnershipBundles();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    await context.addCookies([{ name: "synthetic_session", value: "active", url: origin, httpOnly: true }]);
    const page = await context.newPage();
    await page.goto(`${origin}/access/`, { waitUntil: "networkidle" });
    await page.locator("[data-private-menu-toggle]").click();
    const button = page.locator("#logoutButton");
    await button.waitFor({ state: "visible" });
    await button.click();
    await page.getByRole("alert").waitFor({ state: "visible" });
    assert.equal(new URL(page.url()).pathname, "/access/", "gateway failure does not redirect");
    assert.equal((await context.cookies()).some((cookie) => cookie.name === "synthetic_session"), true,
      "a gateway failure leaves the temporary cookie present");
    assert.equal(await button.isEnabled(), true, "failure can be retried");
    await button.click();
    await page.waitForURL(origin + "/");
    assert.equal((await context.cookies()).some((cookie) => cookie.name === "synthetic_session"), false,
      "successful logout clears the temporary cookie before redirect");
    assert.equal(logoutRequests, 2);
    await context.close();
    console.log("private temporary logout browser: PASS");
    const identityContext = await browser.newContext();
    await identityContext.addInitScript(() => { window.__identityLogoutFixture = { calls: 0 }; });
    const identityPage = await identityContext.newPage();
    const identityErrors = [];
    identityPage.on("pageerror", error => identityErrors.push(error.message));
    await identityPage.goto(origin + "/access/", { waitUntil: "networkidle" });
    await identityPage.locator("[data-private-menu-toggle]").click();
    const identityButton = identityPage.locator("#logoutButton");
    await identityButton.click();
    await identityPage.getByRole("alert").waitFor({ state: "visible" });
    assert.equal(new URL(identityPage.url()).pathname, "/access/", "Identity failure does not redirect");
    assert.equal(await identityButton.isEnabled(), true, "Identity failure can be retried");
    assert.equal(await identityPage.getByRole("alert").textContent(), "Não foi possível encerrar o acesso. Verifique a conexão e tente novamente.");
    await identityButton.click();
    await identityPage.waitForURL(origin + "/");
    assert.deepEqual(identityErrors, [], "provider failure is handled");
    await identityContext.close();
    console.log("private Identity logout recovery browser: PASS");
    await verifyHeaderSessions(browser, origin);
    await verifyPageLogoutOwnership(browser, origin);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; server.close(); });
