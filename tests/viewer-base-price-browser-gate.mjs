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
const unpublishedDeepLink=project({...base,stages:[{...base.stages[0],groups:[{sections:[{itemIds:ids.filter(id=>id!=="module-01")}]}]}]},catalog,scene);
const venue="http://127.0.0.1:8123";
async function assertUnavailableDeepLink(browser,fixture,targetId,fallbackId,targetInProjection){
 assert.equal(fixture.modules.some(module=>module.id===targetId),targetInProjection,"fixture module allowlist matches the scenario");
 const context=await browser.newContext({viewport:{width:390,height:820},deviceScaleFactor:1,locale:"pt-BR",colorScheme:"light",reducedMotion:"reduce"});
 await context.route("**/api/public-modules",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(fixture)}));
 const page=await context.newPage(),errors=[];
 page.on("pageerror",error=>errors.push(error.message));
 await page.goto(venue+"/viewer/?module="+targetId,{waitUntil:"domcontentloaded",timeout:30000});
 await page.locator(".overview-title").waitFor({state:"visible",timeout:12000});
 const fallback=fixture.modules.find(module=>module.id===fallbackId);
 assert(fallback,"safe fallback fixture exists");
 assert.equal(await page.locator(".overview-title").innerText(),fallback.title,"unavailable deep link falls back to the first visible published module");
 assert.ok((await page.locator("#sceneSelection").innerText()).includes(fallback.title),"scene caption follows the safe fallback");
 const target=page.locator('#sceneStage [data-select-scene-entity="'+targetId+'"]');
 if(targetInProjection){
  assert.equal(await target.count(),1,"hidden projected module retains its hotspot");
  assert.equal(await target.isVisible(),false,"hidden deep-link target is not rendered as an available hotspot");
  assert.equal(await target.getAttribute("aria-pressed"),"false","hidden target is not selected");
  assert.equal(await target.getAttribute("aria-disabled"),"true","hidden target remains disabled");
  const hiddenName=await target.getAttribute("aria-label");
  assert.ok(hiddenName,"hidden hotspot keeps its descriptive accessible name in the DOM");
  assert.equal(await page.getByRole("button",{name:hiddenName,exact:true}).count(),0,
   "hidden hotspot is excluded from the accessible button tree");
 }else{
  assert.equal(await target.count(),0,"module outside the published allowlist has no hotspot");
 }
 assert.equal(await page.locator('#sceneStage [data-select-scene-entity="'+fallbackId+'"]').getAttribute("aria-pressed"),"true","first visible fallback is selected");
 assert.deepEqual(errors,[]);
 await context.close();
 return 1;
}
async function assertPublicDataFailure(browser,{label,status,contentType,body,sentinel}){
 const context=await browser.newContext({viewport:{width:390,height:820},deviceScaleFactor:1,locale:"pt-BR",colorScheme:"light",reducedMotion:"reduce"});
 let apiRequests=0;
 await context.route("**/api/public-modules",route=>{
  apiRequests++;
  return route.fulfill({status,contentType,body});
 });
 const page=await context.newPage(),errors=[];
 page.on("pageerror",error=>errors.push(error.message));
 const response=await page.goto(venue+"/viewer/?module=module-01",{waitUntil:"domcontentloaded",timeout:30000});
 assert.equal(response?.status(),200,label+" keeps the Viewer shell available");
 const alert=page.getByRole("alert");
 await alert.waitFor({state:"visible",timeout:12000});
 assert.equal(await alert.count(),1,label+" exposes one accessible alert");
 assert.equal(await alert.innerText(),"Informações temporariamente indisponíveis. Tente novamente mais tarde.",
  label+" shows only the generic failure message");
 assert.equal(apiRequests,1,label+" makes one public-data request");
 assert.equal(await page.locator(".overview-title, .dimension-pill, .overview-base-price, #sceneSelection, [data-select-scene-entity]").count(),0,
  label+" does not render module data or hotspots from failed public data");
 assert.equal((await page.locator("body").textContent()||"").includes(sentinel),false,
  label+" never exposes raw API diagnostics");
 assert.deepEqual(errors,[],label+" has no uncaught browser errors");
 await context.close();
 return 1;
}
await mkdir("artifacts/viewer-base-price",{recursive:true});
let total=0;
let consumerScenarios=0;
let hiddenDeepLinkScenarios=0;
let unpublishedDeepLinkScenarios=0;
let publicFailureScenarios=0;
for(const [name,engine] of [["chromium",chromium],["webkit",webkit]]){
 const browser=await engine.launch({headless:true});
 try{
  for(const width of [320,390,1366])for(const theme of ["light","dark"])for(const [permission,fixture] of [["on",on],["off",off]]){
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
   if(width===320){
    for(const [name,box] of [["dimensions",a],["price",b]]){
     assert.ok(box.x>=c.x-1&&box.x+box.width<=c.x+c.width+1,name+" stays inside the footer at 320px");
     assert.ok(box.x>=-1&&box.x+box.width<=width+1,name+" stays inside the viewport at 320px");
    }
    const overlaps=a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
    assert.equal(overlaps,false,"dimensions and price do not overlap at 320px");
   }
   }else{
    assert.equal(await price.count(),0,"OFF must render no price");
    if(width===320){
     const dimensionBox=await dimension.boundingBox(),footerBox=await footer.boundingBox();
     assert.ok(dimensionBox&&footerBox);
     assert.ok(dimensionBox.x>=footerBox.x-1&&dimensionBox.x+dimensionBox.width<=footerBox.x+footerBox.width+1,
      "dimensions stay inside the footer with publication OFF at 320px");
     assert.ok(dimensionBox.x>=-1&&dimensionBox.x+dimensionBox.width<=width+1,
      "dimensions stay inside the viewport with publication OFF at 320px");
    }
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
    const nextHotspot=page.locator(`#sceneStage [data-select-scene-entity="${nextPublished.id}"]`);
    const nextHotspotName=await nextHotspot.getAttribute("aria-label");
    assert.ok(nextHotspotName,"published hotspot exposes a descriptive accessible name");
    const nextHotspotButton=page.getByRole("button",{name:nextHotspotName,exact:true});
    assert.equal(await nextHotspotButton.count(),1,"published hotspot is discoverable by its accessible name");
    await nextHotspotButton.focus();
    await nextHotspotButton.press("Enter");
    await page.waitForFunction(title=>document.querySelector("#sceneSelection")?.textContent.includes(title),nextPublished.title);
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute("data-select-scene-entity")),nextPublished.id,
     "keyboard selection keeps focus on the activated hotspot");
    assert.equal(await nextHotspot.getAttribute("aria-pressed"),"true","keyboard activation updates hotspot selection state");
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
    await selected.click();
    await page.waitForFunction(title=>document.querySelector("#sceneSelection")?.textContent.includes(title),published.title);
    assert.equal(await page.locator(".overview-title").innerText(),published.title,
     "pointer selection remains synchronized after keyboard activation");
    consumerScenarios++;
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false,"horizontal overflow");
   assert.deepEqual(errors,[]);
   if(width===390)await page.locator(".block-overview").screenshot({path:`artifacts/viewer-base-price/${name}-${width}-${theme}-${permission}.png`,animations:"disabled"});
   await context.close();total++;
  }
  hiddenDeepLinkScenarios+=await assertUnavailableDeepLink(browser,hiddenDeepLink,"module-01","module-02",true);
  unpublishedDeepLinkScenarios+=await assertUnavailableDeepLink(browser,unpublishedDeepLink,"module-01","module-02",false);
  publicFailureScenarios+=await assertPublicDataFailure(browser,{
   label:"HTTP 503 public API failure",status:503,contentType:"text/plain",
   body:"PRIVATE_FIXTURE_SECRET upstream diagnostic",
   sentinel:"PRIVATE_FIXTURE_SECRET"
  });
  publicFailureScenarios+=await assertPublicDataFailure(browser,{
   label:"Unknown public DTO schema",status:200,contentType:"application/json",
   body:JSON.stringify({schemaVersion:"PRIVATE_FIXTURE_SECRET",modules:[],publicState:{entities:{}}}),
   sentinel:"PRIVATE_FIXTURE_SECRET"
  });
  const legacyPrice=JSON.parse(JSON.stringify(on));
  legacyPrice.schemaVersion="PublicModulePresentation2D 0.1";
  legacyPrice.modules[0].description="PRIVATE_FIXTURE_SECRET";
  publicFailureScenarios+=await assertPublicDataFailure(browser,{
   label:"Schema 0.1 rejects schema 0.2 base price",status:200,contentType:"application/json",
   body:JSON.stringify(legacyPrice),sentinel:"PRIVATE_FIXTURE_SECRET"
  });
  const privateField=JSON.parse(JSON.stringify(on));
  privateField.modules[0].unrecognizedField="PRIVATE_FIXTURE_SECRET";
  publicFailureScenarios+=await assertPublicDataFailure(browser,{
   label:"Unrecognized additional module field",status:200,contentType:"application/json",
   body:JSON.stringify(privateField),sentinel:"PRIVATE_FIXTURE_SECRET"
  });
  const invalidDimensions=JSON.parse(JSON.stringify(on));
  invalidDimensions.modules[0].nominalDimensionsMm.width=5001;
  invalidDimensions.modules[0].description="PRIVATE_FIXTURE_SECRET";
  publicFailureScenarios+=await assertPublicDataFailure(browser,{
   label:"Out-of-contract public dimensions",status:200,contentType:"application/json",
   body:JSON.stringify(invalidDimensions),sentinel:"PRIVATE_FIXTURE_SECRET"
  });
  const invalidFinish=JSON.parse(JSON.stringify(on));
  invalidFinish.publicState.finishId="PRIVATE_FIXTURE_SECRET";
  publicFailureScenarios+=await assertPublicDataFailure(browser,{
   label:"Unavailable selected finish",status:200,contentType:"application/json",
   body:JSON.stringify(invalidFinish),sentinel:"PRIVATE_FIXTURE_SECRET"
  });
 }finally{await browser.close();}
}
console.log("VIEWER_BASE_PRICE_BROWSER_RESULT",JSON.stringify({passed:total,expected:24}));
assert.equal(total,24);
console.log("VIEWER_PUBLIC_CONSUMER_RESULT",JSON.stringify({passed:consumerScenarios,expected:2}));
assert.equal(consumerScenarios,2,"Chromium and WebKit must each cover the published Viewer consumer path");
console.log("VIEWER_HIDDEN_DEEPLINK_RESULT",JSON.stringify({passed:hiddenDeepLinkScenarios,expected:2}));
assert.equal(hiddenDeepLinkScenarios,2,"Chromium and WebKit must reject a deep link to a hidden module");
console.log("VIEWER_UNPUBLISHED_DEEPLINK_RESULT",JSON.stringify({passed:unpublishedDeepLinkScenarios,expected:2}));
assert.equal(unpublishedDeepLinkScenarios,2,"Chromium and WebKit must reject a deep link to an unpublished module ID");
console.log("VIEWER_PUBLIC_FAILURE_RESULT",JSON.stringify({passed:publicFailureScenarios,expected:12}));
assert.equal(publicFailureScenarios,12,"Chromium and WebKit must fail closed for HTTP errors and invalid public DTO contracts");
