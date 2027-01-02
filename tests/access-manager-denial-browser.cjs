const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const source = fs.readFileSync(path.join(__dirname, "../app/access/manage.js"), "utf8").replace(/^import[^\n]+\n/, "");
const html = `<!doctype html><html><body>
<section id="loginPanel"><form id="loginForm"></form><input id="email"><input id="password"></section>
<section id="deniedPanel" hidden>Sem acesso</section>
<section id="managerPanel" hidden><form id="grantForm"><input id="recipient"><button id="sendButton">Enviar</button></form>
<p id="managerStatus"></p><button id="refreshButton">Atualizar</button><p id="grantsRefreshStatus"></p>
<p id="grantsLoadStatus"></p><ul id="grantList"></ul><button id="moreGrantsButton" hidden>Mais</button></section>
<p id="loginStatus"></p><script>window.getUser=async()=>({id:"admin",roles:["admin"]});
window.onAuthChange=fn=>window.authChange=fn;window.login=async()=>{};</script><script src="/manager.js"></script>
</body></html>`;
const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": req.url === "/manager.js" ? "text/javascript; charset=utf-8" : "text/html; charset=utf-8" });
  res.end(req.url === "/manager.js" ? source : html);
});

async function main() {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({ headless: true, ...(process.env.M2D_CHROMIUM_EXECUTABLE ? { executablePath: process.env.M2D_CHROMIUM_EXECUTABLE } : {}) });
  try {
    const page = await browser.newPage();
    const grants = [{ id: "fixture", recipient_email: "buyer@example.test", expires_at: "2099-01-01T00:00:00Z" }];
    let mode = "ok", release, held;
    await page.route("**/api/access/grants", async route => {
      const state = mode;
      if (state === "hold") {
        held = true;
        await new Promise(resolve => { release = resolve; });
        return route.fulfill({ json: { grants } }).catch(() => {});
      }
      if (state === "denied") return route.fulfill({ status: 403, body: "denied" });
      if (state === "expired") return route.fulfill({ status: 401, body: "expired" });
      return route.fulfill({ json: { grants } });
    });
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.getByText("buyer@example.test", { exact: false }).first().waitFor();
    mode = "hold";
    await page.locator("#refreshButton").click();
    while (!held) await new Promise(resolve => setTimeout(resolve, 10));
    mode = "denied";
    await page.locator("#refreshButton").click();
    await page.locator("#deniedPanel").waitFor({ state: "visible" });
    assert.equal(await page.locator("#grantList").textContent(), "");
    release();
    await page.waitForTimeout(100);
    assert.equal(await page.locator("#grantList").textContent(), "");
    assert.equal(await page.locator("#managerPanel").isHidden(), true);
    mode = "ok";
    await page.evaluate(() => window.authChange("login", {id:"admin",roles:["admin"]}));
    await page.getByText("buyer@example.test", { exact: false }).first().waitFor();
    mode = "denied";
    await page.getByRole("button", { name: "Revogar" }).click();
    await page.locator("#deniedPanel").waitFor({ state: "visible" });
    assert.equal(await page.locator("#grantList").textContent(), "");
    mode = "ok";
    await page.evaluate(() => window.authChange("login", {id:"admin",roles:["admin"]}));
    await page.getByText("buyer@example.test", { exact: false }).first().waitFor();    mode = "expired";
    await page.locator("#recipient").fill("new@example.test");
    await page.locator("#sendButton").click();
    await page.locator("#loginPanel").waitFor({ state: "visible" });
    assert.equal(await page.locator("#grantList").textContent(), "");
    assert.match(await page.locator("#loginStatus").textContent(), /Sessão expirada/);
    console.log("Access denial browser regression passed.");
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; server.close(); });