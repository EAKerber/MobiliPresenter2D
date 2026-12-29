// Semantic public navigation test: loopback by default, or one exact hosted preview in explicit WebKit mode.
// Derived from P-COMP-01 behavioral goals without differential snapshots.
// No production request, browser auth, grant, external script, or Netlify deploy.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp, mkdir, rm, writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
const require=createRequire(import.meta.url);
const {chromium,webkit}=require("playwright");

const BASE_URL=new URL(process.env.M2D_PUBLIC_LOOPBACK_URL || "http://127.0.0.1:8123");
const BASE=BASE_URL.origin;
const HOSTED_WEBKIT=process.env.M2D_PUBLIC_HOSTED_WEBKIT==="1";
if(HOSTED_WEBKIT){
  assert.equal(process.env.M2D_PUBLIC_ENGINES,"webkit","hosted preview mode is WebKit-only");
  assert.equal(BASE_URL.protocol,"https:","hosted preview must use HTTPS");
  assert.match(BASE_URL.hostname,/^[a-f0-9]{24}--mobilipresenter2d\.netlify\.app$/,"hosted preview must use one immutable Netlify deploy origin");
  assert.equal(BASE_URL.username+BASE_URL.password+BASE_URL.search+BASE_URL.hash,"","hosted preview URL must not carry credentials or extra state");
}else{
  assert.equal(BASE_URL.protocol,"http:","local mode must use loopback HTTP");
  assert.ok(["127.0.0.1","localhost","[::1]"].includes(BASE_URL.hostname),"local mode is restricted to loopback");
}
const ROUTES=[
  {path:"/",active:"/#ambientes",kind:"primary"},
  {path:"/about/",active:"/about/",kind:"primary"},
  {path:"/how-it-works/",active:"/how-it-works/",kind:"primary"},
  {path:"/viewer/",active:null,kind:"viewer"}
];
const WIDTHS=[390,768,1366],NAV005_HOW_WIDTHS=[275,288,290,291,320,321,486,900,901],THEMES=["light","dark"];
const NAV005_PUBLIC_NARROW_WIDTHS=[275,288,290,291,320];
const widthsFor=path=>path==="/viewer/"?WIDTHS:
  [...new Set([...WIDTHS,...(path==="/how-it-works/"?NAV005_HOW_WIDTHS:NAV005_PUBLIC_NARROW_WIDTHS)])];
const AVAILABLE_ENGINES=[["chromium",chromium],["webkit",webkit]];
const requestedEngines=(process.env.M2D_PUBLIC_ENGINES||"chromium,webkit").split(",").map(x=>x.trim()).filter(Boolean);
assert.ok(requestedEngines.length>0&&requestedEngines.every(name=>AVAILABLE_ENGINES.some(([available])=>available===name)),
  "M2D_PUBLIC_ENGINES must select chromium and/or webkit");
const ENGINES=AVAILABLE_ENGINES.filter(([name])=>requestedEngines.includes(name));
const chromiumExecutable=process.env.M2D_PUBLIC_CHROMIUM_EXECUTABLE;
let passed=0;

// Keep announcements scoped to the changed title or disclosure state.
async function verifyPublicDisclosureFeedback(browser,engineName){
  if(HOSTED_WEBKIT)return;
  const context=await browser.newContext({viewport:{width:1366,height:900},locale:"pt-BR",reducedMotion:"reduce"});
  await context.route("**/*",route=>new URL(route.request().url()).origin===BASE
    ? route.continue() : route.abort("blockedbyclient"));
  try{
    const page=await context.newPage();
    assert.equal((await page.goto(BASE+"/",{waitUntil:"domcontentloaded"}))?.status(),200);
    const feature=page.locator("#environmentFeature"),title=feature.locator("#featureTitle");
    await title.waitFor({state:"visible"});
    assert.equal(await feature.getAttribute("aria-live"),null);
    assert.equal(await title.getAttribute("aria-live"),"polite");
    assert.equal(await feature.locator("[aria-live]").count(),1);
    const candidate=page.locator("#environmentTrack .environment[aria-pressed=false]").first();
    const id=await candidate.getAttribute("data-environment-id");
    const card=page.locator(`#environmentTrack [data-environment-id="${id}"]`);
    const label=await card.locator("strong").textContent();
    await card.click();
    await page.waitForFunction(expected=>document.querySelector("#featureTitle")?.textContent===expected,label);
    assert.equal(await card.getAttribute("aria-pressed"),"true");
    assert.equal(await feature.locator("#featureDescription").getAttribute("aria-live"),null);
    assert.equal((await page.goto(BASE+"/how-it-works/",{waitUntil:"domcontentloaded"}))?.status(),200);
    const cards=page.locator("button[data-economy]"),panel=page.locator("#economyDetail");
    assert.equal(await cards.count(),6);
    assert.equal(await panel.getAttribute("aria-live"),null);
    for(const index of [0,1]){
      const button=cards.nth(index);
      await button.focus();await button.press("Enter");
      assert.equal(await button.getAttribute("aria-expanded"),"true",engineName+" disclosure expanded");
      assert.equal(await button.getAttribute("aria-controls"),"economyDetail");
      assert.equal(await panel.isVisible(),true);
      assert.ok((await panel.locator("p").textContent()).trim());
    }
    assert.equal(await cards.nth(0).getAttribute("aria-expanded"),"false");
    await cards.nth(1).press("Space");
    assert.equal(await cards.nth(1).getAttribute("aria-expanded"),"false");
    assert.equal(await panel.isVisible(),false);
  }finally{await context.close();}
}

// Verify the shared fullscreen control in the real public shells without loading third-party video.
async function verifyPublicVideoFullscreen(browser,engineName){
  if(HOSTED_WEBKIT)return;
  const context=await browser.newContext({viewport:{width:1366,height:900},locale:"pt-BR"});
  await context.route("**/*",route=>new URL(route.request().url()).origin===BASE
    ? route.continue() : route.abort("blockedbyclient"));
  try{
    const page=await context.newPage();
    for(const [path,target] of [["/",".hero-phone-player"],["/how-it-works/",".video-embed"]]){
      const response=await page.goto(BASE+path,{waitUntil:"domcontentloaded"});
      assert.equal(response?.status(),200,engineName+" "+path);
      const open=page.getByRole("button",{name:"Abrir vídeo em tela cheia",exact:true});
      await open.waitFor({state:"visible",timeout:15000});
      assert.equal(await open.getAttribute("aria-pressed"),"false");
      const supported=await page.evaluate(()=>Boolean(document.fullscreenEnabled||document.webkitFullscreenEnabled));
      if(!supported){
        assert.notEqual(engineName,"chromium",path+" Chromium fullscreen must be available");
        continue;
      }
      await open.focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(selector=>{
        const active=document.fullscreenElement||document.webkitFullscreenElement;
        return active===document.querySelector(selector);
      },target,{timeout:8000});
      const close=page.getByRole("button",{name:"Sair da tela cheia",exact:true});
      assert.equal(await close.getAttribute("aria-pressed"),"true",path+" exit state");
      assert.equal(await close.isVisible(),true,path+" exit remains visible in fullscreen");
      assert.equal(await close.evaluate((button,selector)=>document.querySelector(selector).contains(button),target),true);
      await close.focus();
      await page.keyboard.press("Space");
      await page.waitForFunction(()=>!(document.fullscreenElement||document.webkitFullscreenElement));
      assert.equal(await open.getAttribute("aria-pressed"),"false",path+" exit resets state");
      await open.click();
      await page.waitForFunction(()=>Boolean(document.fullscreenElement||document.webkitFullscreenElement));
      await page.evaluate(()=>document.exitFullscreen?document.exitFullscreen():document.webkitExitFullscreen());
      await open.waitFor({state:"visible"});
      assert.equal(await open.getAttribute("aria-pressed"),"false",path+" external exit synchronizes");
    }
  }finally{await context.close();}
}

// Public navigation CTAs share typography and alignment while retaining their
// own size, color and destination. Editing and scene controls remain separate.
async function verifyPublicCtaFamily(page,width,id){
  const controls=await page.locator("a.header-cta, a.button").evaluateAll(items=>items.map(el=>{
    const style=getComputedStyle(el);
    return {href:el.getAttribute("href"),variant:el.className,role:el.getAttribute("role"),
      display:style.display,align:style.alignItems,weight:style.fontWeight,inNav:!!el.closest("nav"),
      decoration:style.textDecorationLine,transform:style.textTransform,
      padding:style.padding,radius:style.borderRadius,color:style.color};
  }));
  assert.ok(controls.some(c=>c.variant==="header-cta"&&c.href?.startsWith("https://")),id+" contact link");
  assert.ok(controls.some(c=>c.variant.split(" ").includes("button")),id+" page navigation CTA");
  for(const c of controls){
    assert.ok(c.href&&c.role!=="button",id+" CTA retains link semantics");
    assert.ok(["header-cta","button button-dark","button button-copper"].includes(c.variant),id+" explicit CTA variant");
    if(c.display==="none")continue;
    assert.ok(["inline-flex","flex"].includes(c.display),id+" CTA display");
    assert.equal(c.align,"center",id+" CTA alignment");
    assert.equal(c.weight,c.inNav?"750":"800",id+" CTA weight");
    assert.equal(c.decoration,"none",id+" CTA decoration");
    assert.equal(c.transform,"uppercase",id+" CTA typography");
    assert.ok(c.padding&&c.radius&&c.color,id+" variant presentation");
  }
  const link=page.locator("a.button").filter({visible:true}).first();
  await page.keyboard.press("Tab");
  await link.focus();
  assert.equal(await link.evaluate(el=>el.matches(":focus-visible")),true,id+" keyboard focus");
  const href=await link.evaluate(el=>el.href);
  assert.equal(new URL(href).origin,new URL(page.url()).origin,id+" local navigation");
  await page.keyboard.press("Enter");
  await page.waitForURL(href,{timeout:10000});
}

