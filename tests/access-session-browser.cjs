const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const accessScript = fs.readFileSync(path.join(__dirname, "../app/access/access.js"), "utf8");
const token = "synthetic-one-time-grant-token";
const redemptionBodies = [];
const managerScript = fs.readFileSync(path.join(__dirname, "../app/access/manage.js"), "utf8").replace(/^import[^\n]+\n/, "");
let grantAvailable = true;
let failRevocation = true;
const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  if (url.pathname === "/manager-fixture/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end('<!doctype html><html><body><section id="loginPanel"><form id="loginForm"></form><input id="email"><input id="password"></section><section id="deniedPanel"></section><section id="managerPanel"><form id="grantForm"><input id="recipient"><button id="sendButton">Enviar</button></form><p id="managerStatus" role="status"></p><button id="refreshButton">Atualizar</button><p id="grantsRefreshStatus" role="status"></p><p id="grantsLoadStatus" role="alert"></p><ul id="grantList" aria-busy="false"></ul><button id="moreGrantsButton" hidden>Carregar acessos anteriores</button></section><p id="loginStatus"></p><script>window.getUser=async()=>({roles:["admin"]});window.onAuthChange=()=>{};window.login=async()=>{};</script><script src="/manager-fixture.js"></script></body></html>');
    return;
  }
  if (url.pathname === "/manager-fixture.js") {
    response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
    response.end(managerScript);
    return;
  }
  if (url.pathname === "/api/access/grants") {
    response.writeHead(request.method === "DELETE" && failRevocation ? 503 : 200, { "Content-Type": "application/json" });
    if (request.method === "DELETE") {
      if (failRevocation) failRevocation = false;
      else grantAvailable = false;
      response.end(JSON.stringify({ ok: true, grantId: "fixture" }));
    } else {
      response.end(JSON.stringify({ grants: grantAvailable ? [{ id: "fixture", recipient_email: "buyer@example.test", expires_at: "2099-01-01T00:00:00Z" }] : [] }));
    }
    return;
  }
  if (url.pathname === "/access/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    response.end(`<!doctype html><html><body><p id="accessStatus"></p><button id="confirmAccess" hidden>Confirmar acesso</button><script src="/access.js"></script></body></html>`);
    return;
  }
  if (url.pathname === "/access.js") {
    response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
    response.end(accessScript);
    return;
  }
  if (url.pathname === "/api/access/redeem" && request.method === "POST") {
    let body = "";
    for await (const chunk of request) body += chunk;
    redemptionBodies.push(JSON.parse(body));
    response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    response.end(JSON.stringify({ ok: true }));
    return;
  }
  if (url.pathname === "/config/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    response.end("<!doctype html><html><body>Configurador</body></html>");
    return;
  }
  response.writeHead(404);
  response.end();
});

