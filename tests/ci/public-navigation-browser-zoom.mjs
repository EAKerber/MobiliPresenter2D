// Direct browser-zoom receipt for the three public primary-header routes.
// Uses Chrome's tabs.setZoom API, not viewport resizing, CSS zoom, or device scale factor.
// Local static fixture only; never sends authenticated or Production requests.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp, mkdir, rm, writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
const require=createRequire(import.meta.url);
const {chromium}=require("playwright");

const BASE=process.env.M2D_PUBLIC_LOOPBACK_URL || "http://127.0.0.1:8123";
const ROUTES=["/","/about/","/how-it-works/"];
const THEMES=["light","dark"];
const ZOOMS=[1,2,4];
const ROOT=await mkdtemp(path.join(os.tmpdir(),"m2d-nav-zoom-"));
let cases=0,baselineWidth=0;
try{
  for(const factor of ZOOMS){
    const extensionDir=path.join(ROOT,"extension-"+factor);
    const profileDir=path.join(ROOT,"profile-"+factor);
    await mkdir(extensionDir,{recursive:true});
    await writeFile(path.join(extensionDir,"manifest.json"),JSON.stringify({
      manifest_version:3,
      name:"MobiliPresenter public navigation zoom receipt",
      version:"1.0.0",
      permissions:["tabs"],
      host_permissions:[BASE+"/*"],
      background:{service_worker:"service-worker.js"}
    }));
    await writeFile(path.join(extensionDir,"service-worker.js"),
      "const FACTOR="+factor+";\n"+
      "chrome.tabs.onUpdated.addListener((tabId,change,tab)=>{\n"+
      " if(change.status!==\"complete\"||!tab.url?.startsWith("+JSON.stringify(BASE)+"))return;\n"+
      " chrome.tabs.setZoomSettings(tabId,{mode:\"automatic\",scope:\"per-origin\"})\n"+
      "  .then(()=>chrome.tabs.setZoom(tabId,FACTOR))\n"+
      "  .catch(error=>console.error(\"M2D_ZOOM_SET_FAILED\",String(error)));\n"+
      "});\n");
    const context=await chromium.launchPersistentContext(profileDir,{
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
      await context.route("**/*",async route=>{
        const url=new URL(route.request().url());
        if(url.protocol==="data:"||(url.hostname==="127.0.0.1"&&url.port==="8123"))
          await route.continue();
        else await route.abort("blockedbyclient");
      });
      const page=context.pages()[0]||await context.newPage();
      for(const route of ROUTES){
        for(const theme of THEMES){
          await page.addInitScript(mode=>localStorage.setItem("casa-ui-theme-mode-v1",mode),theme);
          const response=await page.goto(BASE+route,{waitUntil:"domcontentloaded",timeout:25000});
          assert.equal(response?.status(),200,route+" must load from the localhost fixture");
          await page.locator("[data-ui-theme-toggle]").first().waitFor({timeout:14000});
          await page.waitForFunction(({factor,baselineWidth})=>{
            const ratio=baselineWidth/window.innerWidth;
            return factor===1||Math.abs(ratio-factor)<=0.12;
          },{factor,baselineWidth:baselineWidth||1366},{timeout:12000});
          const state=await page.evaluate(()=>({
            dpr:window.devicePixelRatio,
            innerWidth:window.innerWidth,
            outerWidth:window.outerWidth,
            scrollWidth:document.documentElement.scrollWidth,
            theme:document.documentElement.dataset.theme,
            header:document.querySelector(".site-header--public")?.getBoundingClientRect().toJSON(),
            toggle:document.querySelector("#menuToggle")?.getBoundingClientRect().toJSON(),
            themeControl:document.querySelector("[data-ui-theme-toggle]")?.getBoundingClientRect().toJSON()
          }));
          if(factor===1&&baselineWidth===0)baselineWidth=state.innerWidth;
          assert.equal(state.theme,theme,route+" theme must initialize");
          assert.ok(state.innerWidth>0&&state.innerWidth<=state.outerWidth+1,
            route+" must expose a real layout viewport");
          assert.ok(state.scrollWidth<=state.innerWidth+1,
            route+" must not scroll horizontally at "+Math.round(factor*100)+"% browser zoom");
          assert.ok(state.header&&state.header.left>=-1&&state.header.right<=state.innerWidth+1,
            route+" public header must remain inside the zoomed viewport");
          const menu=page.locator("#menuToggle"),nav=page.locator("#primaryNav");
          assert.equal(await menu.count(),1,route+" one menu control");
          assert.equal(await nav.count(),1,route+" one primary navigation");
          const compact=state.innerWidth<=900;
          if(compact){
            assert.ok(state.toggle&&state.toggle.width>0&&state.toggle.right<=state.innerWidth+1,
              route+" menu control remains visible at "+Math.round(factor*100)+"% zoom");
            await menu.click();
            assert.equal(await menu.getAttribute("aria-expanded"),"true",
              route+" menu opens at "+Math.round(factor*100)+"% zoom");
            assert.equal(await nav.isVisible(),true,route+" zoomed menu is visible");
            for(const label of ["Ambientes","Como funciona","Quem somos"]){
              const link=nav.getByRole("link",{name:label,exact:true});
              assert.equal(await link.count(),1,route+" one "+label+" link");
              assert.equal(await link.isVisible(),true,route+" "+label+" is visible while zoomed");
              const box=await link.boundingBox();
              assert.ok(box&&box.x>=-1&&box.x+box.width<=state.innerWidth+1,
                route+" "+label+" stays within the zoomed viewport");
            }
            const cta=page.locator("#primaryNav > .header-cta");
            assert.equal(await cta.count(),1,route+" compact contact action");
            assert.equal(await cta.isVisible(),true,route+" compact contact action visible");
            const ctaBox=await cta.boundingBox();
            assert.ok(ctaBox&&ctaBox.x>=-1&&ctaBox.x+ctaBox.width<=state.innerWidth+1,
              route+" compact contact action stays within the zoomed viewport");
            await menu.click();
            assert.equal(await menu.getAttribute("aria-expanded"),"false",
              route+" menu closes at "+Math.round(factor*100)+"% zoom");
          }else{
            assert.equal(await nav.isVisible(),true,route+" wide primary navigation remains visible");
            assert.equal(await page.locator(".header-cta").isVisible(),true,
              route+" wide contact action remains visible");
          }
          assert.equal(await page.locator("[data-ui-theme-toggle]").isVisible(),true,
            route+" theme control remains visible at "+Math.round(factor*100)+"% zoom");
          cases++;
          console.log("M2D_PUBLIC_NAV_BROWSER_ZOOM_PASS "+JSON.stringify({
            route,theme,zoomPercent:factor*100,devicePixelRatio:state.dpr,
            layoutViewportWidth:state.innerWidth,baselineViewportWidth:baselineWidth,
            scrollWidth:state.scrollWidth
          }));
        }
      }
    }finally{
      await context.close();
    }
  }
  assert.equal(cases,ROUTES.length*THEMES.length*ZOOMS.length);
  assert.ok(Math.abs(baselineWidth/1366-1)<0.12,
    "baseline browser viewport must be close to the declared 1366 CSS px window");
  console.log("M2D_PUBLIC_NAV_BROWSER_ZOOM_COMPLETE "+JSON.stringify({
    passed:cases,expected:18,zoomFactors:ZOOMS.map(factor=>factor*100),
    routes:ROUTES,themes:THEMES,baselineViewportWidth:baselineWidth,
    scope:"real Chromium tab zoom API; localhost static public pages"
  }));
}finally{
  await rm(ROOT,{recursive:true,force:true});
}