// The Landing keeps two distinct benefit compositions. Verify their authored
// order, semantic markup, assets and responsive layout without a universal registry.
async function verifyLandingBenefits(page,width,id){
  const result=await page.evaluate(async()=>{
    const mini=[...document.querySelectorAll("#miniBenefits .mini-benefit")];
    const strip=[...document.querySelectorAll("#benefits .benefit-item")];
    const copy=window.CASA_UI_COPY.home.benefits.mini;
    const data=window.CASA_PUBLIC_LANDING.benefits;
    const inspect=async nodes=>Promise.all(nodes.map(async node=>{
      const image=node.querySelector("img"),label=node.lastElementChild;
      if(!image||!label)throw new Error("Incomplete benefit");
      await image.decode();
      return {label:label.textContent,tag:label.tagName,icon:image.getAttribute("src"),
        alt:image.alt,loaded:image.naturalWidth>0};
    }));
    return {mini:await inspect(mini),strip:await inspect(strip),
      expectedMini:[copy.modular,copy.inteligente,copy.paraSuaVida],
      expectedStrip:data.map(item=>({label:item.label,icon:item.icon})),
      columns:getComputedStyle(document.querySelector("#benefits")).gridTemplateColumns.split(" ").length,
      experimentalScripts:[...document.scripts].filter(script=>/page-composition|benefit-strip/.test(script.src)).length};
  });
  // The carousel's editorial labels have one catalog owner. Check the rendered
  // card names and descriptions without relying on the navigation data as oracle.
  const cards=await page.evaluate(()=>{
    const copy=window.CASA_UI_COPY.home.environments.items;
    return [...document.querySelectorAll("#environmentTrack [data-environment-id]")].map(card=>({
      id:card.dataset.environmentId,
      actual:[card.querySelector("strong")?.textContent,card.querySelector("span")?.textContent],
      expected:[copy[card.dataset.environmentId]?.name,copy[card.dataset.environmentId]?.description]
    }));
  });
  assert.equal(cards.length,5,id+" five catalog-backed environment cards");
  for(const card of cards){
    assert.ok(card.expected.every(value=>typeof value==="string"&&value.length>0),id+" copy exists for "+card.id);
    assert.deepEqual(card.actual,card.expected,id+" catalog copy for "+card.id);
  }
  const labels=await page.evaluate(()=>Object.values(window.CASA_UI_COPY.home.environments.benefitLabels));
  assert.deepEqual(result.strip.map(item=>item.label),labels,id+" canonical benefit labels");
  assert.deepEqual(result.mini.map(item=>item.label),result.expectedMini,id+" compact benefit order");
  assert.deepEqual(result.mini.map(item=>item.icon),["modular","inteligente","para-sua-vida"]
    .map(icon=>"/landing/assets/icons/ui/gold/"+icon+".svg"),id+" compact icons");
  assert.deepEqual(result.strip.map(({label,icon})=>({label,icon})),result.expectedStrip,id+" strip source and order");
  assert.equal(result.mini.length,3);
  assert.equal(result.strip.length,4);
  assert.ok(result.mini.every(item=>item.tag==="STRONG"&&item.alt===""&&item.loaded));
  assert.ok(result.strip.every(item=>item.tag==="SPAN"&&item.alt===""&&item.loaded));
  assert.equal(result.columns,width<=900?2:4,id+" responsive strip columns");
  assert.equal(result.experimentalScripts,0,id+" experimental framework stays out of runtime");
}

// Exercise the existing carousel controller with deliberately reordered image work.
// Run once per engine/target, alongside the existing mobile pagination check.
async function verifyCarouselOrdering(page,id){
  let releaseSlow;
  const slowRelease=new Promise(resolve=>{releaseSlow=resolve;});
  const slowPath="/landing/assets/icons/large/escritorio.webp";
  const failedPath="/landing/assets/icons/large/lavanderia.webp";
  const matches=(request,pathname)=>new URL(request.url()).pathname===pathname;
  await page.route("**"+slowPath,async route=>{
    await slowRelease;
    try { await route.abort("failed"); }
    catch(error){ if(!page.isClosed()) throw error; }
  });
  await page.route("**"+failedPath,route=>route.abort("failed"));
  await page.evaluate(()=>{
    const original=HTMLImageElement.prototype.decode;
    const pending=Object.create(null);
    window.__m2dCmp012={original,pending};
    HTMLImageElement.prototype.decode=function(){
      const pathname=new URL(this.src,location.href).pathname;
      const match=this.id==="featureImage"&&
        /^\/landing\/assets\/icons\/large\/(sala|quarto)\.webp$/.exec(pathname);
      if(!match) return original?original.call(this):Promise.resolve();
      return new Promise((resolve,reject)=>{pending[match[1]]={resolve,reject};});
    };
  });
  const select=environment=>page.locator('[data-environment-id="'+environment+'"]').evaluate(card=>card.click());
  const waitDecode=environment=>page.waitForFunction(name=>Boolean(window.__m2dCmp012.pending[name]),environment,{timeout:8000});
  const settle=(environment,failed=false)=>page.evaluate(({environment,failed})=>{
    const pending=window.__m2dCmp012.pending;
    const job=pending[environment];
    if(!job) throw new Error("Missing controlled decode: "+environment);
    delete pending[environment];
    if(failed) job.reject(new Error("Controlled decode failure"));
    else job.resolve();
  },{environment,failed});
  const waitTitle=title=>page.waitForFunction(name=>{
    const feature=document.querySelector("#environmentFeature");
    return document.querySelector("#featureTitle").textContent===name&&!feature.hasAttribute("aria-busy");
  },title,{timeout:8000});
  const flush=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const state=()=>page.evaluate(()=>{
    const feature=document.querySelector("#environmentFeature");
    const image=document.querySelector("#featureImage");
    const action=document.querySelector("#featureAction");
    return {title:document.querySelector("#featureTitle").textContent,
      selected:[...document.querySelectorAll('#environmentTrack [aria-pressed="true"]')].map(card=>card.dataset.environmentId),
      busy:feature.getAttribute("aria-busy"),imageHidden:image.hidden,alt:image.alt,
      fallbackHidden:document.querySelector("#featureImageFallback").hidden,
      error:feature.classList.contains("has-image-error"),actionHidden:action.hidden,
      href:action.getAttribute("href"),availabilityHidden:document.querySelector("#featureAvailability").hidden};
  });
  const assertAvailable=async label=>{
    const s=await state();
    assert.equal(s.title,"Cozinha",label);
    assert.deepEqual(s.selected,["cozinha"],label);
    assert.equal(s.busy,null,label);
    assert.equal(s.imageHidden,false,label);
    assert.equal(s.fallbackHidden,true,label);
    assert.equal(s.error,false,label);
    assert.equal(s.actionHidden,false,label);
    assert.equal(s.href,"/viewer/",label);
    assert.equal(s.availabilityHidden,true,label);
  };
  try{
    await waitTitle("Cozinha");
    await select("sala"); await waitDecode("sala");
    await select("quarto"); await waitDecode("quarto");
    const loading=await state();
    assert.deepEqual(loading.selected,["quarto"],id+" latest card owns selection");
    assert.equal(loading.busy,"true",id+" feature remains busy while decoding");
    assert.equal(loading.title,"Cozinha",id+" content remains synchronized until commit");
    await settle("quarto"); await waitTitle("Quarto");
    const latest=await state();
    assert.equal(latest.alt,"Quarto modular",id+" latest image commits");
    assert.equal(latest.actionHidden,true,id+" unavailable destination hides the CTA");
    assert.equal(latest.href,null,id+" unavailable destination clears the old link");
    assert.equal(latest.availabilityHidden,false,id+" unavailable state is shown");
    await settle("sala",true); await flush();
    assert.deepEqual(await state(),latest,id+" stale rejected decode cannot overwrite the latest selection");

    // A current decode failure must show the fallback and remain retryable.
    await select("sala"); await waitDecode("sala");
    await settle("sala",true); await waitTitle("Sala");
    const decodeFailure=await state();
    assert.deepEqual(decodeFailure.selected,["sala"],id+" failed decode keeps the selected card");
    assert.equal(decodeFailure.imageHidden,true,id+" failed decode hides the image");
    assert.equal(decodeFailure.fallbackHidden,false,id+" failed decode shows the fallback");
    assert.equal(decodeFailure.error,true,id+" failed decode marks the feature");
    await select("cozinha"); await waitTitle("Cozinha");
    await assertAvailable(id+" selection recovers after decode failure");

    const requested=page.waitForRequest(request=>matches(request,slowPath),{timeout:8000});
    await select("escritorio"); await requested;
    await select("cozinha"); await waitTitle("Cozinha");
    const failed=page.waitForEvent("requestfailed",{predicate:request=>matches(request,slowPath),timeout:8000});
    releaseSlow(); await failed; await flush();
    await assertAvailable(id+" stale image failure cannot replace the current CTA");

    await select("lavanderia"); await waitTitle("Lavanderia");
    const fallback=await state();
    assert.deepEqual(fallback.selected,["lavanderia"],id+" failed image keeps the selected card");
    assert.equal(fallback.imageHidden,true,id+" failed image is hidden");
    assert.equal(fallback.fallbackHidden,false,id+" latest image failure shows the fallback");
    assert.equal(fallback.error,true,id+" failure is reflected in the feature state");
    assert.equal(fallback.actionHidden,true,id+" failed unavailable destination has no CTA");
    assert.equal(fallback.href,null,id+" failure clears the previous link");
    assert.equal(fallback.availabilityHidden,false,id+" availability remains explicit");
    await select("cozinha"); await waitTitle("Cozinha");
    await assertAvailable(id+" a later selection recovers from the fallback");
  } finally {
    releaseSlow();
    if(!page.isClosed()) await page.evaluate(()=>{
      const control=window.__m2dCmp012;
      if(!control) return;
      for(const job of Object.values(control.pending)) job.resolve();
      HTMLImageElement.prototype.decode=control.original;
      delete window.__m2dCmp012;
    });
  }
}


