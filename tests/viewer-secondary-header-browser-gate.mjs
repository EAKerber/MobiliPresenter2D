import assert from "node:assert/strict";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {createRequire} from "node:module";
import { chromium, webkit } from "playwright";

const require=createRequire(import.meta.url);
const {project}=require("../app/core/public-module-projection.js");
const catalog=require("../app/data/catalog-data.js");
const scene=require("../app/data/scene-data.js");
const ORIGIN="http://127.0.0.1:8123", artifact="artifacts/viewer-secondary-header";
const publishReview=process.env.PUBLISH_REVIEW==="true";
const widths=[320,390,486,768,1366],themes=["light","dark"];
await mkdir(artifact,{recursive:true});
const results=[];
const moduleIds=catalog.modules.map(module=>module.entityId);
const finishes=catalog.options.finishes;
const published={
 schemaVersion:"ConfiguratorAdministration2D 5.0",revision:1,
 pricing:{internal:"must-not-leak"},
 stages:[{id:"modules-test",kind:"modules",enabled:true,groups:[{sections:[{itemIds:moduleIds}]}]}],
 objects:Object.fromEntries(catalog.modules.map(module=>[module.entityId,{
   title:module.title,description:"",benefits:[...module.benefits],
   components:[...module.components],requirements:[...module.requirements]
 }])),
 finishes:finishes.map(finish=>({id:finish.id,enabled:finish.status==="published",scope:"global"})),
 materialGroups:[{id:"fronts-all",materialIds:finishes.map(finish=>finish.id)}],
 materials:finishes.map(finish=>({id:finish.id,label:finish.publicLabel,kind:"texture",
   color:finish.color,textureAsset:finish.textureAsset,textureSize:finish.textureSize})),
 initialState:{entities:Object.fromEntries(moduleIds.map(id=>[id,true])),finishId:"base-light"}
};
const viewerFixture=project(published,catalog,scene);
for(const engine of [chromium,webkit]){
 const browser=await engine.launch({headless:true});
 try{
  // A failed publication must remain closed until a fresh, valid response.
  const recoveryContext=await browser.newContext({reducedMotion:"reduce"});
  try{
   const page=await recoveryContext.newPage();
   let attempts=0,release;
   const firstResponse=new Promise(resolve=>{release=resolve});
   await page.route("**/api/public-modules",async route=>{
    attempts++;
    if(attempts===1)await firstResponse;
    return route.fulfill(attempts<3
      ? {status:503,contentType:"application/json",body:'{"error":"private detail"}'}
      : {status:200,contentType:"application/json",body:JSON.stringify(viewerFixture)});
   });
   await page.goto(ORIGIN+"/viewer/",{waitUntil:"domcontentloaded"});
   await page.getByRole("status").filter({hasText:"Carregando informações publicadas"}).waitFor();
   release();
   await page.getByRole("alert").filter({hasText:"Informações temporariamente indisponíveis"}).waitFor();
   assert.equal(await page.locator("#block-overview").count(),0);
   const retry=page.getByRole("button",{name:"Tentar novamente"});
   await retry.click();
   await retry.waitFor();
   await page.waitForFunction(()=>document.activeElement?.classList.contains("viewer-retry"));
   assert.equal(await page.locator("#block-overview").count(),0);
   await retry.press("Enter");
   await page.locator("#block-overview h2").waitFor();
   await page.waitForFunction(()=>document.activeElement?.matches("#block-overview h2"));
   assert.equal(attempts,3);
   assert.equal(await page.getByRole("alert").count(),0);
  }finally{await recoveryContext.close()}
  // A user may move away while a retry is pending. Recovery must not steal focus.
  for(const outcome of ["success","failure"]){
   const context=await browser.newContext({reducedMotion:"reduce"});
   let release;
   const pending=new Promise(resolve=>{release=resolve});
   try{
    const page=await context.newPage(),errors=[];
    let attempts=0;
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/api/public-modules",async route=>{
     attempts++;
     if(attempts===1)return route.fulfill({status:503,contentType:"application/json",body:'{"error":"private detail"}'});
     await pending;
     return route.fulfill(outcome==="success"
      ? {status:200,contentType:"application/json",body:JSON.stringify(viewerFixture)}
      : {status:503,contentType:"application/json",body:'{"error":"private detail"}'});
    });
    await page.goto(ORIGIN+"/viewer/",{waitUntil:"domcontentloaded"});
    const alert=page.locator("#viewerLayout").getByRole("alert");
    await alert.waitFor();
    const retry=page.getByRole("button",{name:"Tentar novamente"});
    await retry.click();
    await page.locator("#viewerLayout").getByRole("status").filter({hasText:"Carregando informações publicadas"}).waitFor();
    await page.waitForFunction(()=>document.activeElement?.matches("#viewerLayout [role=status]"));
    const brand=page.locator(".viewer-brand");
    await brand.focus();
    release();
    if(outcome==="success"){
     await page.locator("#block-overview h2").waitFor();
     assert.equal(await alert.count(),0);
    }else{
     await alert.waitFor();
     assert.equal(await alert.textContent(),"Informações temporariamente indisponíveis. Tente novamente mais tarde.");
     assert.equal(await page.getByRole("button",{name:"Tentar novamente"}).count(),1);
    }
    assert.equal(await brand.evaluate(node=>document.activeElement===node),true,
     "a pending retry must preserve focus moved to the header: "+outcome);
    assert.equal(attempts,2);
    assert.deepEqual(errors,[]);
   }finally{release();await context.close();}
  }
  for(const width of widths)for(const theme of themes){
   const context=await browser.newContext({viewport:{width,height:844},colorScheme:theme,
     reducedMotion:"reduce",deviceScaleFactor:1,locale:"pt-BR"});
   await context.addInitScript(mode=>{localStorage.setItem("casa-ui-theme-mode-v1",mode);},theme);
   const page=await context.newPage(),errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   await page.route("**/api/public-modules",route=>route.fulfill({
     status:200,contentType:"application/json",body:JSON.stringify(viewerFixture)
   }));
   const r=await page.goto(ORIGIN+"/viewer/?module="+encodeURIComponent(moduleIds[1]),{waitUntil:"domcontentloaded",timeout:30000});
   assert.equal(r?.status(),200);
   await page.waitForSelector("[data-ui-theme-toggle]");
   await page.locator("#block-details .detail-grid h3").nth(1).waitFor({state:"visible",timeout:12000});
   await page.evaluate(async()=>{await document.fonts?.ready;});
   const detailHeadingState=await page.evaluate(()=>({
     rendered:[...document.querySelectorAll("#block-details .detail-grid h3")].map(node=>node.textContent),
     expected:window.CASA_UI_COPY.viewer.detailHeadings
   }));
   assert.deepEqual(detailHeadingState.rendered,[detailHeadingState.expected.components,detailHeadingState.expected.requirements],
     "Viewer detail headings follow the shared catalog in stable order");
   const fixedCopy=await page.evaluate(()=>({
     copy:window.CASA_UI_COPY.viewer,
     viewsTitle:document.querySelector("#block-views .block-heading h2").textContent,
     viewsDescription:document.querySelector("#block-views .block-heading p").textContent,
     detailsTitle:document.querySelector("#block-details .block-heading h2").textContent,
     detailsDescription:document.querySelector("#block-details .block-heading p").textContent,
     technicalTitles:[...document.querySelectorAll("#block-views .technical-view h3")].map(node=>node.textContent)
   }));
   assert.equal(fixedCopy.viewsTitle,fixedCopy.copy.sections.viewsTitle);
   assert.equal(fixedCopy.viewsDescription,fixedCopy.copy.sections.viewsDescription);
   assert.equal(fixedCopy.detailsTitle,fixedCopy.copy.sections.detailsTitle);
   assert.equal(fixedCopy.detailsDescription,fixedCopy.copy.sections.detailsDescription);
   assert.ok(fixedCopy.technicalTitles.length>0 && fixedCopy.technicalTitles.every(title=>
     [fixedCopy.copy.technical.focus,fixedCopy.copy.technical.front,fixedCopy.copy.technical.side,
       fixedCopy.copy.technical.internal,fixedCopy.copy.technical.isometric].includes(title)),"technical views use fixed catalog labels");
   const drawingLabels=await page.locator("#block-views .technical-view svg[aria-label]").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("aria-label")));
   assert.ok(drawingLabels.some(label=>/^(Vista frontal|Vista lateral|Projeção isométrica orientativa): .* milímetros/.test(label)),
     "the Viewer renders a shared technical drawing with its accessible dimensions");
   const initial=await page.evaluate(()=>{
     const rect=sel=>{
       const r=document.querySelector(sel).getBoundingClientRect();
       return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};
     };
     return {
       header:rect(".viewer-header"),
       logo:rect(".viewer-brand__logo"),
       back:rect(".viewer-header .back-link"),
       theme:rect(".viewer-header [data-ui-theme-toggle]"),
       toggle:rect(".viewer-header #menuToggle"),
       rootScrollWidth:document.documentElement.scrollWidth,
       themeMode:document.documentElement.dataset.themeMode,
       themeResolved:document.documentElement.dataset.theme,
       navHref:[...document.querySelectorAll("#primaryNav a")].map(a=>a.getAttribute("href")),
       navCurrent:[...document.querySelectorAll("#primaryNav [aria-current=page]")].length,
       themeInHeader:document.querySelector(".viewer-header").contains(document.querySelector("[data-ui-theme-toggle]")),
       themeContextRows:document.querySelectorAll(".ui-theme-context-row").length,
       headerElements:document.querySelectorAll(".viewer-header").length,
       menuButtons:document.querySelectorAll("#menuToggle").length,
       menuScripts:[...document.scripts].filter(s=>s.src.includes("header-menu.js")).length,
     };
   });
   assert.equal(initial.themeMode,theme);
   assert.equal(initial.themeResolved,theme);
   assert.equal(initial.themeInHeader,true);
   assert.equal(initial.themeContextRows,0);
   assert.equal(initial.headerElements,1);
   assert.equal(initial.menuButtons,1);
   assert.equal(initial.menuScripts,1);
   assert.equal(initial.navCurrent,0,"Viewer is not the active Ambientes page");
   assert.deepEqual(initial.navHref,["/#ambientes","/how-it-works/","/about/","https://wa.me/"]);
   // NAV-005 correction approved by user: logo LEFT; return, theme and hamburger RIGHT.
   assert.equal(await page.locator(".viewer-header__actions > a.back-link").count(),1,
     "contextual return must be in right-side action cluster");
   assert.equal(await page.locator(".viewer-header__context > a.back-link").count(),0,
     "contextual return must not remain next to the brand");
   assert.equal(await page.locator(".viewer-header__actions > .back-link + [data-ui-theme-toggle]").count(),1,
     "return must immediately precede theme selector");
   assert.equal(await page.locator(".viewer-header__actions > [data-ui-theme-toggle] + #menuToggle").count(),1,
     "theme must immediately precede hamburger");
   assert.ok(initial.logo.left<initial.back.left,"brand must stay at left");
   assert.ok(initial.back.left>=initial.logo.right-1,"right-side return must not overlap brand");
   assert.ok(initial.back.right<=initial.theme.left+1,"contextual return must precede theme");
   assert.ok(initial.theme.right<=initial.toggle.left+1,"theme must precede hamburger");
   assert.ok(initial.toggle.right<=width+1,"hamburger must remain inside viewport");
   assert.ok(initial.rootScrollWidth<=width+1,"no horizontal overflow");
   assert.ok(initial.header.height<=94,"header should remain on a single row");
   if(width===320)assert.ok(initial.logo.width>=84,"brand cannot shrink beyond the 30% compact floor");
   const toggle=page.locator("#menuToggle"),nav=page.locator("#primaryNav");
   assert.equal(await toggle.getAttribute("aria-expanded"),"false");
   assert.equal(await nav.isVisible(),false);
   const closed=await page.locator(".viewer-header").screenshot({animations:"disabled"});
   await toggle.click();
   assert.equal(await toggle.getAttribute("aria-expanded"),"true");
   const navState=await page.evaluate(()=>{
     const el=document.querySelector("#primaryNav"),css=getComputedStyle(el),r=el.getBoundingClientRect();
     return {body:document.body.className,display:css.display,visibility:css.visibility,
       opacity:css.opacity,pointerEvents:css.pointerEvents,rect:{x:r.x,y:r.y,width:r.width,height:r.height},
       parent:el.parentElement?.className};
   });
   console.log("VIEWER_NAV005_OPEN_STATE "+JSON.stringify({engine:engine.name(),width,theme,...navState}));
   await page.waitForTimeout(300);
   const settled=await page.evaluate(()=>{
     const nav=document.querySelector("#primaryNav"),parent=nav.parentElement,css=getComputedStyle(nav);
     const pc=getComputedStyle(parent),root=getComputedStyle(document.querySelector(".viewer-header"));
     return {nav:{display:css.display,visibility:css.visibility,opacity:css.opacity,pointerEvents:css.pointerEvents},
       parent:{display:pc.display,visibility:pc.visibility,opacity:pc.opacity},header:{visibility:root.visibility,opacity:root.opacity},
       body:document.body.className,cssRules:[...document.styleSheets].map(sheet=>sheet.href)};
   });
   console.log("VIEWER_NAV005_SETTLED_STATE "+JSON.stringify({engine:engine.name(),width,theme,...settled}));
   assert.equal(await nav.isVisible(),true,"menu must be visible when settled: "+JSON.stringify(settled));
   const open=await page.locator(".viewer-header").screenshot({animations:"disabled"});
   await page.keyboard.press("Escape");
   assert.equal(await toggle.getAttribute("aria-expanded"),"false");
   await toggle.click();
   assert.equal(await toggle.getAttribute("aria-expanded"),"true");
   await page.locator("main").dispatchEvent("pointerdown");
   assert.equal(await toggle.getAttribute("aria-expanded"),"false");
   await toggle.click();
   const about=page.locator('#primaryNav a[href="/about/"]');
   await about.evaluate(el=>el.addEventListener("click",e=>e.preventDefault(),{once:true}));
   await about.click();
   assert.equal(await toggle.getAttribute("aria-expanded"),"false");
   const themeButton=page.locator(".viewer-header [data-ui-theme-toggle]");
   await themeButton.click();
   assert.notEqual(await page.locator("html").getAttribute("data-theme-mode"),theme);
   const viewPanels=page.locator("#block-views .technical-view");
   const viewDots=page.locator("#block-views .mobile-view-nav button");
   const viewCounter=page.locator("#block-views .view-counter");
   assert.ok(await viewPanels.count()>=3,"the keyboard fixture contains the published technical-view family");
   assert.equal(await viewPanels.nth(0).getAttribute("aria-current"),"true");
   const firstCounter=await viewCounter.textContent();
   const nextView=page.locator("[data-view-next]");
   await nextView.focus();
   await page.keyboard.press("Space");
   assert.equal(await viewPanels.nth(1).getAttribute("aria-current"),"true",
     "Space advances the technical view from the focused native Next button");
   assert.equal(await viewDots.nth(1).getAttribute("aria-current"),"true",
     "keyboard navigation updates the current view dot");
   assert.notEqual(await viewCounter.textContent(),firstCounter,
     "keyboard navigation updates the visible view counter");
   const counterAfterNext=await viewCounter.textContent();
   const previousView=page.locator("[data-view-previous]");
   await previousView.focus();
   await page.keyboard.press("Enter");
   assert.equal(await viewPanels.nth(0).getAttribute("aria-current"),"true",
     "Enter returns to the first technical view from the focused Previous button");
   assert.equal(await viewDots.nth(0).getAttribute("aria-current"),"true");
   assert.equal(await viewCounter.textContent(),firstCounter,
     "returning by keyboard restores the initial counter");
   const viewDotNavigationVisible=await viewDots.first().isVisible();
   if(viewDotNavigationVisible){
    await viewDots.nth(2).focus();
    await page.keyboard.press("Enter");
    assert.equal(await viewPanels.nth(2).getAttribute("aria-current"),"true",
      "Enter selects a technical view from the focused native view dot");
    assert.equal(await viewDots.nth(2).getAttribute("aria-current"),"true");
    assert.notEqual(await viewCounter.textContent(),counterAfterNext,
      "selecting a later view updates the visible counter");
   }
   assert.deepEqual(errors,[]);
   const scenario={engine:engine.name(),width,theme,nav:true,secondary:true,themeInside:true,detailHeadings:true,
     singleRow:true,keyboard:true,viewKeyboard:true,viewDotNavigationVisible,outsideClick:true,errors:0};
   results.push(scenario);
   if(publishReview&&(width===320||width===1366)){
     await writeFile(artifact+"/"+engine.name()+"-"+width+"-"+theme+"-closed.png",closed);
     await writeFile(artifact+"/"+engine.name()+"-"+width+"-"+theme+"-open.png",open);
   }
   console.log("VIEWER_NAV005_SECONDARY_PASS "+JSON.stringify(scenario));
   await context.close();
  }
  const fallbackContext=await browser.newContext({viewport:{width:390,height:844}});
  try{
   const page=await fallbackContext.newPage(),errors=[];
   const fallbackFixture=structuredClone(viewerFixture);
   fallbackFixture.modules.find(module=>module.id===moduleIds[1]).title="Módulo $& $1";
   page.on("pageerror",error=>errors.push(error.message));
   await page.route("**/core/ui-copy.js*",route=>route.abort());
   const catalogSource=await readFile("app/data/catalog-data.js","utf8");
   const catalogMarker='entityId: "module-02", referenceLabel: "Módulo 02", category: "Inferior"';
   assert.ok(catalogSource.includes(catalogMarker),"fixture locates the Viewer category in the physical catalog");
   await page.route("**/data/catalog-data.js*",route=>route.fulfill({status:200,contentType:"text/javascript",body:
     catalogSource.replace(catalogMarker,()=>catalogMarker.replace('category: "Inferior"',()=> 'category: "Linha {number} $&"'))}));
   await page.route("**/api/public-modules",route=>route.fulfill({
     status:200,contentType:"application/json",body:JSON.stringify(fallbackFixture)
   }));
   await page.goto(ORIGIN+"/viewer/?module="+encodeURIComponent(moduleIds[1]),{waitUntil:"domcontentloaded"});
   await page.locator("#block-details .detail-grid h3").nth(1).waitFor({state:"visible",timeout:12000});
   assert.deepEqual(await page.locator("#block-details .detail-grid h3").allTextContents(),["Componentes","Requisitos"],
     "Viewer retains both detail headings if the catalog fails to load");
   assert.equal(await page.locator("#block-views .block-heading h2").textContent(),"Vistas técnicas");
   assert.equal(await page.locator("#block-details .block-heading h2").textContent(),"Detalhes do módulo");
   assert.equal(await page.locator("#block-views .technical-view h3").first().textContent(),"Detalhe do módulo");
   assert.equal(await page.locator("#block-views .technical-view--focus svg").getAttribute("aria-label"),"Recorte isolado de Módulo $& $1",
     "template expansion preserves literal replacement characters in published product titles");
   assert.ok((await page.locator("#sceneSelection").textContent()).endsWith("Módulo $& $1"),
     "scene selection preserves literal replacement characters in published product titles");
   assert.match(await page.locator(".module-kicker").textContent(),/^Linha \{number\} \$& · Módulo /,
     "overview leaves placeholder-like text in authored category intact");
   const internalLabel=await page.evaluate(()=>window.CASA_PUBLIC_TECHNICAL_VIEWS.render({
     dimensions:{width:100},internalLayout:[{label:"Nicho {size} $&",spanMm:100}]
   },"internal").querySelector("svg").getAttribute("aria-label"));
   assert.equal(internalLabel,"Vista interna frontal com segmentos confirmados: Nicho {size} $&, 100 milímetros.",
     "technical segment labels remain literal when they resemble another placeholder");
   assert.deepEqual(errors,[],"catalog failure must not interrupt Viewer startup");
  }finally{await fallbackContext.close();}
  const sceneContext=await browser.newContext({viewport:{width:1366,height:900},reducedMotion:"reduce"});
  try{
   const page=await sceneContext.newPage(),errors=[];
   page.on("pageerror",error=>errors.push(error.message));
   const hiddenFixture=structuredClone(viewerFixture);
   hiddenFixture.publicState.viewerEntities[moduleIds[1]]=false;
   await page.route("**/api/public-modules",route=>route.fulfill({
     status:200,contentType:"application/json",body:JSON.stringify(hiddenFixture)
   }));
   await page.goto(ORIGIN+"/viewer/",{waitUntil:"domcontentloaded"});
   const stage=page.locator("#sceneStage"),first=stage.locator(`[data-select-scene-entity="${moduleIds[0]}"]`),
     hidden=stage.locator(`[data-select-scene-entity="${moduleIds[1]}"]`),
     next=stage.locator(`[data-select-scene-entity="${moduleIds[2]}"]`);
   await first.waitFor({state:"visible",timeout:12000});
   assert.equal(await first.getAttribute("aria-pressed"),"true","initial public selection is reflected in the scene");
   assert.equal(await hidden.isHidden(),true,"an unpublished module hotspot is hidden");
   assert.equal(await hidden.isDisabled(),true,"an unpublished module hotspot is disabled");
   assert.equal(await hidden.getAttribute("tabindex"),"-1","an unpublished module cannot be tabbed to");
   assert.equal(await hidden.getAttribute("aria-disabled"),"true");
   const hiddenLayer=stage.locator(`.layer-group[data-entity-id="${moduleIds[1]}"]`);
   assert.equal(await hiddenLayer.getAttribute("aria-hidden"),"true","hidden hotspot and layer agree");
   assert.equal(await hiddenLayer.evaluate(node=>node.classList.contains("is-hidden")),true);
   await first.focus();
   await page.keyboard.press("ArrowRight");
   assert.equal(await next.getAttribute("aria-pressed"),"true","keyboard selection skips hidden modules");
   assert.equal(await first.getAttribute("aria-pressed"),"false");
   assert.equal(await next.evaluate(node=>node===document.activeElement),true,"selection moves focus to the visible hotspot");
   await page.keyboard.press("2");
   assert.equal(await next.getAttribute("aria-pressed"),"true","numeric shortcut cannot select hidden modules");
   const lifecycle=await page.evaluate(({modules,publicState})=>{
     const original=document.addEventListener, originalRemove=document.removeEventListener;
     const activeBindings=new Set();
     let keyBindings=0,adapter,target;
     document.addEventListener=function(type,...args){
       if(type==="keydown"){keyBindings++;activeBindings.add(args[0]);}
       return original.call(this,type,...args);
     };
     document.removeEventListener=function(type,...args){
       if(type==="keydown")activeBindings.delete(args[0]);
       return originalRemove.call(this,type,...args);
     };
     try{
       adapter=window.CASA_PUBLIC_SCENE_ADAPTERS.create({publicModules:modules,publicState});
       target=document.createElement("div"); target.id="sceneLifecycleProbe";
       document.body.append(target);
       adapter.mount(target);
       adapter.mount(target);
       let otherTargetRejected=false;
       try{adapter.mount(document.createElement("div"));}catch(error){otherTargetRejected=true;}
       const finish=adapter.getFinishes().find(entry=>entry.id!==adapter.getState().finishId);
       if(!finish)throw Error("fixture needs a second permitted finish");
       const beforeLayer=target.querySelector('.layer-group[data-entity-id="module-01"] .finish-layer');
       if(!beforeLayer)throw Error("fixture needs the real masked finish layer");
       const before={maskAsset:beforeLayer.dataset.maskAsset,mask:beforeLayer.style.getPropertyValue("--mask-image"),
         color:beforeLayer.style.backgroundColor,image:beforeLayer.style.backgroundImage};
       const finishAccepted=adapter.setGlobalFinish(finish.id);
       const afterLayer=target.querySelector('.layer-group[data-entity-id="module-01"] .finish-layer');
       const after={maskAsset:afterLayer?.dataset.maskAsset,mask:afterLayer?.style.getPropertyValue("--mask-image"),
         color:afterLayer?.style.backgroundColor,image:afterLayer?.style.backgroundImage};
       const rejected=adapter.setGlobalFinish("not-published");
       const result={keyBindings,otherTargetRejected,finishAccepted,finishId:adapter.getState().finishId,
         expectedFinish:finish.id,selected:adapter.getState().selectedEntityId,
         pressed:target.querySelector('[aria-pressed="true"]')?.dataset.entityId,
         frameHidden:target.querySelector(".selection-frame")?.hidden,before,after,rejected,texture:finish.textureAsset};
       adapter.unmount();
       const afterUnmount=activeBindings.size;
       const cleared=target.childElementCount===0&&!target.hasAttribute("aria-label")&&!target.dataset.keyboardGlobal;
       target.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true}));
       const detachedSelection=adapter.getState().selectedEntityId;
       adapter.mount(target);
       const afterRemount=activeBindings.size;
       target.focus();
       target.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true}));
       const remountedSelection=adapter.getState().selectedEntityId;
       adapter.unmount();adapter.unmount();
       return {...result,afterUnmount,cleared,detachedSelection,afterRemount,remountedSelection,
         afterFinalUnmount:activeBindings.size,totalBindings:keyBindings};
     }finally{
       adapter?.unmount();target?.remove();
       document.addEventListener=original;document.removeEventListener=originalRemove;
     }
   },{modules:hiddenFixture.modules,publicState:hiddenFixture.publicState});
   assert.equal(lifecycle.keyBindings,1,"same-target remount and finish rerender bind one keyboard listener");
   assert.equal(lifecycle.afterUnmount,0,"unmount removes the scene keyboard listener");
   assert.equal(lifecycle.cleared,true,"unmount clears the scene DOM and ownership attributes");
   assert.equal(lifecycle.detachedSelection,lifecycle.selected,"unmounted scene ignores keyboard events");
   assert.equal(lifecycle.afterRemount,1,"remount installs one fresh keyboard listener");
   assert.notEqual(lifecycle.remountedSelection,lifecycle.selected,"remounted scene accepts keyboard selection");
   assert.equal(lifecycle.totalBindings,2,"only one listener is added per mounted lifetime");
   assert.equal(lifecycle.afterFinalUnmount,0,"repeated unmount leaves no listener");
   assert.equal(lifecycle.otherTargetRejected,true,"mounting one adapter on a different target is rejected");
   assert.equal(lifecycle.finishAccepted,true);
   assert.equal(lifecycle.finishId,lifecycle.expectedFinish,"allowed finish survives rerender");
   assert.equal(lifecycle.pressed,lifecycle.selected,"selection remains reflected after finish rerender");
   assert.equal(lifecycle.frameHidden,false,"selected frame remains available after finish rerender");
   assert.equal(lifecycle.rejected,false,"a finish outside the public allowlist is rejected");
   assert.ok(lifecycle.before.mask && lifecycle.after.mask,"both real finish layers have masks");
   assert.equal(lifecycle.after.maskAsset,lifecycle.before.maskAsset,"finish change keeps the resolved module mask");
   assert.equal(lifecycle.after.mask,lifecycle.before.mask,"finish change preserves mask data");
   assert.notEqual(lifecycle.after.color,lifecycle.before.color,"allowed finish changes the real layer color");
   assert.ok(lifecycle.after.image.includes(lifecycle.texture),"allowed finish changes the real layer texture");
   const missingMask=await page.evaluate(({modules,publicState,sourceScene})=>{
     const brokenScene=structuredClone(sourceScene);
     brokenScene.entities.find(entity=>entity.id==="module-04").finishMaskVariants[0].maskAsset="assets/kitchen/masks/missing-04-06.png";
     const adapter=window.CASA_PUBLIC_SCENE_ADAPTERS.create({scene:brokenScene,catalog:window.CASA_EM_MODULOS_CATALOG,
       core:window.CasaModulesCore,visibility:window.CasaModulesVisibility,validation:window.CasaModulesValidation,
       publicModules:modules,publicState});
     const target=document.createElement("section");target.id="sceneMissingMaskProbe";document.body.append(target);
     try{
       adapter.mount(target);
       return {fallbackVisible:!target.querySelector(".scene-image-fallback").hidden,
         hotspotsHidden:target.querySelector(".scene-hotspots").hidden,
         frameHidden:target.querySelector(".selection-frame").hidden,
         unavailable:target.dataset.sceneImageUnavailable,
         label:target.getAttribute("aria-label")};
     }finally{adapter.unmount();target.remove();}
   },{modules:hiddenFixture.modules,publicState:hiddenFixture.publicState,sourceScene:scene});
   assert.deepEqual(missingMask,{fallbackVisible:true,hotspotsHidden:true,frameHidden:true,unavailable:"true",
     label:"Cena da cozinha indisponível. A composição completa não pôde ser exibida."},
     "a missing resolved finish mask fails closed instead of applying a finish through a stale mask");
   assert.deepEqual(errors,[]);
  }finally{await sceneContext.close();}
  const missingAssetContext=await browser.newContext({viewport:{width:390,height:844}});
  try{
   const page=await missingAssetContext.newPage(),errors=[];
   page.on("pageerror",error=>errors.push(error.message));
   await page.route("**/api/public-modules",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(viewerFixture)}));
   await page.route("**/"+scene.baseAsset,route=>route.abort());
   await page.goto(ORIGIN+"/viewer/",{waitUntil:"domcontentloaded"});
   const stage=page.locator("#sceneStage"),fallback=stage.locator(".scene-image-fallback");
   await fallback.waitFor({state:"visible",timeout:12000});
   assert.equal(await fallback.getAttribute("role"),"alert");
   assert.equal(await stage.getAttribute("data-scene-image-unavailable"),"true");
   assert.equal(await stage.locator(".scene-hotspots").isHidden(),true,"failed base image covers the interactive scene");
   assert.equal(await stage.locator(".selection-frame").isHidden(),true);
   assert.deepEqual(errors,[]);
  }finally{await missingAssetContext.close();}
 }finally{await browser.close();}
}
await writeFile(artifact+"/report.json",JSON.stringify({schema:"ViewerSecondaryHeaderGate0.1",results},null,2));
console.log("VIEWER_NAV005_RESULT PASS "+results.length+"/20");

