import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url);
const {chromium}=require("playwright"),{build}=require("esbuild");
const root=fileURLToPath(new URL("../app/commercial/",import.meta.url));

test("authorized list opens the requested historical contract and the sale contract",async()=>{
  const bundle=await build({entryPoints:[root+"commercial.mjs"],bundle:true,write:false,format:"esm",
    plugins:[{name:"identity",setup(b){
      b.onResolve({filter:/^@netlify\/identity$/},()=>({path:"identity",namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:'export async function getUser(){return {id:"seller"};}'}));
    }}]});
  const html=(await readFile(root+"index.html","utf8")).replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g,"")
    .replace("</body>",'<script type="module" src="/test.js"></script></body>');
  const server=createServer((req,res)=>{
    if(req.url==="/test.js"){res.setHeader("Content-Type","text/javascript");res.end(bundle.outputFiles[0].text);}
    else if(req.url==="/"){res.setHeader("Content-Type","text/html; charset=utf-8");res.end(html);}
    else{res.statusCode=404;res.end();}
  });
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  let browser;
  try{
    browser=await chromium.launch({headless:true,executablePath:process.env.M2D_CHROMIUM_EXECUTABLE});
    const page=await browser.newPage();
    const doc=id=>({id,issuedAt:"2027-01-01T12:00:00Z",client:{name:"Cliente"},
      document:{id:"terms",revision:1,sections:[{title:"Escopo",clauses:[{text:"Texto " + id}]}]},
      financial:{grossCents:300,discountCents:50,netCents:250}});
    let denyNext = false;
    await page.route("**/api/commercial-negotiations*",async route=>{
      const url=new URL(route.request().url());
      if(url.searchParams.has("after")) {
        assert.equal(url.searchParams.get("after"),"neg-1");
        if(denyNext) return route.fulfill({status:403,contentType:"text/plain",body:"Forbidden"});
        return route.fulfill({json:{nextAfter:null,negotiations:[{
          id:"neg-2",campaignId:"alpha",client:{id:"client",name:"Cliente 2"},state:"draft",contracts:[],saleId:null
        }]}});
      }
      if(!url.searchParams.has("id"))return route.fulfill({json:{nextAfter:"neg-1",negotiations:[{
        id:"neg-1",campaignId:"alpha",client:{id:"client",name:"Cliente"},state:"sold",saleId:"sale-1",
        contracts:[{id:"old",issuedAt:"2027-01-01T12:00:00Z"},{id:"new",issuedAt:"2027-01-01T12:00:00Z"}]}]}});
      assert.equal(url.searchParams.get("id"),"neg-1");
      return route.fulfill({json:{id:"neg-1",revision:4,state:"sold",client:{id:"client",name:"Cliente"},
        currentContractId:"new",sale:{id:"sale-1",contractId:"new",confirmedAt:"2027-01-01T12:00:00Z"},
        contracts:[doc("old"),doc("new")],events:[]}});
    });
    await page.goto("http://127.0.0.1:"+server.address().port+"/");
    await page.getByText("Sess\u00e3o autenticada.").waitFor();
    await page.getByRole("button",{name:"Listar negocia\u00e7\u00f5es autorizadas"}).click();
    await page.getByText("Campanha alpha").waitFor();
    await page.locator("#nextNegotiations").click({timeout:5000});
    await page.getByRole("button",{name:/neg-2/}).waitFor();
    assert.equal(await page.getByRole("button",{name:/neg-1/}).count(),1);
    assert.equal(await page.locator("#nextNegotiations").isHidden(),true);
    await page.getByRole("button",{name:/Contrato old/}).click();
    await page.locator("#documentPreview").getByText("Texto old").waitFor();
    assert.equal(await page.locator("#contractSelect").inputValue(),"old");
    await page.getByRole("button",{name:"Venda sale-1",exact:true}).click();
    await page.locator("#documentPreview").getByText("Texto new").waitFor();
    assert.equal(await page.locator("#contractSelect").inputValue(),"new");
    denyNext = true;
    await page.getByRole("button",{name:"Listar negociações autorizadas"}).click();
    await page.getByRole("button",{name:/neg-1/}).waitFor();
    await page.locator("#nextNegotiations").click();
    await page.getByText("Não foi possível listar as negociações autorizadas.").waitFor();
    assert.equal(await page.getByRole("button",{name:/neg-1/}).count(),0);
    assert.equal(await page.locator("#nextNegotiations").isHidden(),true);
    await page.route("**/api/commercial-clients*",async route=>{
      const url=new URL(route.request().url());
      if(url.searchParams.has("after")){
        assert.equal(url.searchParams.get("after"),"client-1");
        return route.fulfill({json:{clients:[{id:"client-2",name:"Bia"}],nextAfter:null}});
      }
      return route.fulfill({json:{clients:[{id:"client-1",name:"Ana"}],nextAfter:"client-1"}});
    });
    const directory=page.locator(".client-directory").first();
    await directory.getByRole("button",{name:"Buscar clientes"}).click();
    await directory.getByRole("button",{name:/Ana · client-1/}).waitFor();
    await directory.getByRole("button",{name:"Carregar mais clientes"}).click();
    const secondClient=directory.getByRole("button",{name:/Bia · client-2/});
    await secondClient.waitFor();
    assert.equal(await secondClient.evaluate(el=>el===document.activeElement),true);
    assert.equal(await directory.getByRole("button",{name:"Carregar mais clientes"}).isHidden(),true);
  }finally{await browser?.close();await new Promise(r=>server.close(r));}
});