// Spatial hover and selection effects must honor the user's motion preference.
async function verifyLandingReducedMotion(page,id){
  const previous=await page.evaluate(()=>matchMedia("(prefers-reduced-motion: reduce)").matches);
  await page.emulateMedia({reducedMotion:"reduce"});
  try{
    const environment=page.locator("#environmentTrack .environment").first();
    await environment.hover();
    assert.equal(await environment.evaluate(el=>getComputedStyle(el).transform),"none",
      id+" environment hover has no spatial movement");
    const states=await page.evaluate(()=>{
      const selected=document.querySelector(".environment.is-selected");
      const feature=document.querySelector(".environment-feature");
      if(!selected||!feature) throw new Error("Missing landing motion targets");
      selected.classList.add("wave");feature.classList.add("is-changing");
      const result=[getComputedStyle(selected).transform,getComputedStyle(selected).animationName,
        getComputedStyle(feature).transform];
      selected.classList.remove("wave");feature.classList.remove("is-changing");
      return result;
    });
    assert.deepEqual(states,["none","none","none"],id+" selection and feature avoid spatial movement");
    await page.locator(".hero-phone-poster").hover();
    const scale=await page.locator(".hero-phone-poster__play").evaluate(el=>{
      const matrix=new DOMMatrix(getComputedStyle(el).transform);
      return [matrix.a,matrix.d];
    });
    assert.deepEqual(scale,[1,1],id+" play hover does not scale");
  }finally{await page.emulateMedia({reducedMotion:previous?"reduce":"no-preference"});}
}

// The landing hint owns its startup timeout and repeating timer. Exercise both
// interaction orders using the browser clock without waiting for real timers.
async function verifyLandingHintLifecycle(browser,engineName){
  if(HOSTED_WEBKIT)return;
  for(const stopReason of ["early-interaction","interaction","pagehide"]){
    const interactBeforeStart=stopReason==="early-interaction";
    const context=await browser.newContext({viewport:{width:390,height:844},
      reducedMotion:"no-preference",serviceWorkers:"block"});
    try{
      await context.route("**/*",route=>{
        const url=new URL(route.request().url());
        return url.protocol==="data:"||url.origin===BASE_URL.origin
          ?route.continue():route.abort("blockedbyclient");
      });
      const page=await context.newPage();
      await page.clock.install({time:new Date("2026-01-01T00:00:00Z")});
      await page.clock.pauseAt(new Date("2026-01-01T00:00:01Z"));
      const response=await page.goto(BASE+"/",{waitUntil:"domcontentloaded"});
      assert.equal(response?.status(),200,engineName+" landing loads");
      await page.evaluate(()=>{
        const set=window.setInterval.bind(window),clear=window.clearInterval.bind(window);
        const active=new Set();
        window.__hintIntervals=active;
        window.setInterval=(callback,delay,...args)=>{
          const id=set(callback,delay,...args);
          if(delay===10000)active.add(id);
          return id;
        };
        window.clearInterval=id=>{active.delete(id);clear(id);};
      });
      if(interactBeforeStart)
        await page.evaluate(()=>document.dispatchEvent(new Event("pointerdown",{bubbles:true})));
      await page.clock.runFor(800);
      assert.equal(await page.evaluate(()=>window.__hintIntervals.size),interactBeforeStart?0:1,
        engineName+" hint timer respects interaction before startup");
      await page.evaluate(reason=>reason==="pagehide"?window.dispatchEvent(new Event("pagehide")):document.dispatchEvent(new Event("pointerdown",{bubbles:true})),stopReason);
      assert.equal(await page.evaluate(()=>window.__hintIntervals.size),0,
        engineName+" "+stopReason+" stops the running hint timer");
      await page.emulateMedia({reducedMotion:"reduce"});
      const motion=await page.evaluate(()=>{
        const viewport=document.querySelector("#environmentWindow");
        const calls=[]; viewport.scrollTo=options=>calls.push(options.behavior);
        document.querySelector("#nextPage").click();
        document.querySelector("#previousPage").click();
        return calls;
      });
      assert.deepEqual(motion,["auto","auto"],engineName+" carousel respects reduced motion");

      const card=page.locator(".environment").first();
      await card.hover({force:true});
      assert.equal(await card.evaluate(el=>getComputedStyle(el).transform),"none",
        engineName+" reduced motion keeps environment hover and selection in place");
      const heroAction=page.locator(".hero-copy .button").first();
      await heroAction.hover({force:true});
      assert.equal(await heroAction.evaluate(el=>getComputedStyle(el).transform),"none",
        engineName+" reduced motion keeps the hero action in place");
    }finally{await context.close();}
  }
}

// Static public content remains usable without scripts. Private routes only
// expose their shell and explain the interactive requirement in this local check.
async function verifyScriptFreeComposition(browser,engineName){
  if(HOSTED_WEBKIT)return;
  const context=await browser.newContext({javaScriptEnabled:false,viewport:{width:1366,height:900}});
  await context.route("**/*",route=>{
    const url=new URL(route.request().url());
    return url.origin===BASE ? route.continue() : route.abort("blockedbyclient");
  });
  try{
    const page=await context.newPage();
    for(const path of ["/","/about/","/how-it-works/"]){
      const response=await page.goto(BASE+path,{waitUntil:"domcontentloaded"});
      assert.equal(response?.status(),200,engineName+" "+path+" loads without scripts");
      assert.equal(await page.locator("main h1").isVisible(),true,path+" retains its heading");
      assert.equal(await page.locator("header nav a").count()>0,true,path+" retains static navigation");
    }
    const interactive=[
      ["/viewer/","visualizar os módulos",null],
      ["/config/","usar o Configurador",".workspace"],
      ["/admin.html","acessar o painel administrativo","#loginForm"],
      ["/access/","confirmar este acesso","#accessStatus"],
      ["/access/manage.html","gerenciar os acessos","#loginForm"]
    ];
    for(const [path,copy,hidden] of interactive){
      const response=await page.goto(BASE+path,{waitUntil:"domcontentloaded"});
      assert.equal(response?.status(),200,engineName+" "+path+" shell loads locally");
      const notice=page.locator("noscript p");
      assert.equal(await notice.isVisible(),true,path+" explains the script requirement");
      assert.ok((await notice.textContent()).includes(copy),path+" explains the specific function");
      if(hidden)assert.equal(await page.locator(hidden).isVisible(),false,path+" hides unusable controls");
    }
    console.log("M2D_SCRIPT_FREE_COMPOSITION_PASS "+engineName);
  }finally{await context.close();}
}

// Safari/WebKit can honor a system preference that skips links during Tab navigation.
// Probe a neutral fixture before testing the menu's native keyboard order.
async function supportsNativeLinkTabbing(browser){
  const page=await browser.newPage();
  try{
    await page.setContent('<button id="start">Start</button><a href="#target">Link</a><button>End</button>');
    await page.locator("#start").focus();
    await page.keyboard.press("Tab");
    return await page.locator("a").evaluate(el=>document.activeElement===el);
  }finally{await page.close();}
}

