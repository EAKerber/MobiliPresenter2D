import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url);
const {chromium}=require("playwright"),{build}=require("esbuild");
const root=fileURLToPath(new URL("../app/commercial/",import.meta.url));
test("client conflict recovers explicitly before saving",async()=>{
  const bundle=await build({entryPoints:[root+"commercial.mjs"],bundle:true,write:false,format:"esm",
    plugins:[{name:"identity",setup(b){
      b.onResolve({filter:/^@netlify\/identity$/},()=>({path:"identity",namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:'export async function getUser(){return {id:"seller"};}'}));
    }}]});
  const html=(await readFile(root+"index.html","utf8")).replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g,"")
    .replace("</body>",'<script type="module" src="/test.js"></script></body>');
  const server=createServer((req,res)=>{
    if(req.url==="/test.js"){res.setHeader("Content-Type","text/javascript");res.end(bundle.outputFiles[0].text);}
    else if(req.url==="/"){res.setHeader("Content-Type","text/html");res.end(html);}
    else{res.statusCode=404;res.end();}
  });
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  let browser;
  try{
    browser=await chromium.launch({headless:true,executablePath:process.env.M2D_CHROMIUM_EXECUTABLE});
    const page=await browser.newPage();
    await page.addInitScript(()=>sessionStorage.setItem("m2d:commercial-selection:v1",JSON.stringify({
      campaignId:"alpha",roomId:"room",unitId:null,state:{schemaVersion:"ViewerState2D 2.2",
      visibilityByEntity:{module:true},globalSelections:{finishId:"base",handleId:"none",stonePackageId:"stone",serviceIds:[]},
      localSelections:{finishByEntityId:{}}}})));
    const calls=[];
    await page.route("**/api/commercial-negotiations*",async route=>{
      const base={id:"neg-1",revision:1,state:"draft",ownerSellerId:"seller",
        client:{id:"client-1",name:"Cliente"},configuration:{context:{campaignId:"alpha",roomId:"room"},
          state:{schemaVersion:"ViewerState2D 2.2",visibilityByEntity:{module:true},
          globalSelections:{finishId:"base",handleId:"none",stonePackageId:"stone",serviceIds:[]},
          localSelections:{finishByEntityId:{}}}},contracts:[],events:[]};
      if(route.request().method()==="GET"){calls.push("read");return route.fulfill({json:{...base,revision:2}});}
      const body=route.request().postDataJSON();calls.push(body.action);
      if(body.action==="revise" && body.input.expectedRevision===1)
        return route.fulfill({status:409,json:{error:"revision_conflict"}});
      return route.fulfill({json:{...base,revision:body.action==="create"?1:3,
        client:{id:body.input.clientId,name:"Cliente"}}});
    });
    page.on("dialog",dialog=>dialog.accept());
    await page.goto("http://127.0.0.1:"+server.address().port+"/");
    await page.locator("#clientId").fill("client-1");
    await page.locator("#save").click();
    await page.locator("#detail").waitFor({state:"visible"});
    assert.equal(await page.locator("#issue").isEnabled(),true);
    await page.locator("#clientId").fill("client-2");
    await page.locator("#save").click();
    await page.locator("#recoverClientEdit").waitFor({state:"visible"});
    await page.locator("#recoverClientEdit").click();
    await page.locator("#recoverClientEdit").waitFor({state:"hidden"});
    assert.equal(await page.locator("#clientId").inputValue(),"client-2");
    assert.equal(await page.locator("#issue").isDisabled(),true);
    await page.locator("#save").click();
    await page.locator("#unsavedDraftNotice").waitFor({state:"hidden"});
    assert.deepEqual(calls,["create","revise","read","revise"]);
  }finally{await browser?.close();await new Promise(r=>server.close(r));}
});
