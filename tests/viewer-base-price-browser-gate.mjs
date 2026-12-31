import assert from "node:assert/strict";
import { assertPublicHistoryRestoration } from "./viewer-base-price-history-cases.mjs";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";
const require=createRequire(import.meta.url);
const {createVisualReview}=require("./ci/visual-review.cjs");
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

async function assertSceneFocusLifecycle(page){
 const result=await page.evaluate(()=>{
  const stage=document.createElement("section"),outside=document.createElement("button");
  outside.textContent="Controle externo de teste";
  document.body.append(stage,outside);
  const adapter=window.CASA_PUBLIC_SCENE_ADAPTERS.createRepositoryAdapter({
   scene:window.CASA_EM_MODULOS_SCENE,catalog:window.CASA_EM_MODULOS_CATALOG,
   core:window.CasaModulesCore,visibility:window.CasaModulesVisibility,validation:window.CasaModulesValidation
  });
  try{
   adapter.mount(stage);
   const original=stage.querySelector('[data-select-scene-entity]:not([hidden])');
   original.focus();
   const id=original.dataset.entityId;
   adapter.mount(stage);
   const sameNode=stage.querySelector('[data-select-scene-entity="'+id+'"]')===original;
   const focusAfterMount=document.activeElement===original;
   const next=adapter.getFinishes().find(f=>f.id!==adapter.getState().finishId);
   if(!next)throw new Error("A second published finish is required");
   adapter.setGlobalFinish(next.id);
   const replacement=stage.querySelector('[data-select-scene-entity="'+id+'"]');
   const focusAfterUpdate=document.activeElement===replacement;
   outside.focus();
   const previous=adapter.getFinishes().find(f=>f.id!==next.id);
   adapter.setGlobalFinish(previous.id);
   const externalFocus=document.activeElement===outside;
   stage.querySelector('[data-select-scene-entity="'+id+'"]').focus();
   const base=stage.querySelector('img.scene-layer');
   base.dispatchEvent(new Event('error'));
   const focusAfterFailure=document.activeElement===stage;
   const hiddenAfterFailure=stage.querySelector('.scene-hotspots').hidden && stage.tabIndex===-1;
   outside.focus();
   base.dispatchEvent(new Event('error'));
   return {sameNode,focusAfterMount,focusAfterUpdate,externalFocus,focusAfterFailure,hiddenAfterFailure,
    externalFocusAfterFailure:document.activeElement===outside};
  }finally{adapter.unmount();stage.remove();outside.remove();}
 });
 assert.deepEqual(result,{sameNode:true,focusAfterMount:true,focusAfterUpdate:true,externalFocus:true,
  focusAfterFailure:true,hiddenAfterFailure:true,externalFocusAfterFailure:true},
  "scene mount and finish updates preserve keyboard focus without stealing external focus");
}