for(const [engineName,engine] of ENGINES){
  const options={headless:true};
  if(engineName==="chromium"&&chromiumExecutable)options.executablePath=chromiumExecutable;
  const browser=await engine.launch(options);
  const nativeLinkTabbing=await supportsNativeLinkTabbing(browser);
  try{
    await verifyScriptFreeComposition(browser,engineName);
    await verifyPublicVideoFullscreen(browser,engineName);
    await verifyPublicDisclosureFeedback(browser,engineName);
    await verifyLandingHintLifecycle(browser,engineName);
    for(const {path,active,kind} of ROUTES){
      for(const width of widthsFor(path))for(const theme of THEMES){
        const id=[engineName,path,width,theme].join("|");
        const firstClickCase=path==="/"&&width===390&&theme==="light";
        const context=await browser.newContext({viewport:{width,height:844},
          reducedMotion:firstClickCase?"no-preference":"reduce",locale:"pt-BR",serviceWorkers:"block"});
        // Allow only the selected loopback fixture or the exact immutable preview origin.
        await context.route("**/*",async route=>{
          const url=new URL(route.request().url());
          if(url.protocol==="data:" || url.origin===BASE_URL.origin)
            await route.continue();
          else await route.abort("blockedbyclient");
        });
        await context.addInitScript(mode=>{
          try { localStorage.setItem("casa-ui-theme-mode-v1",mode); }
          catch { /* Sandboxed third-party iframe has no storage origin. */ }
        },theme);
        const page=await context.newPage(),errors=[];
        page.on("pageerror",e=>errors.push(String(e.message).slice(0,250)));
        try{
          const res=await page.goto(BASE+path,{waitUntil:"domcontentloaded",timeout:25000});
          assert.equal(res?.status(),200,id+" route must load");
          await page.locator("[data-ui-theme-toggle]").first().waitFor({timeout:14000});
          const toggle=page.locator("#menuToggle"),nav=page.locator("#primaryNav");
          assert.equal(await toggle.count(),1,id+" one toggle");
          assert.equal(await page.locator("[data-ui-theme-toggle]").count(),1,id+" one theme control");
          if(firstClickCase){
            // Sample actual hit testing while the splash is still fading.
            // Playwright's auto-wait alone could silently wait until the overlay disappears.
            const duringFade=await page.waitForFunction(()=>{
              const splash=document.querySelector("#introSplash"),menu=document.querySelector("#menuToggle");
              if(!splash||!menu)return false;
              const style=getComputedStyle(splash),opacity=Number(style.opacity);
              if(style.visibility==="hidden"||opacity<=0||opacity>=1)return false;
              const rect=menu.getBoundingClientRect();
              const hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
              return {clickThrough:menu.contains(hit),pointerEvents:style.pointerEvents};
            },null,{timeout:6000});
            assert.deepEqual(await duringFade.jsonValue(),{clickThrough:true,pointerEvents:"none"},
              id+" the fading splash must not intercept a menu click");
            await toggle.click();
            assert.equal(await toggle.getAttribute("aria-expanded"),"true",
              id+" first visible menu click passes through the intro fade");
            await toggle.click();
            assert.equal(await toggle.getAttribute("aria-expanded"),"false",
              id+" menu closes after the first fade click");
          }
          assert.equal(await nav.count(),1,id+" one shared nav");
          assert.equal(await page.locator('script[src*="/landing/header-menu.js"]').count(),1,
            id+" exactly one controller");
          assert.equal(await toggle.getAttribute("aria-expanded"),"false",
            id+" initially closed");
          assert.equal(await toggle.getAttribute("aria-controls"),"primaryNav");
          assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),
            theme,id+" theme");
          const themeName=await page.locator("[data-ui-theme-toggle]").first().getAttribute("aria-label");
          assert.match(themeName||"",/^Tema atual: (Claro|Escuro)\. Ativar (Automático|Claro|Escuro)\.$/,
            id+" icon-only and visible theme control keeps its accessible name");
          const expectedModeLabel={auto:"Auto",light:"Claro",dark:"Escuro"}[theme];
          const visibleModeLabel=()=>page.locator("[data-ui-theme-toggle] .ui-theme-toggle__label-short").textContent()
            .then(text=>text?.trim());
          assert.equal(await visibleModeLabel(),expectedModeLabel,
            id+" visible theme label matches the selected mode");
          // Measure the actual target, not just a min-height declaration in CSS.
          const themeButton=page.locator("[data-ui-theme-toggle]");
          const themeCopy={auto:"Automático",light:"Claro",dark:"Escuro"};
          const nextThemeCopy={auto:"Claro",light:"Escuro",dark:"Automático"};
          const assertThemeAccessibleCopy=async mode=>{
            const current=themeCopy[mode],next=nextThemeCopy[mode];
            assert.equal(await themeButton.getAttribute("aria-label"),
              `Tema atual: ${current}. Ativar ${next}.`,id+` ${mode} theme accessible name`);
            assert.equal(await themeButton.getAttribute("title"),
              `Tema: ${current} (próximo: ${next})`,id+` ${mode} theme title`);
          };
          await assertThemeAccessibleCopy(theme);
          // Stylesheets and fonts can finish at different times on hosted WebKit.
          // Measure the settled layout without changing the geometry contract.
          await page.waitForFunction(() => [...document.querySelectorAll('link[rel="stylesheet"]')]
            .every(link => Boolean(link.sheet)), null, {timeout:10000});
          await page.evaluate(async () => {
            await document.fonts.ready;
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          });
          // The shared control is inserted at DOMContentLoaded while the page
          // stylesheet may still be loading. Wait for its 44px header rule
          // before measuring the rendered hit target; keep the geometry gate.
          await page.waitForFunction(() => {
            const button=document.querySelector("[data-ui-theme-toggle]");
            return Boolean(button && getComputedStyle(button).minHeight === "44px");
          },null,{timeout:10000});
          const themeTarget=await themeButton.boundingBox();
          const measuredThemeTarget=themeTarget
            ? `${themeTarget.width.toFixed(2)}x${themeTarget.height.toFixed(2)} CSS px`
            : "missing";
          assert.ok(themeTarget&&themeTarget.width>=43.5&&themeTarget.height>=43.5,
            id+" shared theme touch target is at least 44 by 44 CSS pixels; measured "+measuredThemeTarget);
          if(width===390&&theme==="dark"){
            await page.emulateMedia({colorScheme:"light"});
            const themeState=()=>page.evaluate(()=>({
              mode:document.documentElement.dataset.themeMode,
              resolved:document.documentElement.dataset.theme,
              saved:localStorage.getItem("casa-ui-theme-mode-v1"),
              brandMatches:[...document.querySelectorAll("header img[data-brand-variant]")].every(
                image=>image.getAttribute("src")===image.getAttribute("data-src-"+document.documentElement.dataset.theme)),
              brandCount:document.querySelectorAll("header img[data-brand-variant]").length
            }));
            await themeButton.focus();
            await page.keyboard.press("Space");
            await page.waitForFunction(()=>document.documentElement.dataset.themeMode==="auto"&&document.documentElement.dataset.theme==="light");
            const autoLight=await themeState();
            assert.deepEqual([autoLight.mode,autoLight.resolved,autoLight.saved],["auto","light","auto"],id+" automatic mode follows light system preference and persists");
            assert.equal(await visibleModeLabel(),"Auto",id+" visible label follows automatic mode when light resolves");
            await assertThemeAccessibleCopy("auto");
            assert.ok(autoLight.brandCount>0&&autoLight.brandMatches,id+" light theme selects its approved logo");
            assert.equal(await themeButton.evaluate(button=>document.activeElement===button),true,id+" keyboard theme activation retains focus");
            await page.emulateMedia({colorScheme:"dark"});
            await page.waitForFunction(()=>document.documentElement.dataset.theme==="dark");
            const autoDark=await themeState();
            assert.deepEqual([autoDark.mode,autoDark.resolved,autoDark.saved],["auto","dark","auto"]);
            assert.equal(await visibleModeLabel(),"Auto",id+" visible label remains automatic when dark resolves");
            await assertThemeAccessibleCopy("auto");
            assert.ok(autoDark.brandMatches,id+" automatic system change also switches the brand");
            await page.keyboard.press("Enter");
            const explicitLight=await themeState();
            assert.deepEqual([explicitLight.mode,explicitLight.resolved,explicitLight.saved],["light","light","light"],id+" explicit light overrides dark system preference");
            assert.equal(await visibleModeLabel(),"Claro",id+" visible label updates to explicit light mode");
            await assertThemeAccessibleCopy("light");
            await page.keyboard.press("Space");
            const explicitDark=await themeState();
            assert.deepEqual([explicitDark.mode,explicitDark.resolved,explicitDark.saved],["dark","dark","dark"],id+" explicit dark restores the original test theme");
            assert.equal(await visibleModeLabel(),"Escuro",id+" visible label updates to explicit dark mode");
            await assertThemeAccessibleCopy("dark");
            assert.ok(explicitDark.brandMatches);
            assert.equal(await themeButton.count(),1,id+" switching theme never duplicates its control");
          }
          assert.deepEqual(await nav.locator("[aria-current='page']").evaluateAll(
            elements=>elements.map(e=>{const u=new URL(e.getAttribute("href"),document.baseURI);return u.pathname+u.hash;})),active?[active]:[],
            id+" active nav must match route (Viewer has none)");
          if(kind==="primary"){
            assert.equal(await page.locator(".site-header").count(),1);
            assert.equal(await page.locator(".site-header--public").count(),1,
              id+" first-level public header has an explicit scope");
            assert.equal(await page.evaluate(()=>document.documentElement.classList.contains("public-page-root")),true,
              id+" public narrow-fit exception is explicitly scoped");
            assert.equal(await page.locator(".viewer-header").count(),0);
            const compact=width<=900;
            if(compact){
              await toggle.click();
              assert.equal(await toggle.getAttribute("aria-expanded"),"true",
                id+" compact menu opens before checking its visible link copy");
            }
            for(const label of ["Ambientes","Como funciona","Quem somos"]){
              const link=nav.getByRole("link",{name:label,exact:true});
              assert.equal(await link.count(),1,id+` one primary navigation link named ${label}`);
              assert.equal(await link.isVisible(),true,id+` primary navigation link ${label} is visibly rendered`);
            }
            if(compact){
              await toggle.click();
              assert.equal(await toggle.getAttribute("aria-expanded"),"false",
                id+" compact menu closes after checking its visible link copy");
            }
            const cta=page.locator(".header-cta");
            assert.equal(await cta.count(),1,id+" one public contact link");
            assert.equal(await cta.getAttribute("aria-label"),"Fale conosco pelo WhatsApp");
            assert.equal(await cta.evaluate(el=>el.parentElement.id),compact?"primaryNav":"",
              id+" contact moves between the compact menu and wide actions");
            if(!compact)assert.equal(await cta.evaluate(el=>el.parentElement.classList.contains("header-actions")),true,
              id+" wide contact stays in the established action group");
            const controlGeometry=await page.evaluate(()=>{
              const theme=document.querySelector("[data-ui-theme-toggle]"),menu=document.querySelector("#menuToggle");
              const themeRect=theme?.getBoundingClientRect(),menuRect=menu?.getBoundingClientRect();
              const headerRect=document.querySelector(".site-header--public")?.getBoundingClientRect();
              return {adjacent:theme?.nextElementSibling===menu,themeRight:themeRect?.right,
                menuLeft:menuRect?.left,menuRight:menuRect?.right,headerRight:headerRect?.right,
                expectedInset:Math.max(24,(innerWidth-1280)/2)};
            });
            assert.equal(controlGeometry.adjacent,true,id+" theme immediately precedes the menu in the DOM");
            if(compact){
              assert.ok(controlGeometry.menuRight<=width+1,id+" menu remains inside the viewport");
              assert.ok(controlGeometry.menuRight>=controlGeometry.headerRight-32,
                id+" menu stays at the far right of the public header");
              assert.ok(controlGeometry.themeRight<=controlGeometry.menuLeft+1,
                id+" theme control stays immediately before the menu");
            }else{
              assert.ok(Math.abs(controlGeometry.headerRight-controlGeometry.themeRight-controlGeometry.expectedInset)<=2,
                id+" wide theme control stays at the established right inset; "+JSON.stringify(controlGeometry));
            }
            const labelVisible=await page.locator("[data-ui-theme-toggle] .ui-theme-toggle__label-short")
              .evaluate(el=>getComputedStyle(el).display!=="none");
            assert.equal(labelVisible,true,id+" public theme label remains visible through the two-row compact fallback");
            if(width<=320){
              const narrow=await page.evaluate(()=>{
                const brand=document.querySelector(".site-header--public .brand").getBoundingClientRect();
                const actions=document.querySelector(".site-header--public .header-actions").getBoundingClientRect();
                const menu=document.querySelector("#menuToggle").getBoundingClientRect();
                const theme=document.querySelector("[data-ui-theme-toggle]").getBoundingClientRect();
                const header=document.querySelector(".site-header--public").getBoundingClientRect();
                return {rootScroll:document.documentElement.scrollWidth,headerHeight:header.height,brandWidth:brand.width,
                  brandBottom:brand.bottom,actionsTop:actions.top,menuRight:menu.right,themeRight:theme.right,
                  headerRight:header.right};
              });
              assert.ok(narrow.rootScroll<=width,id+" narrow public page has no horizontal overflow");
              assert.ok(narrow.brandWidth>=111.5&&narrow.brandWidth<=160,
                id+" narrow logo reduction stays within the approved 30 percent");
              assert.ok(narrow.menuRight<=width&&narrow.menuRight>=narrow.headerRight-32,
                id+" narrow menu remains visible at the header's right edge");
              assert.ok(narrow.themeRight<=narrow.menuRight-40,
                id+" narrow theme control fits before the menu");
              if(width===290){
                assert.ok(narrow.actionsTop>=narrow.brandBottom-1,id+" 290px header wraps into two rows");
                assert.ok(narrow.menuRight<=width,id+" 290px menu target remains fully visible");
              }
              if(width===291)assert.ok(narrow.headerHeight<80,id+" 291px header remains on one row");
            }
            if(path==="/how-it-works/"&&width<=320){
              const hero=await page.evaluate(()=>{
                const copy=document.querySelector(".how-hero-copy"),title=document.querySelector("#heroTitle");
                const copyRect=copy.getBoundingClientRect(),titleRect=title.getBoundingClientRect(),range=document.createRange();
                range.selectNodeContents(title);
                const textRect=range.getBoundingClientRect();
                return {copyWidth:copy.clientWidth,copyScrollWidth:copy.scrollWidth,titleWidth:title.clientWidth,
                  titleScrollWidth:title.scrollWidth,titleLeft:titleRect.left,titleRight:titleRect.right,
                  textLeft:textRect.left,textRight:textRect.right,textTop:textRect.top,textBottom:textRect.bottom,
                  copyLeft:copyRect.left,copyRight:copyRect.right,copyTop:copyRect.top,copyBottom:copyRect.bottom,
                  titleText:title.innerText.trim()};
              });
              assert.ok(hero.titleText.length>0&&hero.titleWidth>0,
                id+" how-it-works title is present and rendered");
              assert.ok(hero.copyScrollWidth<=hero.copyWidth+1&&hero.copyLeft>=-1&&hero.copyRight<=width+1,
                id+" how-it-works hero copy remains inside the viewport");
              assert.ok(hero.titleScrollWidth<=hero.titleWidth+1&&hero.textLeft>=hero.copyLeft-1&&
                hero.textRight<=hero.copyRight+1&&hero.textTop>=hero.copyTop-1&&hero.textBottom<=hero.copyBottom+1,
                id+" how-it-works title text stays visible inside the hero copy");
            }
          }else{
            assert.equal(await page.locator(".site-header").count(),0);
            assert.equal(await page.locator(".viewer-header").count(),1);
            assert.equal(await page.locator(".viewer-header__actions > .back-link + [data-ui-theme-toggle]").count(),1,
              id+" Viewer Ambientes precedes theme");
            assert.equal(await page.locator(".viewer-header__actions > [data-ui-theme-toggle] + #menuToggle").count(),1,
              id+" Viewer theme precedes menu");
          }
          if(await toggle.isVisible()){
            await toggle.focus();
            await page.keyboard.press("Enter");
            assert.equal(await toggle.getAttribute("aria-expanded"),"true",
              id+" Enter must open");
            assert.equal(await nav.isVisible(),true,id+" opened nav must be visible");
            assert.equal(await page.evaluate(()=>document.activeElement===
              document.querySelector("#primaryNav a[href]")),true,
              id+" keyboard activation focuses first link");
            if(kind==="primary"&&width<=900){
              const contact=page.locator("#primaryNav > .header-cta");
              assert.equal(await contact.count(),1,id+" compact menu contains contact");
              assert.equal(await contact.isVisible(),true,id+" open compact menu exposes contact");
              assert.equal(await contact.evaluate(el=>{
                const r=el.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.width>0;
              }),true,id+" contact action fits inside the visible compact menu");
              if(nativeLinkTabbing){
                await page.keyboard.press("Tab");
                await page.keyboard.press("Tab");
                await page.keyboard.press("Tab");
                assert.equal(await contact.evaluate(el=>document.activeElement===el),true,
                  id+" keyboard order reaches contact after public navigation");
              }else{
                // The platform skips ordinary links. Check DOM order and focusability.
                const links=nav.locator("a[href]");
                assert.equal(await links.count(),4,id+" compact links and contact");
                assert.equal(await links.last().evaluate(el=>el.classList.contains("header-cta")),true,
                  id+" contact follows the public links");
                for(const link of await links.all()){
                  assert.equal(await link.evaluate(el=>el.tabIndex>=0),true,id+" link is focusable");
                  await link.focus();
                  assert.equal(await link.evaluate(el=>document.activeElement===el),true,id+" link accepts focus");
                }
              }
            }
            await page.keyboard.press("Escape");
            assert.equal(await toggle.getAttribute("aria-expanded"),"false",
              id+" Escape closes");
            if(kind==="primary") assert.equal(await toggle.getAttribute("aria-label"),"Abrir menu",
              id+" public menu closes with catalog label");
            assert.equal(await toggle.evaluate(e=>document.activeElement===e),true,
              id+" Escape returns focus");
            await toggle.click();
            assert.equal(await toggle.getAttribute("aria-expanded"),"true",
              id+" pointer opens");
            if(kind==="primary") assert.equal(await toggle.getAttribute("aria-label"),"Fechar menu",
              id+" public menu opens with catalog label");
            await page.locator("main").first().dispatchEvent("pointerdown");
            assert.equal(await toggle.getAttribute("aria-expanded"),"false",
              id+" pointer outside closes");
            await toggle.click();
            const first=nav.locator("a[href]").first();
            await first.evaluate(e=>e.addEventListener("click",ev=>ev.preventDefault(),{once:true}));
            await first.click();
            assert.equal(await toggle.getAttribute("aria-expanded"),"false",
              id+" link closes without navigation");
            await toggle.click();
            assert.equal(await toggle.getAttribute("aria-expanded"),"true",
              id+" one controller, not double-initialized");
            await toggle.click();
            assert.equal(await toggle.getAttribute("aria-expanded"),"false",
              id+" pointer closes again");
          }else{
            assert.equal(kind,"primary",id+" Viewer menu must be exposed at every width");
            assert.equal(await nav.isVisible(),true,id+" desktop nav");
          }
          if(engineName==="chromium"&&path==="/how-it-works/"&&width===486&&theme==="light"){
            const contact=page.locator(".header-cta");
            await page.setViewportSize({width:1366,height:844});
            await page.waitForFunction(()=>document.querySelector(".header-cta")?.parentElement?.classList.contains("header-actions"));
            await contact.focus();
            await page.setViewportSize({width:390,height:844});
            await page.waitForFunction(()=>document.querySelector(".header-cta")?.parentElement?.id==="primaryNav");
            assert.equal(await page.locator("#menuToggle").getAttribute("aria-expanded"),"true",
              id+" resizing into compact layout keeps focused contact visible in an open menu");
            assert.equal(await contact.evaluate(el=>document.activeElement===el),true,
              id+" resize preserves focus on the moved contact control");
            await contact.evaluate(el=>el.addEventListener("click",event=>event.preventDefault(),{once:true}));
            await contact.click();
            assert.equal(await page.locator("#menuToggle").getAttribute("aria-expanded"),"false",
              id+" delegated menu click handling closes after the contact is moved");
            await page.locator("#menuToggle").click();
            assert.equal(await page.locator("#menuToggle").getAttribute("aria-expanded"),"true");
            await page.setViewportSize({width:1366,height:844});
            await page.waitForFunction(()=>document.querySelector(".header-cta")?.parentElement?.classList.contains("header-actions"));
            assert.equal(await page.locator("#menuToggle").getAttribute("aria-expanded"),"false",
              id+" resizing to wide layout synchronizes the hidden menu button state");
            assert.equal(await page.evaluate(()=>document.activeElement===document.querySelector("#primaryNav a[href]")),true,
              id+" focus moves from the hidden menu button to visible navigation");
            await page.setViewportSize({width:390,height:844});
            await page.waitForFunction(()=>document.querySelector(".header-cta")?.parentElement?.id==="primaryNav");
            assert.equal(await page.locator("#menuToggle").getAttribute("aria-expanded"),"true",
              id+" resize keeps the focused navigation link visible in the compact menu");
            assert.equal(await page.locator("#primaryNav a[href]").first().evaluate(el=>document.activeElement===el),true,
              id+" resize preserves focus within the shared navigation");
          }
          if(path==="/"&&((width===390&&theme==="dark")||(width===1366&&theme==="light")))
            await verifyLandingBenefits(page,width,id);
          if(path==="/"&&width===390&&theme==="dark"){
            // The editorial carousel owns its own state, independent of the shared header.
            const controls=page.locator("#carouselControls");
            const next=page.locator("#nextPage"),previous=page.locator("#previousPage");
            const dots=page.locator("#pagination .page-dot");
            assert.equal(await controls.isVisible(),true,id+" mobile carousel controls remain visible");
            assert.equal(await dots.count(),2,id+" two authored carousel pages");
            await page.waitForFunction(()=>document.querySelector("#previousPage")?.disabled===true);
            // Scroll snapping can settle on a card instead of the exact
            // maximum offset. Check the page boundary and real card visibility.
            const carouselState=()=>page.evaluate(()=>{
              const viewport=document.querySelector("#environmentWindow");
              const bounds=viewport.getBoundingClientRect();
              const cards=[...viewport.querySelectorAll("[data-environment-id]")];
              const intersects=card=>{const rect=card.getBoundingClientRect();return rect.right>bounds.left+1&&rect.left<bounds.right-1;};
              return {offset:viewport.scrollLeft,extent:viewport.scrollWidth-viewport.clientWidth,
                firstVisible:intersects(cards[0]),lastVisible:intersects(cards[cards.length-1]),
                nextDisabled:document.querySelector("#nextPage").disabled,
                previousDisabled:document.querySelector("#previousPage").disabled};
            });
            const waitCarousel=async destination=>{
              try {
                await page.waitForFunction(destination=>{
                  const viewport=document.querySelector("#environmentWindow");
                  const extent=viewport.scrollWidth-viewport.clientWidth;
                  const cards=viewport.querySelectorAll("[data-environment-id]");
                  const card=destination===1?cards[cards.length-1]:cards[0];
                  const bounds=viewport.getBoundingClientRect(),rect=card.getBoundingClientRect();
                  return extent>0&&rect.right>bounds.left+1&&rect.left<bounds.right-1&&
                    (destination===1?viewport.scrollLeft>=extent/2:viewport.scrollLeft<extent/2)&&
                    document.querySelector(destination===1?"#nextPage":"#previousPage").disabled;
                },destination,{timeout:8000});
              } catch(error) {
                throw new Error(id+" carousel page "+destination+" did not settle: "+JSON.stringify(await carouselState()),{cause:error});
              }
            };
            await next.click();
            await waitCarousel(1);
            const finalScrollExtent=await page.evaluate(()=>{
              const viewport=document.querySelector("#environmentWindow");
              const bounds=viewport.getBoundingClientRect();
              const cards=[...viewport.querySelectorAll("[data-environment-id]")];
              const last=cards[cards.length-1].getBoundingClientRect();
              const lastContentEnd=last.right+viewport.scrollLeft-(bounds.left+viewport.clientLeft);
              return {scrollWidth:viewport.scrollWidth,lastContentEnd,
                trailingBlank:viewport.scrollWidth-lastContentEnd};
            });
            assert.ok(finalScrollExtent.trailingBlank>=-8&&finalScrollExtent.trailingBlank<=8,
              id+" final carousel extent must end at the last card without phantom trailing space: "+
              JSON.stringify(finalScrollExtent));
            assert.deepEqual(await dots.evaluateAll(items=>items.map(dot=>dot.getAttribute("aria-current"))),
              ["false","true"],id+" carousel advances independently of header navigation");
            await previous.click();
            await waitCarousel(0);
            assert.deepEqual(await dots.evaluateAll(items=>items.map(dot=>dot.getAttribute("aria-current"))),
              ["true","false"],id+" carousel returns to the initial page");
            assert.equal(await toggle.getAttribute("aria-expanded"),"false",id+" carousel leaves the public menu closed");
            await verifyCarouselOrdering(page,id);
            await verifyLandingReducedMotion(page,id);
          }
          if(path==="/about/"){
            assert.equal(await page.locator('a.about-skip[href="#main"]').count(),1,
              id+" skip link");
            assert.equal(await page.locator("#main").count(),1,id+" skip target");
          }
          if(path==="/how-it-works/"){
            const cards=page.locator("[data-economy]");
            const detail=page.locator("#economyDetail");
            assert.equal(await cards.count(),6,id+" six economy subjects");
            assert.equal(await page.locator("#economyDetail").count(),1,id+" one shared details panel");
            assert.equal(await detail.isVisible(),false,id+" details start closed");
            await cards.first().click();
            assert.equal(await detail.isVisible(),true,id+" one details panel opens");
            assert.equal(await detail.locator("h3").innerText(),"Compra em escala",
              id+" detail content follows the selected card");
            assert.deepEqual(await cards.evaluateAll(items=>items.slice(0,2).map(
              e=>e.getAttribute("aria-expanded"))),["true","false"],
              id+" only selected card is expanded");
            await cards.nth(1).click();
            assert.deepEqual(await cards.evaluateAll(items=>items.slice(0,2).map(
              e=>e.getAttribute("aria-expanded"))),["false","true"],
              id+" selecting another card collapses previous");
            if([390,768,1366].includes(width)){
              const detailGeometry=()=>page.evaluate(()=> {
                const grid=document.querySelector(".economy-grid");
                const items=[...grid.querySelectorAll("[data-economy]")];
                const panel=document.querySelector("#economyDetail");
                const active=items.findIndex(item=>item.getAttribute("aria-expanded")==="true");
                const columns=getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length;
                const rowEnd=items[Math.min(items.length-1,Math.ceil((active+1)/columns)*columns-1)];
                const gridRect=grid.getBoundingClientRect(),panelRect=panel.getBoundingClientRect();
                return {active,columns,count:document.querySelectorAll("#economyDetail").length,
                  hidden:panel.hidden,afterRowEnd:panel.parentElement===grid&&panel.previousElementSibling===rowEnd,
                  insideGrid:panelRect.left>=gridRect.left-1&&panelRect.right<=gridRect.right+1,
                  belowRow:panelRect.top>=rowEnd.getBoundingClientRect().bottom-1,
                  expanded:items.map(item=>item.getAttribute("aria-expanded"))};
              });
              const assertPanelAfterActiveRow=async activeIndex=>{
                const geometry=await detailGeometry();
                assert.equal(geometry.count,1,id+" one shared panel remains");
                assert.equal(geometry.hidden,false,id+" selected detail remains visible");
                assert.equal(geometry.active,activeIndex,id+" selected card matches panel content");
                assert.equal(geometry.afterRowEnd,true,id+" panel follows the active card row");
                assert.equal(geometry.insideGrid,true,id+" panel stays within the grid");
                assert.equal(geometry.belowRow,true,id+" panel stays below the active row");
                assert.deepEqual(geometry.expanded,Array.from({length:6},(_,i)=>String(i===activeIndex)),
                  id+" only the active card is expanded");
                assert.equal(await detail.locator("h3").innerText(),await cards.nth(activeIndex).locator("h3").innerText(),
                  id+" detail heading matches the active card");
                return geometry;
              };
              const waitForPanelRow=()=>page.waitForFunction(()=> {
                const grid=document.querySelector(".economy-grid");
                const panel=document.querySelector("#economyDetail");
                const items=[...grid.querySelectorAll("[data-economy]")];
                const index=items.findIndex(item=>item.getAttribute("aria-expanded")==="true");
                const columns=getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length;
                const rowEnd=items[Math.min(items.length-1,Math.ceil((index+1)/columns)*columns-1)];
                return index>=0&&panel.parentElement===grid&&panel.previousElementSibling===rowEnd;
              },null,{timeout:4000});
              const initialRow=await assertPanelAfterActiveRow(1);
              assert.ok(initialRow.columns>=1&&initialRow.columns<6,id+" representative grid has multiple rows");
              const nextRowIndex=Math.ceil(2/initialRow.columns)*initialRow.columns;
              await cards.nth(nextRowIndex).click();
              await assertPanelAfterActiveRow(nextRowIndex);
              await cards.last().click();
              await assertPanelAfterActiveRow(5);
              await cards.last().click();
              assert.equal(await detail.isVisible(),false,id+" clicking the active card closes the panel");
              assert.deepEqual(await cards.evaluateAll(items=>items.map(
                e=>e.getAttribute("aria-expanded"))),Array(6).fill("false"),
                id+" closing the panel clears every expanded state");
              await cards.first().focus();
              await page.keyboard.press("Space");
              await assertPanelAfterActiveRow(0);
              assert.equal(await cards.first().evaluate(element=>document.activeElement===element),true,
                id+" keyboard activation retains focus on the control");
              await page.setViewportSize({width:width===390?1366:390,height:844});
              await waitForPanelRow();
              await assertPanelAfterActiveRow(0);
              await page.setViewportSize({width,height:844});
              await waitForPanelRow();
              await assertPanelAfterActiveRow(0);
              await page.keyboard.press("Enter");
              assert.equal(await detail.isVisible(),false,id+" Enter closes the panel after resizing");
              assert.equal(await cards.first().evaluate(element=>document.activeElement===element),true,
                id+" closing with the keyboard retains focus");
            }
          }
          assert.deepEqual(errors,[],id+" no uncaught public script errors");
          if(kind==="primary"&&[390,1366].includes(width))await verifyPublicCtaFamily(page,width,id);
          passed++;
          console.log("M2D_PUBLIC_NAV_SEMANTIC_PASS "+JSON.stringify({engineName,path,width,theme}));
        }catch(error){
          console.error("M2D_PUBLIC_NAV_SEMANTIC_FAIL "+JSON.stringify({
            id,message:String(error?.message||error).slice(0,1800),errors
          }));
          throw error;
        }finally{
          await context.close();
        }
      }
    }
  }finally{await browser.close();}
}
const expected=ENGINES.length*THEMES.length*ROUTES.reduce((sum,route)=>sum+widthsFor(route.path).length,0);
assert.equal(passed,expected);
console.log("M2D_PUBLIC_NAV_SEMANTIC_COMPLETE "+JSON.stringify({
  passed,expected,engines:ENGINES.length,routes:ROUTES.length,baseWidths:WIDTHS,
  nav005HowWidths:NAV005_HOW_WIDTHS,nav005PublicNarrowWidths:NAV005_PUBLIC_NARROW_WIDTHS,themes:THEMES.length,
  scope:process.env.M2D_PUBLIC_HOSTED_WEBKIT==="1" ? "exact immutable Netlify Deploy Preview; WebKit" : "static localhost; generated public headers vs independently authored Viewer"
}));


