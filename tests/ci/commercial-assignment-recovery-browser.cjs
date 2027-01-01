const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const row = (identityId, active = true) => ({ identityId, campaignId: "c1", active,
  expiresAt: null, capabilities: ["commercial.negotiation.read"] });
let revision = 1, assignments = [row("a"), row("b")], writes = 0, mode = "conflict";
const source = fs.readFileSync(path.join(__dirname, "../../app/admin/commercial-assignments-admin.mjs"));
const html = `<!doctype html><button id="tab">Atribuições</button><main id="root"></main>
<script type="module">
import {mountCommercialAssignments} from "/editor.mjs";
mountCommercialAssignments(document.querySelector("#root"), document.querySelector("#tab"));
</script>`;
const server = http.createServer(async (req, res) => {
  const json = (body, status = 200) => { res.writeHead(status, {"content-type":"application/json", "cache-control":"no-store"}); res.end(JSON.stringify(body)); };
  if (req.url === "/") { res.writeHead(200, {"content-type":"text/html; charset=utf-8"}); res.end(html); return; }
  if (req.url === "/editor.mjs") { res.writeHead(200, {"content-type":"text/javascript; charset=utf-8"}); res.end(source); return; }
  if (req.url === "/api/campaign-catalog") return json({revision:1,catalog:{campaigns:[{id:"c1",name:"Campanha"}]}});
  if (req.url !== "/api/commercial-assignments") return json({},404);
  if (req.method === "GET") return json({revision, assignments});
  if (req.method !== "PUT") return json({},405);
  let body = ""; for await (const chunk of req) body += chunk;
  const payload = JSON.parse(body); writes++;
  if (mode === "conflict") {
    mode = "normal"; revision++; assignments = [row("a"), row("b", false)];
    return json({error:"revision_conflict"},409);
  }
  if (payload.expectedRevision !== revision) return json({error:"revision_conflict"},409);
  revision++; assignments = structuredClone(payload.assignments);
  if (mode === "uncertain") { mode = "normal"; return json({error:"publication_outcome_unknown"},503); }
  return json({revision,assignments});
});

(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({headless:true,...(process.env.M2D_CHROMIUM_EXECUTABLE ? {executablePath:process.env.M2D_CHROMIUM_EXECUTABLE} : {})});
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:" + server.address().port);
    const button = name => page.getByRole("button", {name, exact:true});
    await button("Atribuições").click();
    await page.getByLabel("ID da identidade").first().waitFor();
    await page.getByLabel("Ativa", {exact:true}).first().uncheck();
    await button("Publicar atribuições").click();
    await button("Confirmar publicação").click();
    await button("Comparar com atribuições publicadas").waitFor();
    assert.equal(writes, 1);
    await button("Comparar com atribuições publicadas").click();
    await button("Usar rascunho combinado").click();
    assert.equal(writes, 1, "comparison never writes");
    assert.equal(await page.getByLabel("Ativa", {exact:true}).first().isChecked(), false);
    assert.equal(await page.getByLabel("Ativa", {exact:true}).nth(1).isChecked(), false);
    mode = "uncertain";
    await button("Publicar atribuições").click();
    await button("Confirmar publicação").click();
    await button("Comparar com atribuições publicadas").waitFor();
    assert.equal(writes, 2);
    await button("Comparar com atribuições publicadas").click();
    await button("Usar rascunho combinado").click();
    assert.equal(writes, 2, "uncertain outcome is read back without retry");
    assert.equal(await button("Publicar atribuições").isDisabled(), true, "already committed draft is clean");
    // Same-record concurrent edits must not be silently merged.
    await page.getByLabel("Ativa", {exact:true}).first().check();
    revision++; assignments[0] = {...assignments[0], capabilities:["commercial.negotiation.write"]};
    await button("Publicar atribuições").click();
    // Force a revision conflict using the current server state.
    await page.route("**/api/commercial-assignments", async route => {
      if (route.request().method() === "PUT") return route.fulfill({status:409,contentType:"application/json",body:'{"error":"revision_conflict"}'});
      return route.continue();
    });
    await button("Confirmar publicação").click();
    await button("Comparar com atribuições publicadas").click();
    await page.getByText("Há alterações concorrentes nas mesmas atribuições ou vínculos inválidos.", {exact:false}).waitFor();
    assert.equal(await button("Usar rascunho combinado").count(), 0);
    console.log("Commercial assignment recovery browser PASS");
  } finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