async function main() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const browser = await chromium.launch({ headless: true, ...(process.env.M2D_CHROMIUM_EXECUTABLE ? { executablePath: process.env.M2D_CHROMIUM_EXECUTABLE } : {}) });
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${address.port}/access/#token=${encodeURIComponent(token)}`);
    const button = page.locator("#confirmAccess");
    await button.waitFor({ state: "visible" });

    const preInteraction = await page.evaluate(() => ({
      hash: window.location.hash,
      text: document.body.innerText,
      values: [...document.querySelectorAll("input,textarea")].map((element) => element.value),
    }));
    assert.equal(preInteraction.hash, "", "the one-time token is removed from history before the confirmation UI is shown");
    assert.equal(preInteraction.text.includes(token), false, "the token is never rendered as page text");
    assert.equal(preInteraction.values.some((value) => value.includes(token)), false, "the token is never rendered in a form field");
    const screenshot = await page.screenshot({ fullPage: true });
    assert.ok(screenshot.length > 0, "the token-free page state can be captured");

    await button.click();
    await page.waitForURL("**/config/");
    assert.deepEqual(redemptionBodies, [{ token }], "the token is sent only to the same-origin redemption endpoint");
    assert.equal(new URL(page.url()).hash, "");
    for (const [scenario, message] of [
      ["invalid", "Não foi possível validar este link"],
      ["unavailable", "Não foi possível confirmar o acesso"],
      ["network", "Não foi possível confirmar o acesso"],
    ]) {
      let attempts = 0;
      await page.route("**/api/access/redeem", async route => {
        attempts++;
        if (scenario === "network") return route.abort("failed");
        return route.fulfill({
          status: scenario === "invalid" ? 400 : 503,
          json: { error: scenario === "invalid" ? "invalid_or_expired_link" : "access_service_unavailable" },
        });
      });
      await page.goto("about:blank");
      await page.goto(`http://127.0.0.1:${address.port}/access/#token=${encodeURIComponent(token)}`);
      await page.locator("#confirmAccess").click();
      await page.waitForFunction(text => document.querySelector("#accessStatus").textContent.includes(text), message);
      assert.equal(await page.locator("#accessStatus").getAttribute("role"), "alert");
      assert.equal(await page.locator("#confirmAccess").isHidden(), true);
      assert.equal(new URL(page.url()).hash, "");
      assert.equal(attempts, 1, "one-time redemption is never retried automatically");
      await page.unroute("**/api/access/redeem");
    }
    await page.goto("http://127.0.0.1:" + address.port + "/manager-fixture/");
    await page.locator("#grantList button").waitFor();
    let releaseRefresh;
    let refreshAttempts = 0;
    await page.route("**/api/access/grants", async route => {
      refreshAttempts++;
      if (refreshAttempts === 1) {
        await new Promise(resolve => { releaseRefresh = resolve; });
        await route.fulfill({ status: 503, json: { error: "synthetic" } });
      } else {
        await route.fulfill({ json: { grants: [{ id: "fixture", recipient_email: "buyer@example.test", expires_at: "2099-01-01T00:00:00Z" }] } });
      }
    });
    await page.locator("#refreshButton").click();
    await page.waitForFunction(() => document.querySelector("#grantList").getAttribute("aria-busy") === "true");
    assert.equal(await page.locator("#grantList button").isDisabled(), true);
    assert.match(await page.locator("#grantList").textContent(), /buyer@example.test/);
    while (!releaseRefresh) await new Promise(resolve => setTimeout(resolve, 10));
    releaseRefresh();
    await page.waitForFunction(() => document.querySelector("#grantsLoadStatus").textContent.includes("desatualizada"));
    assert.equal(await page.locator("#grantList button").isDisabled(), true);
    await page.locator("#refreshButton").click();
    await page.waitForFunction(() => document.querySelector("#grantList").getAttribute("aria-busy") === "false");
    assert.equal(await page.locator("#grantList button").isEnabled(), true);
    await page.unroute("**/api/access/grants");
    const revoke = page.locator("#grantList button");
    await revoke.waitFor();
    await revoke.focus();
    await page.keyboard.press("Space");
    await page.waitForFunction(() => document.querySelector("#managerStatus").textContent.includes("revoga\u00e7\u00e3o"));
    await page.waitForFunction(() => document.activeElement === document.querySelector("#grantList button"));
    assert.equal(await revoke.evaluate(el => document.activeElement === el), true, "failed revocation returns focus to the retry button");
    await page.keyboard.press("Space");
    await page.waitForFunction(() => document.querySelector("#grantList").textContent.includes("Nenhum acesso"));
    assert.equal(await page.locator("#refreshButton").evaluate(el => document.activeElement === el), true, "successful revocation returns focus to refresh");
    assert.equal(await page.locator("#managerStatus").textContent(), "Revogado", "successful retry replaces the stale failure announcement");
    let releaseDelete;
    const pendingDelete = new Promise(resolve => { releaseDelete = resolve; });
    let removed = false;
    await page.route("**/api/access/grants", async route => {
      if (route.request().method() === "DELETE") {
        await pendingDelete;
        removed = true;
        await route.fulfill({ json: { ok: true, grantId: "fixture" } });
      } else {
        await route.fulfill({ json: { grants: removed ? [] : [{ id: "fixture", recipient_email: "buyer@example.test", expires_at: "2099-01-01T00:00:00Z" }] } });
      }
    });
    await page.goto("http://127.0.0.1:" + address.port + "/manager-fixture/");
    const nextRevoke = page.locator("#grantList button");
    await nextRevoke.focus();
    await page.keyboard.press("Space");
    await page.locator("#recipient").focus();
    releaseDelete();
    await page.waitForFunction(() => document.querySelector("#grantList").textContent.includes("Nenhum acesso"));
    assert.equal(await page.locator("#recipient").evaluate(el => document.activeElement === el), true, "revocation does not steal focus moved during the request");
    let sendAttempts = 0;
    let releaseSend;
    let holdSend = false;
    await page.route("**/api/access/grants", async route => {
      if (route.request().method() === "POST") {
        sendAttempts++;
        if (holdSend) await new Promise(resolve => { releaseSend = resolve; });
        await route.fulfill({ status: sendAttempts === 1 ? 503 : 200, json: { ok: true, grantId: "fixture" } });
      } else {
        await route.fulfill({ json: { grants: [] } });
      }
    });
    await page.locator("#recipient").fill("buyer@example.test");
    await page.locator("#sendButton").focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("#managerStatus").textContent.includes("confirmar o envio"));
    assert.equal(await page.locator("#sendButton").evaluate(el => document.activeElement === el), true, "failed send returns focus to retry");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("#managerStatus").textContent.includes("Link enviado"));
    await page.waitForFunction(() => document.activeElement === document.querySelector("#recipient"));
    await page.locator("#recipient").fill("another@example.test");
    holdSend = true;
    await page.locator("#sendButton").focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("#sendButton").disabled);
    await page.locator("#refreshButton").focus();
    while (!releaseSend) await new Promise(resolve => setTimeout(resolve, 10));
    releaseSend();
    await page.waitForFunction(() => !document.querySelector("#sendButton").disabled);
    assert.equal(await page.locator("#refreshButton").evaluate(el => document.activeElement === el), true, "send does not steal focus moved during the request");
    await page.unroute("**/api/access/grants");

    const cursor = "00000000-0000-0000-0000-000000000001";
    const first = { id: cursor, recipient_email: "first@example.test", expires_at: "2099-01-01T00:00:00Z" };
    const older = { id: "00000000-0000-0000-0000-000000000002", recipient_email: "older@example.test", expires_at: "2099-01-01T00:00:00Z" };
    await page.route("**/api/access/grants*", async route => {
      const url = new URL(route.request().url());
      await route.fulfill({json: url.searchParams.has("before")
        ? {grants:[older], nextCursor:null} : {grants:[first], nextCursor:cursor}});
    });
    await page.goto("http://127.0.0.1:" + address.port + "/manager-fixture/");
    await page.locator("#moreGrantsButton").waitFor({state:"visible"});
    await page.locator("#moreGrantsButton").click();
    await page.waitForFunction(() => document.querySelector("#grantList").textContent.includes("older@example.test"));
    assert.match(await page.locator("#grantList").textContent(), /first@example.test/);
    assert.equal(await page.locator("#moreGrantsButton").isHidden(), true);
    await page.unroute("**/api/access/grants*");
    console.log("access invitation and manager keyboard browser state: PASS");
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
  server.close();
});
