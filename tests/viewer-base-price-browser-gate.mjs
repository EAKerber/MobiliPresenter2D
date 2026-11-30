import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";
const require=createRequire(import.meta.url);
const {project}=require("../app/core/public-module-projection.js");
const catalog=require("../app/data/catalog-data.js");
const scene=require("../app/data/scene-data.js");
const finishing=catalog.options.finishes;
const ids=catalog.modules.map(m=>m.entityId);
const base={
  schemaVersion:"ConfiguratorAdministration2D 5.0",
  stages:[{kind:"modules",enabled:true,groups:[{sections:[{itemIds:ids}]}]}],
  objects:Object.fromEntries(catalog.modules.map(m=>[m.entityId,{
    title:m.title,description:"",benefits:[...m.benefits],components:[...m.components],requirements:[...m.requirements]
  }])),
  finishes:finishing.map(f=>({id:f.id,enabled:f.status==="published",scope:"global"})),
  materialGroups:[{id:"fronts-all",materialIds:finishing.map(f=>f.id)}],
  materials:finishing.map(f=>({id:f.id,label:f.publicLabel,kind:"texture",color:f.color,textureAsset:f.textureAsset,textureSize:f.textureSize})),
  initialState:{entities:Object.fromEntries(ids.map(id=>[id,true])),finishId:"base-light"},
  pricing:{roles:{itemBase:Object.fromEntries(ids.map((id,i)=>[id,{type:"amount",cents:i===0?45200:i===1?12345678:10000+i*10000}]))}}
};
const on=project({...base,viewerPricePublication:{enabled:true}},catalog,scene);
const off=project({...base,viewerPricePublication:{enabled:false}},catalog,scene);
const hiddenDeepLink=project({...base,initialState:{...base.initialState,viewerEntities:Object.fromEntries(ids.map(id=>[id,id!=="module-01"]))}},catalog,scene);
const venue="http://127.0.0.1:8123";
await mkdir("artifacts/viewer-base-price",{recursive:true});
let total=0;
let consumerScenarios=0;
let hiddenDeepLinkScenarios=0;
for(const [name,engine] of [["chromium",chromium],["webkit",webkit]]){
 const browser=await engine.launch({headless:true});
 try{
  for(const width of [390,1366])for(const theme of ["light","dark"])for(const [permission,fixture] of [["on",on],["off",off]]){
   const context=await browser.newContext({viewport:{width,height:820},deviceScaleFactor:1,locale:"pt-BR",colorScheme:theme,reducedMotion:"reduce"});
   await context.addInitScript(x=>localStorage.setItem("casa-ui-theme-mode-v1",x),theme);
   await context.route("**/api/public-modules",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(fixture)}));
   const page=await context.newPage(),errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   const response=await page.goto(venue+"/viewer/?module=module-01",{waitUntil:"domcontentloaded",timeout:30000});
   assert.equal(response?.status(),200);
   await page.locator(".overview-title").waitFor({state:"visible",timeout:12000});
   const footer=page.locator(".overview-footer");
   const price=page.locator(".overview-base-price");
   const dimension=page.locator(".dimension-pill");
   assert.equal(await dimension.count(),1,"dimension disappeared");
   if(permission==="on"){
    assert.equal(await price.count(),1,"ON must display price");
    assert.match(await price.innerText(),/Valor base do módulo/);
    assert.match(await price.innerText(),/R\$\s*452,00/);
    const a=await dimension.boundingBox(),b=await price.boundingBox(),c=await footer.boundingBox();
    assert.ok(a&&b&&c);
    assert.ok(a.x < b.x,"dimensions left, price right");
    assert.ok(b.x+b.width<=c.x+c.width+2,"price within footer");
    assert.ok(a.y>=c.y-1&&b.y>=c.y-1,"footer content position");
   }else{
    assert.equal(await price.count(),0,"OFF must render no price");
   }
   if(width===1366&&theme==="light"&&permission==="on"){
    const published=fixture.modules.find(module=>module.id==="module-01");
    const nextPublished=fixture.modules.find(module=>module.id==="module-02");
    assert.ok(published&&nextPublished,"consumer scenario requires two published modules");
    assert.equal(await page.locator(".overview-title").innerText(),published.title,"deep-linked overview must use the validated public module");
    assert.equal(await dimension.innerText(),published.dimensionLabel,"overview dimensions must come from the public DTO");
    assert.equal(await page.locator("#sceneSelection").innerText(),`Selecionado: 01 · ${published.title}`,"deep link must select the same module in the scene");
    const selected=page.locator(`#sceneStage [data-select-scene-entity="${published.id}"]`);
    assert.equal(await selected.getAttribute("aria-pressed"),"true","scene selection must agree with overview selection");
    assert.deepEqual(
     await page.locator(".detail-panel--components .detail-row span").allTextContents(),
     published.components||[],
     "detail components must come from the public DTO"
    );
    assert.deepEqual(
     await page.locator(".detail-panel--requirements .detail-row span").allTextContents(),
     published.requirements||[],
     "detail requirements must come from the public DTO"
    );
    const front=page.locator('#block-views svg[aria-label^="Vista frontal"]');
    const frontLabel=await front.getAttribute("aria-label");
    assert.ok(frontLabel,"published module must render a technical front view");
    assert.ok(frontLabel.includes(new Intl.NumberFormat("pt-BR",{maximumFractionDigits:1}).format(published.nominalDimensionsMm.width)),
     "technical view width must use published nominal dimensions");
    await page.locator(`#sceneStage [data-select-scene-entity="${nextPublished.id}"]`).click();
    await page.waitForFunction(title=>document.querySelector("#sceneSelection")?.textContent.includes(title),nextPublished.title);
    assert.equal(await page.locator(".overview-title").innerText(),nextPublished.title,"scene selection must update the overview from the same public DTO");
    assert.equal(await page.locator(".dimension-pill").innerText(),nextPublished.dimensionLabel,"scene selection must update public dimensions");
    assert.deepEqual(
     await page.locator(".detail-panel--components .detail-row span").allTextContents(),
     nextPublished.components||[],
     "scene selection must update public detail components"
    );
    assert.deepEqual(
     await page.locator(".detail-panel--requirements .detail-row span").allTextContents(),
     nextPublished.requirements||[],
     "scene selection must update public requirements"
    );
    assert.equal(await page.locator(`#sceneStage [data-select-scene-entity="${nextPublished.id}"]`).getAttribute("aria-pressed"),"true",
     "the second scene selection must be reflected by its hotspot");
    const nextFrontLabel=await page.locator('#block-views svg[aria-label^="Vista frontal"]').getAttribute("aria-label");
    assert.ok(nextFrontLabel.includes(new Intl.NumberFormat("pt-BR",{maximumFractionDigits:1}).format(nextPublished.nominalDimensionsMm.width)),
     "selection must update technical dimensions from the public DTO");
    consumerScenarios++;
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false,"horizontal overflow");
   assert.deepEqual(errors,[]);
   if(width===390)await page.locator(".block-overview").screenshot({path:`artifacts/viewer-base-price/${name}-${width}-${theme}-${permission}.png`,animations:"disabled"});
   await context.close();total++;
  }
  const hiddenContext=await browser.newContext({viewport:{width:390,height:820},deviceScaleFactor:1,locale:"pt-BR",colorScheme:"light",reducedMotion:"reduce"});
  await hiddenContext.route("**/api/public-modules",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(hiddenDeepLink)}));
  const hiddenPage=await hiddenContext.newPage(),hiddenErrors=[];
  hiddenPage.on("pageerror",error=>hiddenErrors.push(error.message));
  await hiddenPage.goto(venue+"/viewer/?module=module-01",{waitUntil:"domcontentloaded",timeout:30000});
  await hiddenPage.locator(".overview-title").waitFor({state:"visible",timeout:12000});
  const fallback=hiddenDeepLink.modules.find(module=>module.id==="module-02");
  assert(fallback,"hidden deep-link fixture includes the first visible module");
  assert.equal(await hiddenPage.locator(".overview-title").innerText(),fallback.title,"hidden deep link falls back to the first visible published module");
  assert.ok((await hiddenPage.locator("#sceneSelection").innerText()).includes(fallback.title),"scene caption follows the safe fallback");
  const hidden=hiddenPage.locator('#sceneStage [data-select-scene-entity="module-01"]');
  assert.equal(await hidden.isVisible(),false,"hidden deep-link target is not rendered as an available hotspot");
  assert.equal(await hidden.getAttribute("aria-pressed"),"false","hidden target is not selected");
  assert.equal(await hidden.getAttribute("aria-disabled"),"true","hidden target remains disabled");
  assert.equal(await hiddenPage.locator('#sceneStage [data-select-scene-entity="module-02"]').getAttribute("aria-pressed"),"true","first visible fallback is selected");
  assert.deepEqual(hiddenErrors,[]);
  hiddenDeepLinkScenarios++;
  await hiddenContext.close();
 }finally{await browser.close();}
}
console.log("VIEWER_BASE_PRICE_BROWSER_RESULT",JSON.stringify({passed:total,expected:16}));
assert.equal(total,16);
console.log("VIEWER_PUBLIC_CONSUMER_RESULT",JSON.stringify({passed:consumerScenarios,expected:2}));
assert.equal(consumerScenarios,2,"Chromium and WebKit must each cover the published Viewer consumer path");
console.log("VIEWER_HIDDEN_DEEPLINK_RESULT",JSON.stringify({passed:hiddenDeepLinkScenarios,expected:2}));
assert.equal(hiddenDeepLinkScenarios,2,"Chromium and WebKit must reject a deep link to a hidden module");