async function assertComposition(page,width){
 const layout=await page.evaluate(()=>{
  const root=document.querySelector("#viewerLayout"),rect=root.getBoundingClientRect();
  const blocks=Array.from(root.children).map(node=>{
   const css=getComputedStyle(node),box=node.getBoundingClientRect();
   return {id:node.id,area:css.gridRowStart,inside:box.width>0&&box.height>0&&box.left>=rect.left-1&&box.right<=rect.right+1};
  });
  const stage=root.querySelector(".view-stage"),nav=root.querySelector(".mobile-view-nav");
  return {blocks,display:getComputedStyle(root).display,stageDisplay:getComputedStyle(stage).display,
   stageOverflow:getComputedStyle(stage).overflowX,navDisplay:getComputedStyle(nav).display,
   panels:stage.querySelectorAll(".technical-view").length,dots:nav.querySelectorAll("button").length,
   currentPanels:stage.querySelectorAll('.technical-view.is-current[aria-current="true"]').length,
   currentDots:nav.querySelectorAll('button[aria-current="true"]').length,
   counter:root.querySelector(".view-counter").textContent,
   selectedHotspots:root.querySelectorAll('#sceneStage [data-select-scene-entity][aria-pressed="true"]').length};
 });
 assert.equal(layout.display,"grid","Viewer owns a responsive four-block layout");
 assert.deepEqual(layout.blocks,["overview","scene","views","details"].map(id=>({id:"block-"+id,area:id,inside:true})),
  "each renderer has one named, bounded CSS grid area in canonical order");
 assert.equal(layout.stageDisplay,width<=700?"flex":"grid","technical views switch from pagination to grid");
 assert.equal(layout.navDisplay,width<=700?"flex":"none","mobile dots appear only in the paginated presentation");
 if(width<=700)assert.equal(layout.stageOverflow,"auto","technical views scroll locally rather than overflowing the page");
 assert.ok(layout.panels>=3,"the published module has a real technical-view family");
 assert.equal(layout.dots,layout.panels,"each technical view has one navigation control");
 assert.equal(layout.currentPanels,1);assert.equal(layout.currentDots,1);
 assert.equal(layout.counter,"1 / "+layout.panels);
 assert.equal(layout.selectedHotspots,1,"scene selection is unique");
}
async function assertMobileIndicatorContrast(page,theme){
 const samples=await page.locator(".mobile-view-nav button").evaluateAll(elements=>elements.map(element=>({
  indicator:getComputedStyle(element).backgroundColor,
  surface:getComputedStyle(element.closest(".viewer-block")).backgroundColor,
  current:element.getAttribute("aria-current")==="true"
 })));
 function luminance(color){
  const match=color.match(/^rgba?\(([^)]+)\)$/);
  assert.ok(match,"indicator contrast requires resolved RGB colors: "+color);
  const values=match[1].split(",").map(Number);
  assert.ok(values.length===3||values[3]===1,"indicator and surface must be opaque");
  const [r,g,b]=values.slice(0,3).map(value=>{
   const channel=value/255;
   return channel<=0.04045?channel/12.92:((channel+0.055)/1.055)**2.4;
  });
  return 0.2126*r+0.7152*g+0.0722*b;
 }
 assert.ok(samples.length>=3&&samples.filter(sample=>sample.current).length===1);
 for(const sample of samples){
  const a=luminance(sample.indicator),b=luminance(sample.surface);
  const ratio=(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
  assert.ok(ratio>=3,theme+" mobile view indicator contrast "+ratio.toFixed(2));
 }
}