// Direct browser-zoom receipt for the three public primary-header routes.
// Chrome's tabs.setZoom API is used; viewport resizing, CSS zoom and DPR do not simulate this.
async function runActualBrowserZoomReceipt(){
  if(process.env.M2D_PUBLIC_HOSTED_WEBKIT==="1"){
    console.log("M2D_PUBLIC_BROWSER_ZOOM_SKIPPED "+JSON.stringify({
      reason:"The tabs.setZoom extension receipt is a separate local Chromium check; this hosted job verifies the WebKit scenarios against the exact immutable preview."
    }));
    return;
  }
  const zoomBase=process.env.M2D_PUBLIC_LOOPBACK_URL||"http://127.0.0.1:8123";
  const zoomRoutes=["/","/about/","/how-it-works/"];
  const zoomThemes=["light","dark"];
  const zoomFactors=[1,2,4];
  const zoomRoot=await mkdtemp(path.join(os.tmpdir(),"m2d-nav-zoom-"));
  let zoomCases=0,zoomBaselineWidth=0;
  try{
    for(const zoomFactor of zoomFactors){
      const extensionDir=path.join(zoomRoot,"extension-"+zoomFactor);
      const profileDir=path.join(zoomRoot,"profile-"+zoomFactor);
      await mkdir(extensionDir,{recursive:true});
      await writeFile(path.join(extensionDir,"manifest.json"),JSON.stringify({
        manifest_version:3,
        name:"MobiliPresenter public navigation zoom receipt",
        version:"1.0.0",
        permissions:["tabs"],
        host_permissions:[zoomBase+"/*"],
        background:{service_worker:"service-worker.js"}
      }));
      await writeFile(path.join(extensionDir,"service-worker.js"),
        "chrome.runtime.onInstalled.addListener(()=>{});\n");
      const zoomContext=await chromium.launchPersistentContext(profileDir,{
        channel:"chromium",
        headless:true,
        viewport:null,
        args:[
          "--disable-extensions-except="+extensionDir,
          "--load-extension="+extensionDir,
          "--no-first-run",
          "--no-default-browser-check",
          "--force-device-scale-factor=1",
          "--window-size=1366,1000"
        ]
      });
      try{
        await zoomContext.route("**/*",async route=>{
          const url=new URL(route.request().url());
          if(url.protocol==="data:"||(url.protocol==="http:"&&url.hostname==="127.0.0.1"&&url.origin===new URL(zoomBase).origin))
            await route.continue();
          else await route.abort("blockedbyclient");
        });
        const zoomWorker=zoomContext.serviceWorkers()[0]||
          await zoomContext.waitForEvent("serviceworker",{timeout:10000});
        const zoomPage=zoomContext.pages()[0]||await zoomContext.newPage();
        for(const zoomRoute of zoomRoutes){
          for(const zoomTheme of zoomThemes){
            await zoomPage.addInitScript(mode=>localStorage.setItem("casa-ui-theme-mode-v1",mode),zoomTheme);
            const response=await zoomPage.goto(zoomBase+zoomRoute,{waitUntil:"domcontentloaded",timeout:25000});
            assert.equal(response?.status(),200,zoomRoute+" must load from the localhost fixture");
            await zoomPage.locator("[data-ui-theme-toggle]").first().waitFor({timeout:14000});
            const applied=await zoomWorker.evaluate(async({factor,origin})=>{
              const tabs=await chrome.tabs.query({});
              const tab=tabs.find(item=>item.url?.startsWith(origin));
              if(!tab)throw new Error("No localhost page tab found for zoom application");
              await chrome.tabs.setZoomSettings(tab.id,{mode:"automatic",scope:"per-origin"});
              await chrome.tabs.setZoom(tab.id,factor);
              return await chrome.tabs.getZoom(tab.id);
            },{factor:zoomFactor,origin:zoomBase});
            assert.ok(Math.abs(applied-zoomFactor)<0.01,
              zoomRoute+" Chrome extension API must report the requested zoom factor");
            await zoomPage.waitForFunction(({factor,baseWidth})=>{
              return Math.abs(baseWidth/window.innerWidth-factor)<=0.12;
            },{factor:zoomFactor,baseWidth:zoomBaselineWidth||1366},{timeout:12000});
            const zoomState=await zoomPage.evaluate(()=>({
              dpr:window.devicePixelRatio,
              innerWidth:window.innerWidth,
              outerWidth:window.outerWidth,
              scrollWidth:document.documentElement.scrollWidth,
              theme:document.documentElement.dataset.theme,
              header:document.querySelector(".site-header--public")?.getBoundingClientRect().toJSON(),
              toggle:document.querySelector("#menuToggle")?.getBoundingClientRect().toJSON()
            }));
            if(zoomFactor===1&&zoomBaselineWidth===0)zoomBaselineWidth=zoomState.innerWidth;
            assert.equal(zoomState.theme,zoomTheme,zoomRoute+" theme must initialize");
            assert.ok(zoomState.innerWidth>0&&zoomState.innerWidth<=zoomState.outerWidth+1,
              zoomRoute+" must expose a real layout viewport");
            assert.ok(zoomState.scrollWidth<=zoomState.innerWidth+1,
              zoomRoute+" must not scroll horizontally at "+Math.round(zoomFactor*100)+"% browser zoom");
            assert.ok(zoomState.header&&zoomState.header.left>=-1&&
              zoomState.header.right<=zoomState.innerWidth+1,
              zoomRoute+" public header must remain inside the zoomed viewport");
            const zoomMenu=zoomPage.locator("#menuToggle");
            const zoomNav=zoomPage.locator("#primaryNav");
            assert.equal(await zoomMenu.count(),1,zoomRoute+" one menu control");
            assert.equal(await zoomNav.count(),1,zoomRoute+" one primary navigation");
            if(zoomState.innerWidth<=900){
              assert.ok(zoomState.toggle&&zoomState.toggle.width>0&&
                zoomState.toggle.right<=zoomState.innerWidth+1,
                zoomRoute+" menu control remains visible at "+Math.round(zoomFactor*100)+"% zoom");
              await zoomMenu.click();
              assert.equal(await zoomMenu.getAttribute("aria-expanded"),"true",
                zoomRoute+" menu opens at "+Math.round(zoomFactor*100)+"% zoom");
              assert.equal(await zoomNav.isVisible(),true,zoomRoute+" zoomed menu is visible");
              for(const label of ["Ambientes","Como funciona","Quem somos"]){
                const link=zoomNav.getByRole("link",{name:label,exact:true});
                assert.equal(await link.count(),1,zoomRoute+" one "+label+" link");
                assert.equal(await link.isVisible(),true,zoomRoute+" "+label+" visible while zoomed");
                const box=await link.boundingBox();
                assert.ok(box&&box.x>=-1&&box.x+box.width<=zoomState.innerWidth+1,
                  zoomRoute+" "+label+" stays in the zoomed viewport");
              }
              const zoomCta=zoomPage.locator("#primaryNav > .header-cta");
              assert.equal(await zoomCta.count(),1,zoomRoute+" compact contact action");
              assert.equal(await zoomCta.isVisible(),true,zoomRoute+" compact contact action visible");
              const ctaBox=await zoomCta.boundingBox();
              assert.ok(ctaBox&&ctaBox.x>=-1&&ctaBox.x+ctaBox.width<=zoomState.innerWidth+1,
                zoomRoute+" contact action stays in the zoomed viewport");
              await zoomMenu.click();
              assert.equal(await zoomMenu.getAttribute("aria-expanded"),"false",
                zoomRoute+" menu closes at "+Math.round(zoomFactor*100)+"% zoom");
            }else{
              assert.equal(await zoomNav.isVisible(),true,zoomRoute+" wide navigation stays visible");
              assert.equal(await zoomPage.locator(".header-cta").isVisible(),true,
                zoomRoute+" wide contact action stays visible");
            }
            assert.equal(await zoomPage.locator("[data-ui-theme-toggle]").isVisible(),true,
              zoomRoute+" theme control stays visible at "+Math.round(zoomFactor*100)+"% zoom");
            zoomCases++;
            console.log("M2D_PUBLIC_NAV_BROWSER_ZOOM_PASS "+JSON.stringify({
              route:zoomRoute,theme:zoomTheme,zoomPercent:zoomFactor*100,
              devicePixelRatio:zoomState.dpr,layoutViewportWidth:zoomState.innerWidth,
              baselineViewportWidth:zoomBaselineWidth,scrollWidth:zoomState.scrollWidth
            }));
          }
        }
      }finally{
        await zoomContext.close();
      }
    }
    assert.equal(zoomCases,zoomRoutes.length*zoomThemes.length*zoomFactors.length);
    assert.ok(Math.abs(zoomBaselineWidth/1366-1)<0.12,
      "baseline browser viewport must be close to the declared 1366 CSS px window");
    console.log("M2D_PUBLIC_NAV_BROWSER_ZOOM_COMPLETE "+JSON.stringify({
      passed:zoomCases,expected:18,zoomFactors:zoomFactors.map(factor=>factor*100),
      routes:zoomRoutes,themes:zoomThemes,baselineViewportWidth:zoomBaselineWidth,
      scope:"real Chromium tab zoom API; localhost static public pages"
    }));
  }finally{
    await rm(zoomRoot,{recursive:true,force:true});
  }
}
await runActualBrowserZoomReceipt();

