const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require(process.env.M2D_PLAYWRIGHT_MODULE || "playwright");
const c = require("../app/core/configuration.js"), a = require("../app/core/administration-v5.js");
const f = require("../app/core/flow-model.js"), cat = require("../app/data/catalog-data.js");
const prices = require("../app/data/mock-price-book.js"), scene = require("../app/data/scene-data.js");
const defaults = require("../app/data/configurator-settings.js"), hierarchy = require("../app/data/hierarchy-defaults.js");
const projection = require("../app/core/public-module-projection.js");
const admin = a.upgrade(c.createDefaultAdministration(defaults,cat,prices,scene),c,f,cat,prices,scene,hierarchy);
const published = projection.forLegacyViewer(projection.project(admin,cat,scene));
const selection = { campaignId: "alpha", roomId: "room-1", unitId: null };
const context = { ok: true, ...selection, campaignRevision: 1, campaignStatus: "active",
  collectionId: "kitchen", collectionRevision: 1, sceneId: "kitchen-scene", sceneVersion: 1,
  modules: [{ id: "module-01", status: "available" }] };
const listing = { campaigns: [{ id: "alpha", name: "Campanha Alpha",
  addresses: [{id:"a",street:"Rua A",number:"1",city:"São Paulo",region:"SP",postalCode:"01001000"}],
  contexts: [{ roomId:"room-1",unitId:null,addressId:"a",collectionId:"kitchen",collectionRevision:1 }] }] };
const buyer = { schemaVersion: "CampaignWorkspace 1.0", objects: { "module-01": { title: "Módulo 01" } }, dependencies: [], events: [],
  services: [], lightingAvailable: false, canNegotiate: false };
const root = path.resolve(__dirname, "../app");
const types = { ".html":"text/html", ".js":"text/javascript", ".mjs":"text/javascript", ".css":"text/css",
  ".svg":"image/svg+xml", ".png":"image/png", ".webp":"image/webp", ".jpg":"image/jpeg", ".json":"application/json" };
const emptyCatalog = { schemaVersion:"CampaignCatalog 1.0", campaigns:[], developments:[], towers:[], floorPlans:[], rooms:[], units:[], collections:[], priceBooks:[], bindings:[], disclosures:[] };
let authorized = true, editorAllowed = true, editorWrites = 0;
const server = http.createServer((req,res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/admin-campaign-test") {
    res.writeHead(200,{"content-type":"text/html"});
    res.end('<!doctype html><html><body><button data-admin-tab="campaigns">Campanhas</button><div data-campaign-editor></div><script src="/core/browser-compat.js"></script><script src="/core/pricing-contract.js"></script><script src="/core/campaign-contract.js"></script><script type="module" src="/admin/campaign-admin.mjs"></script></body></html>'); return;
  }
  if (url.pathname.startsWith("/api/")) {
    let body, status=200;
    if (url.pathname === "/api/public-campaigns") body = url.searchParams.has("campaignId") ? context : listing;
    else if (url.pathname === "/api/public-modules") body = published;
    else if (url.pathname === "/api/campaign-catalog") { if (req.method === "PUT") editorWrites++; body = editorAllowed ? {revision:url.searchParams.has("revision") ? 1 : 2,catalog:emptyCatalog} : {error:"forbidden"}; status = editorAllowed ? 200 : 403; }
    else if (url.pathname === "/api/campaign-configurator") { body = authorized ? buyer : {error:"unauthorized"}; status = authorized ? 200 : 401; }
    else { body={}; status=404; }
    res.writeHead(status,{"content-type":"application/json"}); res.end(JSON.stringify(body)); return;
  }
  let file = path.resolve(root, "." + decodeURIComponent(url.pathname), url.pathname.endsWith("/") ? "index.html" : "");
  if (!file.startsWith(root+path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {res.writeHead(404);res.end();return;}
  res.writeHead(200,{"content-type":types[path.extname(file)] || "application/octet-stream"}); fs.createReadStream(file).pipe(res);
});
(async () => {
  await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
  const browser = await chromium.launch({headless:true,...(process.env.M2D_CHROMIUM_EXECUTABLE ? {executablePath:process.env.M2D_CHROMIUM_EXECUTABLE} : {})});
  try {
    const page = await browser.newPage();
    const base="http://127.0.0.1:"+server.address().port;
    const errors=[]; page.on("pageerror",e=>errors.push(e.message));
    await page.goto(base+"/");
    await page.locator("#campaignBrowser [data-campaign]").selectOption("alpha");
    await page.locator("#campaignBrowser [data-room]").selectOption("0");
    const viewer=await page.locator("#campaignBrowser [data-viewer]").getAttribute("href");
    const config=await page.locator("#campaignBrowser [data-config]").getAttribute("href");
    assert.match(viewer,/campaignId=alpha&roomId=room-1/);
    await page.goto(base+viewer);
    await page.locator(".viewer-public-feedback").waitFor({state:"hidden",timeout:15000});
    assert.equal(await page.locator(".viewer-public-error").count(),0);
    await page.goto(base+config);
    await page.getByRole("heading",{name:"Configuração da campanha"}).waitFor({timeout:15000});
    assert.equal(await page.locator(".campaign-workspace input[type=checkbox]").count(),1);
    await page.locator(".campaign-workspace input[type=checkbox]").uncheck();
    authorized=false;
    await page.goto(base+config);
    await page.getByRole("alert").waitFor({timeout:15000});
    assert.equal(await page.locator(".campaign-workspace input[type=checkbox]").count(),0);
    await page.goto(base+"/admin-campaign-test");
    await page.getByRole("button",{name:"Campanhas"}).first().click();
    await page.getByText("Catálogo carregado.").waitFor();
    await page.getByRole("button",{name:"Consultar histórico"}).click();
    await page.getByRole("button",{name:"Consultar revisão"}).click();
    await page.getByText("Revisão 1 (somente leitura).").waitFor();
    await page.getByRole("button",{name:"Fechar histórico"}).click();
    await page.getByRole("button",{name:"Adicionar registro"}).click();
    await page.getByRole("button",{name:"Validar rascunho"}).click();
    assert.equal(editorWrites,0);
    editorAllowed=false;
    const denied=await browser.newPage();
    await denied.goto(base+"/admin-campaign-test");
    await denied.getByRole("button",{name:"Campanhas"}).click();
    await denied.getByText("Sem permissão para gerenciar campanhas.").waitFor();
    await denied.close();
    assert.deepEqual(errors,[]);
    console.log("PASS: home selection, contextual viewer, internal configurator, toggle, denied access");
  } finally { await browser.close(); server.close(); }
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
