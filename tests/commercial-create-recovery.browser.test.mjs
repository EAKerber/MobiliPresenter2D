import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { build } = require("esbuild");
const root = fileURLToPath(new URL("../app/commercial/", import.meta.url));
test("lost creation response retries the identical key and payload in Chromium", async () => {
  const bundle = await build({entryPoints:[root+"commercial.mjs"],bundle:true,write:false,format:"esm",
    plugins:[{name:"identity-fixture",setup(b){
      b.onResolve({filter:/^@netlify\/identity$/},()=>({path:"identity",namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:'export async function getUser(){return {id:"seller"};}'}));
    }}]});
  const html = (await readFile(root+"index.html","utf8"))
    .replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g,"")
    .replace("</body>",'<script type="module" src="/test.js"></script></body>');
  const server=createServer((req,res)=>{
    if(req.url==="/test.js"){res.setHeader("Content-Type","text/javascript");res.end(bundle.outputFiles[0].text);}
    else if(req.url==="/"){res.setHeader("Content-Type","text/html");res.end(html);}
    else {res.statusCode=404;res.end();}
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  let browser;
  try{
    browser=await chromium.launch({headless:true,executablePath:process.env.M2D_CHROMIUM_EXECUTABLE});
    const page=await browser.newPage(), calls=[];
    await page.addInitScript(()=>sessionStorage.setItem("m2d:commercial-selection:v1",JSON.stringify({
      campaignId:"alpha",roomId:"room",unitId:null,state:{schemaVersion:"ViewerState2D 2.2",
      visibilityByEntity:{module:true},globalSelections:{finishId:"base",handleId:"none",stonePackageId:"stone",serviceIds:[]},
      localSelections:{finishByEntityId:{}}}})));
    await page.route("**/api/commercial-negotiations",async route=>{
      calls.push(route.request().postDataJSON());
      if(calls.length===1){await route.abort("failed");return;}
      await route.fulfill({json:{id:"neg-1",revision:1,state:"draft",client:{id:"client",name:"Ana"},contracts:[],events:[]}});
    });
    await page.goto("http://127.0.0.1:"+server.address().port+"/");
    await page.locator("#clientId").fill("client");
    await page.locator("#save").click();
    await page.locator("#retryCreate").waitFor({state:"visible"});
    assert.equal(calls.length,1);
    // Opening a different record must not clear an unresolved creation.
    await page.locator("#openId").fill("neg-other");
    await page.locator("#openForm button").click();
    assert.match(await page.locator("#status").textContent(), /Confirme a criação anterior/);
    assert.equal(await page.locator("#retryCreate").isVisible(), true);
    assert.equal(calls.length,1);
    await page.locator("#retryCreate").click();
    await page.locator("#retryCreate").waitFor({state:"hidden"});
    assert.equal(calls.length,2);
    assert.equal(calls[0].action,"create");
    assert.ok(calls[0].input.creationKey);
    assert.deepEqual(calls[1],calls[0]);
    assert.match(await page.locator("#summary").textContent(),/neg-1/);
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
});