// Browser default font enlargement is independent of tab zoom. Check the
// primary public routes using Chromium's actual default-font setting.
async function verifyPublicDefaultFontEnlargement(){
  if(HOSTED_WEBKIT || !requestedEngines.includes("chromium"))return;
  const options={headless:true,args:["--blink-settings=defaultFontSize=32"]};
  if(chromiumExecutable)options.executablePath=chromiumExecutable;
  const browser=await chromium.launch(options);
  let cases=0;
  try{
    for(const width of [320,390,768,1366])for(const theme of ["light","dark"]){
      const context=await browser.newContext({viewport:{width,height:900},locale:"pt-BR",reducedMotion:"reduce"});
      await context.addInitScript(mode=>localStorage.setItem("casa-ui-theme-mode-v1",mode),theme);
      await context.route("**/*",route=>new URL(route.request().url()).origin===BASE
        ? route.continue() : route.abort("blockedbyclient"));
      try{
        const page=await context.newPage();
        for(const route of ["/","/about/","/how-it-works/"]){
          assert.equal((await page.goto(BASE+route,{waitUntil:"domcontentloaded"}))?.status(),200);
          await page.locator("[data-ui-theme-toggle]").first().waitFor();
          const layout=await page.evaluate(()=>{
            const title=document.querySelector("main h1");
            const walker=document.createTreeWalker(title,NodeFilter.SHOW_TEXT);
            const textBounds=[];
            while(walker.nextNode()){
              const range=document.createRange();range.selectNodeContents(walker.currentNode);
              for(const rect of range.getClientRects())if(rect.width>0)textBounds.push([rect.left,rect.right]);
            }
            return {font:parseFloat(getComputedStyle(document.documentElement).fontSize),
              viewport:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,
              textBounds,theme:document.documentElement.dataset.theme};
          });
          const id=route+" "+width+"px "+theme+" enlarged default font";
          assert.equal(layout.font,32,id+" browser font preference applied");
          assert.equal(layout.theme,theme,id+" theme applied");
          assert.ok(layout.scroll<=layout.viewport+1,id+" no horizontal page overflow");
          assert.ok(layout.textBounds.length>0&&layout.textBounds.every(([left,right])=>
            left>=-1&&right<=layout.viewport+1),id+" title text remains in viewport");
          const controls=await page.evaluate(()=>{
            const header=document.querySelector(".site-header--public");
            const visible=el=>!!el&&getComputedStyle(el).visibility!=="hidden"&&
              getComputedStyle(el).display!=="none"&&el.getBoundingClientRect().width>0;
            return [header?.querySelector("[data-ui-theme-toggle]"),
              header?.querySelector("#menuToggle"),header?.querySelector(".header-cta")]
              .filter(visible).map(el=>{const r=el.getBoundingClientRect();
                return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};});
          });
          assert.ok(controls.length>=2,id+" header controls remain visible");
          assert.ok(controls.every(r=>r.left>=-1&&r.right<=layout.viewport+1&&r.bottom>r.top),
            id+" header controls remain in viewport");
          const menu=page.locator("#menuToggle");
          if(await menu.isVisible()){
            await menu.click();
            assert.equal(await menu.getAttribute("aria-expanded"),"true",id+" compact menu opens");
            const nav=page.locator("#primaryNav");
            assert.equal(await nav.isVisible(),true,id+" expanded navigation visible");
            assert.equal(await nav.evaluate(el=>el.getBoundingClientRect().right<=document.documentElement.clientWidth+1),
              true,id+" expanded navigation remains in viewport");
            await menu.click();
            assert.equal(await menu.getAttribute("aria-expanded"),"false",id+" compact menu closes");
          }
          cases++;
        }
      }finally{await context.close();}
    }
    assert.equal(cases,24);
    console.log("M2D_PUBLIC_DEFAULT_FONT_COMPLETE "+JSON.stringify({passed:cases,fontSize:32,scope:"local Chromium default font setting"}));
  }finally{await browser.close();}
}
await verifyPublicDefaultFontEnlargement();