async function assertMobileNavigation(page,fixture){
 const panels=page.locator("#block-views .technical-view"),dots=page.locator(".mobile-view-nav button"),counter=page.locator(".view-counter");
 const count=await panels.count();
 const indicatorColors=await dots.evaluateAll(elements=>elements.map(element=>{
  const probe=document.createElement("span");
  probe.style.color=element.getAttribute("aria-current")==="true"?"var(--public-accent)":"var(--public-muted)";
  element.parentElement.appendChild(probe);
  const result={actual:getComputedStyle(element).backgroundColor,expected:getComputedStyle(probe).color};
  probe.remove();return result;
 }));
 assert.ok(indicatorColors.length>=3&&indicatorColors.every(color=>color.actual===color.expected),
  "Viewer view indicators use the active or muted theme token");
 async function assertView(index,behavior){
  assert.equal(await panels.nth(index).getAttribute("aria-current"),"true");
  assert.equal(await dots.nth(index).getAttribute("aria-current"),"true");
  assert.equal(await page.locator('.technical-view[aria-current="true"]').count(),1);
  assert.equal(await counter.textContent(),(index+1)+" / "+count);
  assert.deepEqual(await page.evaluate(()=>window.__viewerViewScrolls.at(-1)),{behavior,current:true},
   "scrollIntoView honors the motion preference for the selected technical view");
 }
 const frameDuration=await page.locator("#sceneStage .selection-frame").evaluate(node=>getComputedStyle(node).transitionDuration);
 assert.ok(frameDuration.split(",").every(value=>{
  const duration=parseFloat(value);return Number.isFinite(duration)&&(value.trim().endsWith("ms")?duration:duration*1000)<=1;
 }),"reduced motion removes the scene selection transition");
 await page.locator("[data-view-next]").press("Enter");
 await assertView(1,"auto");
 await page.emulateMedia({reducedMotion:"no-preference"});
 await page.locator("[data-view-previous]").press("Enter");
 await assertView(0,"smooth");
 await page.emulateMedia({reducedMotion:"reduce"});
 await dots.nth(2).press("Enter");
 await assertView(2,"auto");
 // Native touch/trackpad scrolling must update the same accessible state as the buttons.
 const stage=page.locator(".view-stage");
 await stage.evaluate(node=>node.scrollTo({left:0,behavior:"instant"}));
 await page.waitForFunction(()=>document.querySelector(".view-counter").textContent.startsWith("1 /"));
 assert.equal(await dots.nth(0).getAttribute("aria-current"),"true","manual scroll updates current view");
 await stage.evaluate(node=>node.scrollTo({left:node.children[1].offsetLeft-node.children[0].offsetLeft,behavior:"instant"}));
 await page.waitForFunction(()=>document.querySelector(".view-counter").textContent.startsWith("2 /"));
 assert.equal(await panels.nth(1).getAttribute("aria-current"),"true","manual scroll updates the current panel");
 assert.equal(await dots.nth(1).getAttribute("aria-current"),"true","manual scroll updates the current indicator");
 const next=fixture.modules.find(module=>module.id==="module-02");
 assert.ok(next);
 await page.locator('#sceneStage [data-select-scene-entity="module-02"]').press("Enter");
 assert.equal(await page.locator(".overview-title").textContent(),next.title);
 assert.equal(await page.locator(".dimension-pill").textContent(),next.dimensionLabel);
 assert.equal(await panels.nth(0).getAttribute("aria-current"),"true","module change resets the technical view");
 assert.equal(await dots.nth(0).getAttribute("aria-current"),"true");
 assert.equal(await counter.textContent(),"1 / "+await panels.count());
}
async function assertPublishedVisibilityStates(browser){
 const selectedId="module-03";
 const authored={...base.objects[selectedId],title:"Viewer authored selection fixture",description:"Published overview fixture",
  benefits:["Published benefit fixture"],components:["Published component fixture"],requirements:["Published requirement fixture"]};
 const singleVisible=project({...base,objects:{...base.objects,[selectedId]:authored},viewerPricePublication:{enabled:true},
  initialState:{...base.initialState,viewerEntities:Object.fromEntries(ids.map(id=>[id,id===selectedId]))}},catalog,scene);
 const noneVisible=project({...base,initialState:{...base.initialState,viewerEntities:Object.fromEntries(ids.map(id=>[id,false]))}},catalog,scene);
 for(const [label,fixture,route] of [["data-selected",singleVisible,"/viewer/"],["all-hidden",noneVisible,"/viewer/?module=module-01"]]){
  const context=await browser.newContext({viewport:{width:390,height:820},deviceScaleFactor:1,locale:"pt-BR",colorScheme:"light",reducedMotion:"reduce"});
  try{
   await context.route("**/api/public-modules",request=>request.fulfill({status:200,contentType:"application/json",body:JSON.stringify(fixture)}));
   const page=await context.newPage(),errors=[],apiRequests=[];
   page.on("pageerror",error=>errors.push(error.message));
   page.on("request",request=>{const url=new URL(request.url());if(url.pathname.startsWith("/api/"))apiRequests.push(url.pathname);});
   const response=await page.goto(venue+route,{waitUntil:"domcontentloaded",timeout:30000});
   assert.equal(response?.status(),200);
   if(label==="data-selected"){
    const expected=fixture.modules.find(module=>module.id===selectedId);
    assert.ok(expected&&expected.basePriceCents>0,"non-vacuous authorized price fixture");
    await page.locator(".overview-title").waitFor({state:"visible",timeout:12000});
    await assertComposition(page,390);
    assert.equal(await page.locator(".overview-title").textContent(),authored.title);
    assert.equal(await page.locator(".overview-summary").textContent(),authored.description);
    assert.deepEqual(await page.locator(".overview-highlights li").allTextContents(),authored.benefits);
    assert.deepEqual(await page.locator(".detail-panel--components .detail-row span").allTextContents(),authored.components);
    assert.deepEqual(await page.locator(".detail-panel--requirements .detail-row span").allTextContents(),authored.requirements);
    assert.equal(await page.locator(".dimension-pill").textContent(),expected.dimensionLabel);
    assert.equal(await page.locator(".overview-base-price__amount").textContent(),new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(expected.basePriceCents/100));
    assert.equal(await page.locator('#sceneStage [aria-pressed="true"]').getAttribute("data-select-scene-entity"),selectedId,
     "without a deep link only the visible published module may be selected");
    assert.ok((await page.locator("#sceneSelection").textContent()).includes(authored.title));
    assert.equal(await page.locator('#sceneStage [data-select-scene-entity]:not([hidden])').count(),1);
    assert.equal(await page.locator('#sceneStage [data-select-scene-entity][hidden]').count(),ids.length-1);
   }else{
    const empty=page.locator("#viewerLayout .viewer-empty-state");
    await empty.waitFor({state:"visible",timeout:12000});
    assert.equal(await empty.getAttribute("role"),"status","a valid empty publication is not an error");
    assert.equal(await empty.textContent(),"Nenhum módulo está visível no viewer neste momento.");
    assert.equal(await page.locator("#viewerLayout .viewer-block, #viewerLayout [role='alert'], #viewerLayout .overview-base-price, #viewerLayout [data-select-scene-entity]").count(),0,
     "an all-hidden public state renders no module, price or scene controls even with a deep link");
   }
   assert.deepEqual(apiRequests,["/api/public-modules"],"Viewer does not request private configuration");
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 }
 return 2;
}

if(process.env.PUBLISH_REVIEW==="true")await mkdir("artifacts/viewer-base-price",{recursive:true});
let total=0;
let consumerScenarios=0;
let hiddenDeepLinkScenarios=0;
let unpublishedDeepLinkScenarios=0;
let publicFailureScenarios=0;
let mobileNavigationScenarios=0;
let visibilityStateScenarios=0;
let historyScenarios=0;
for(const [name,engine] of [["chromium",chromium],["webkit",webkit]]){
 const browser=await engine.launch({headless:true});
 const reviewEnabled=process.env.PUBLISH_REVIEW==="true";
 const reviewDir="artifacts/viewer-base-price/"+name;
 if(reviewEnabled)await mkdir(reviewDir,{recursive:true});
 const captureReview=createVisualReview(browser,reviewDir,reviewEnabled,"synthetic public Viewer projection");
 try{
  const fallbackContext=await browser.newContext();
  try{
   await fallbackContext.route("**/api/public-modules",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(on)}));
   await fallbackContext.route("**/"+scene.baseAsset,route=>route.abort());
   const fallbackPage=await fallbackContext.newPage();
   await fallbackPage.goto(venue+"/viewer/",{waitUntil:"domcontentloaded"});
   await fallbackPage.locator("#sceneStage .scene-image-fallback").waitFor({state:"visible",timeout:12000});
   assert.equal(await fallbackPage.locator("#sceneStage").getAttribute("tabindex"),"-1","unavailable scene is outside tab navigation");
   const external=await fallbackPage.evaluate(async projection=>{
    const adapter=window.CASA_PUBLIC_SCENE_ADAPTERS.create({publicState:projection.publicState,publicModules:projection.modules});
    const stage=document.createElement("div");stage.className=document.querySelector("#sceneStage").className;document.body.append(stage);
    try{
     adapter.mount(stage);
     const deadline=Date.now()+12000;
     while(stage.dataset.sceneImageUnavailable!=="true"&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,30));
     const next=projection.modules[1].id,selected=adapter.select(next);
     return {unavailable:stage.dataset.sceneImageUnavailable,selected,id:adapter.getSelection().moduleId,next,frameHidden:stage.querySelector(".selection-frame").hidden};
    }finally{adapter.unmount();stage.remove();}
   },on);
   assert.equal(external.unavailable,"true");
   assert.equal(external.selected,true);
   assert.equal(external.id,external.next,"external selection remains available");
   assert.equal(external.frameHidden,true,"external selection cannot uncover the frame");
   const before=await fallbackPage.locator("#sceneSelection").innerText();
   for(const focusStage of [false,true]){
    const prevented=await fallbackPage.evaluate(focusStage=>{
     document.activeElement?.blur();
     const stage=document.querySelector("#sceneStage");
     if(focusStage)stage.focus();
     const event=new KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true,cancelable:true});
     (focusStage?stage:document.body).dispatchEvent(event);
     return event.defaultPrevented;
    },focusStage);
    assert.equal(prevented,false,"unavailable scene does not capture navigation keys");
    assert.equal(await fallbackPage.locator("#sceneSelection").innerText(),before,"unavailable scene cannot change selection");
   }
  }finally{await fallbackContext.close();}
  historyScenarios+=await assertPublicHistoryRestoration(browser,venue,on,off);
  for(const width of [320,390,1366])for(const theme of ["light","dark"])for(const [permission,fixture] of [["on",on],["off",off]]){
   const context=await browser.newContext({viewport:{width,height:820},deviceScaleFactor:1,locale:"pt-BR",colorScheme:theme,reducedMotion:"reduce"});
   await context.addInitScript(x=>localStorage.setItem("casa-ui-theme-mode-v1",x),theme);
   if(width===390&&theme==="light"&&permission==="on"){
    await context.addInitScript(()=>{
     const original=Element.prototype.scrollIntoView;
     window.__viewerViewScrolls=[];
     Element.prototype.scrollIntoView=function(options){
      if(this.classList.contains("technical-view"))window.__viewerViewScrolls.push({behavior:options?.behavior,current:this.classList.contains("is-current")});
      return original.call(this,options);
     };
    });
   }
   await context.route("**/api/public-modules",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(fixture)}));
   const page=await context.newPage(),errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   const response=await page.goto(venue+"/viewer/?module=module-01",{waitUntil:"domcontentloaded",timeout:30000});
   assert.equal(response?.status(),200);
   await page.locator(".overview-title").waitFor({state:"visible",timeout:12000});
   await assertComposition(page,width);
   if(width===390&&permission==="on")await assertMobileIndicatorContrast(page,theme);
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
    assert.equal(await page.locator(".block-overview[aria-live], .block-overview[role=status]").count(),0,"the full overview must not be announced");
    assert.ok((await page.locator("#sceneSelection").innerText()).includes(nextPublished.title),"caption follows the selected module without a duplicate live announcement");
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
   if(reviewEnabled&&width===390)await captureReview(page,`viewer-${width}-${theme}-${permission}.png`,"Published module overview, price "+permission,{selector:".block-overview",engine:name});
   if(width===390&&theme==="light"&&permission==="on"){
    await assertSceneFocusLifecycle(page);
    await assertMobileNavigation(page,fixture);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false,"horizontal overflow after navigation");
    assert.deepEqual(errors,[]);
    mobileNavigationScenarios++;
   }
   await context.close();total++;
  }
  visibilityStateScenarios+=await assertPublishedVisibilityStates(browser);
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
  const hiddenPrice=JSON.parse(JSON.stringify(on));
  hiddenPrice.publicState.viewerEntities[hiddenPrice.modules[0].id]=false;
  hiddenPrice.modules[0].description="PRIVATE_FIXTURE_SECRET";
  publicFailureScenarios+=await assertPublicDataFailure(browser,{
   label:"Hidden module cannot carry a price",status:200,contentType:"application/json",
   body:JSON.stringify(hiddenPrice),sentinel:"PRIVATE_FIXTURE_SECRET"
  });
  const invalidTextureSize=JSON.parse(JSON.stringify(on));
  invalidTextureSize.publicState.availableFinishes[0].textureSize="PRIVATE_FIXTURE_SECRET";
  publicFailureScenarios+=await assertPublicDataFailure(browser,{
   label:"Invalid authored texture size",status:200,contentType:"application/json",
   body:JSON.stringify(invalidTextureSize),sentinel:"PRIVATE_FIXTURE_SECRET"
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
console.log("VIEWER_PUBLIC_FAILURE_RESULT",JSON.stringify({passed:publicFailureScenarios,expected:16}));
assert.equal(publicFailureScenarios,16,"Chromium and WebKit must fail closed for HTTP errors and invalid public DTO contracts");

console.log("VIEWER_COMPONENT_COMPOSITION_RESULT",JSON.stringify({composition:total,expectedComposition:24,mobileNavigation:mobileNavigationScenarios,expectedMobileNavigation:2,visibilityStates:visibilityStateScenarios,expectedVisibilityStates:4}));
assert.equal(mobileNavigationScenarios,2,"both engines exercise keyboard pagination, reduced motion and module reset");
assert.equal(visibilityStateScenarios,4,"both engines prove data-derived initial selection and the valid all-hidden state");

console.log("VIEWER_PUBLIC_HISTORY_RESULT",JSON.stringify({passed:historyScenarios,expected:2}));
assert.equal(historyScenarios,2,"both engines revalidate public data after a persisted page restoration");
