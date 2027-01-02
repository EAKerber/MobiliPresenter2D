import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url);
const {chromium}=require("playwright"),{build}=require("esbuild");
const root=fileURLToPath(new URL("../app/commercial/",import.meta.url));
test("historical contract comparison displays snapshot changes",async()=>{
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
      const contract=(id,modules,globalItems,netCents)=>({id,client:{name:"Cliente"},issuedAt:"2027-01-01T12:00:00Z",
        document:{id:"template",revision:id==="c1"?1:2,sections:[{id:"terms",title:"Termos",clauses:[{id:"payment",text:id==="c1"?"Pagamento anterior":"Pagamento atualizado"}]}]},configuration:{modules,globalItems},
        financial:{grossCents:netCents,discountCents:0,netCents}});
      return route.fulfill({json:{id:"n",revision:4,state:"issued",currentContractId:"c2",client:{id:"c",name:"Cliente"},
        contracts:[contract("c1",[{id:"m",totalCents:100}],[],100),
          contract("c2",[{id:"m",totalCents:150},{id:"n",totalCents:30}],[],180)],events:[]}});
    });
    await page.goto("http://127.0.0.1:"+server.address().port+"/");
    await page.locator("#openId").fill("n");
    await page.locator("#openForm button").click();
    await page.locator("#contractSelect").selectOption("c1");
    await page.locator("#contractComparison").waitFor({state:"visible"});
    const text=await page.locator("#contractComparison").textContent();
    assert.match(text,/c2/);assert.match(text,/Valor alterado/);assert.match(text,/Incluído/);assert.match(text,/Pagamento anterior/);assert.match(text,/Pagamento atualizado/);
    await page.evaluate(()=>window.dispatchEvent(new Event("beforeprint")));
    assert.match(await page.locator("#printDocument").textContent(),/Pagamento anterior/);
    assert.doesNotMatch(await page.locator("#printDocument").textContent(),/Pagamento atualizado/);
    await page.evaluate(()=>window.dispatchEvent(new Event("afterprint")));
    assert.equal(await page.locator("#printDocument").textContent(),"");
    await page.locator("#contractSelect").selectOption("c2");
    await page.locator("#contractComparison").waitFor({state:"hidden"});
    await page.evaluate(()=>window.dispatchEvent(new Event("beforeprint")));
    assert.match(await page.locator("#printDocument").textContent(),/Pagamento atualizado/);
    assert.doesNotMatch(await page.locator("#printDocument").textContent(),/Pagamento anterior/);
    await page.evaluate(()=>window.dispatchEvent(new Event("afterprint")));
  }finally{await browser?.close();await new Promise(r=>server.close(r));}
});
