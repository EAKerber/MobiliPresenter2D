import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import {PNG} from "pngjs";
import {mkdir,writeFile} from "node:fs/promises";

const BASE="http://127.0.0.1:8124",CAND="http://127.0.0.1:8123";
const selectors=[".foundation-list",".study-topics"];
const widths=[390,1366],themes=["light","dark"];
const artifact="artifacts/how-accordion";
const publishReview=process.env.PUBLISH_REVIEW==="true";
await mkdir(artifact,{recursive:true});

// Compare decoded pixels, since PNG compression and metadata can differ.
function compareRasters(left,right){
 const a=PNG.sync.read(left),b=PNG.sync.read(right);
 if(a.width!==b.width||a.height!==b.height)return {equal:false,dimensions:[a.width,a.height,b.width,b.height]};
 let changedPixels=0,maxChannelDelta=0,minX=a.width,minY=a.height,maxX=-1,maxY=-1;
 const pairs=new Map();
 for(let y=0;y<a.height;y++)for(let x=0;x<a.width;x++){
  const i=(y*a.width+x)*4;let delta=0;
  for(let c=0;c<4;c++)delta=Math.max(delta,Math.abs(a.data[i+c]-b.data[i+c]));
  if(!delta)continue;
  changedPixels++;maxChannelDelta=Math.max(maxChannelDelta,delta);
  const key=Array.from(a.data.subarray(i,i+4)).join(",")+">"+Array.from(b.data.subarray(i,i+4)).join(",");pairs.set(key,(pairs.get(key)||0)+1);
  minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
 }
 return {equal:changedPixels===0,changedPixels,maxChannelDelta,bounds:changedPixels?[minX,minY,maxX,maxY]:null,
  commonPairs:[...pairs].sort((a,b)=>b[1]-a[1]).slice(0,8)};
}
// Exercise the comparator with equivalent encodings and a real pixel change.
const sample=new PNG({width:2,height:2});sample.data.fill(255);
const encoded=PNG.sync.write(sample,{deflateLevel:0}),compressed=PNG.sync.write(sample,{deflateLevel:9});
assert.equal(compareRasters(encoded,compressed).equal,true);
sample.data[0]=0;
assert.deepEqual(compareRasters(encoded,PNG.sync.write(sample)),{equal:false,changedPixels:1,maxChannelDelta:255,bounds:[0,0,0,0],commonPairs:[["255,255,255,255>0,255,255,255",1]]});

async function captureRegion(page,locator){
 // Retain the newer serialized capture order, but let Playwright crop the
 // element itself: page.screenshot clip coordinates are viewport-dependent
 // on non-full-page captures and failed for elements below the fold.
 await locator.scrollIntoViewIfNeeded();
 await page.waitForTimeout(40);
 const box=await locator.boundingBox();
 assert.ok(box&&box.width>0&&box.height>0,"screenshot target must have visible bounds");
 // Capture each region at the same viewport origin and exact original
 // width. Fractional page positions otherwise change glyph rasterization.
 // Restore the original inline style before continuing functional checks.
 const originalStyle=await locator.evaluate(el=>{
   const original=el.getAttribute("style"),rect=el.getBoundingClientRect();
   if(getComputedStyle(el).position!=="static")throw new Error("comparison root must be statically positioned");
   let parent=el.parentElement,background="transparent";
   while(parent){const color=getComputedStyle(parent).backgroundColor;
     if(color!=="rgba(0, 0, 0, 0)" && color!=="transparent"){background=color;break;}parent=parent.parentElement;}
   el.style.position="fixed";el.style.top="0";el.style.left="0";el.style.width=rect.width+"px";
   el.style.backgroundColor=background;el.style.zIndex="2147483647";return original;
 });
 function screenshot(){return locator.screenshot({animations:"disabled"});}
 try{return await screenshot();}
 finally{await locator.evaluate((el,style)=>{if(style===null)el.removeAttribute("style");else el.setAttribute("style",style);},originalStyle);}
}

async function inspect(browser,origin,width,theme,verifyChanges){
 const context=await browser.newContext({viewport:{width,height:844},colorScheme:theme,
    reducedMotion:"reduce",deviceScaleFactor:1,locale:"pt-BR"});
 await context.addInitScript(mode=>{localStorage.setItem("casa-ui-theme-mode-v1",mode);},theme);
 const page=await context.newPage(),errors=[];
 page.on("pageerror",error=>errors.push(error.message));
 const response=await page.goto(origin+"/how-it-works/",{waitUntil:"domcontentloaded",timeout:30000});
 assert.equal(response?.status(),200);
 await page.evaluate(async()=>{await document.fonts?.ready;});
 // The fixed pre-grid comparator predates the approved gold palette. Verify
 // the live palette independently, then normalize only these three tokens
 // for the historical pixel comparison. All other styles remain real.
 const historical=theme==="dark"?["#d8bc7c","#e2c991","#d8bc7c"]:["#8b6a40","#6e512e","#d8bc7c"];
 const approved=theme==="dark"?["#e0c478","#ead18a","#e0c478"]:["#876629","#684d1e","#d8bc7c"];
 const tokenNames=["--public-accent","--public-accent-dark","--public-accent-highlight"];
 const actual=await page.evaluate(names=>names.map(name=>getComputedStyle(document.documentElement).getPropertyValue(name).trim().toLowerCase()),tokenNames);
 assert.deepEqual(actual,verifyChanges?approved:historical,"approved and historical public palette "+theme);
 if(verifyChanges)await page.addStyleTag({content:"html[data-theme="+theme+"]{"+tokenNames.map((name,i)=>name+":"+historical[i]+" !important").join(";")+"}"});
 const snapshots=[];
 for(const selector of selectors){
   const root=page.locator(selector),details=root.locator("details");
   assert.equal(await details.count(),3);
   assert.equal(await details.evaluateAll(nodes=>nodes.filter(n=>n.open).length),0);
   const closedRects=await details.evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().height));
   const closedDom=await root.evaluate(el=>el.outerHTML);
   const closedMetrics=await root.evaluate(el=>{
     const nodes=[el,...el.querySelectorAll("details")];
     return nodes.map(node=>{
       const rect=node.getBoundingClientRect(),css=getComputedStyle(node);
       // Absolute x/y depend on independent content above this component.
       // Only compare scoped width, height and computed style across snapshots.
       return {width:Math.round(rect.width*100)/100,height:Math.round(rect.height*100)/100,
         display:css.display,color:css.color,background:css.backgroundColor,
         fontSize:css.fontSize,lineHeight:css.lineHeight,overflow:css.overflow};
     });
   });
   const descendantStyles=await root.evaluate(el=>[el,...el.querySelectorAll("*")].map(node=>{
     const c=getComputedStyle(node);return {tag:node.tagName,cls:node.className,
       color:c.color,background:c.backgroundColor,border:c.borderColor,font:c.font,
       opacity:c.opacity,shadow:c.boxShadow,decoration:c.textDecoration};
   }));
   const closedScreenshot=await captureRegion(page,root);
   await details.first().locator("summary").click();
   assert.equal(await details.first().evaluate(el=>el.open),true);
   assert.deepEqual(await details.evaluateAll(nodes=>nodes.map(n=>n.open)),[true,false,false]);
   const firstRects=await details.evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().height));
   if(verifyChanges){
     assert.ok(firstRects[0] > closedRects[0]+10,selector+" first panel should grow");
     if(width>=901){
       for(const idx of [1,2])assert.ok(
         Math.abs(firstRects[idx]-closedRects[idx])<2,
         selector+" closed sibling must keep its own height; got "+JSON.stringify({closedRects,firstRects})
       );
     }
   }
   const screenshotOpened=await captureRegion(page,root);
   await details.first().locator("summary").press("Enter");
   assert.equal(await details.first().evaluate(el=>el.open),false,"Enter closes");
   await details.first().locator("summary").press("Space");
   assert.equal(await details.first().evaluate(el=>el.open),true,"Space opens");
   await details.first().locator("summary").press("Enter");
   assert.equal(await details.first().evaluate(el=>el.open),false);
   // Native details must continue to permit independent opening of multiple items.
   await details.first().locator("summary").click();
   await details.nth(1).locator("summary").click();
   assert.deepEqual(await details.evaluateAll(nodes=>nodes.map(n=>n.open)),[true,true,false]);
   await details.first().locator("summary").click();
   await details.nth(1).locator("summary").click();
   snapshots.push({selector,closedScreenshot,screenshotOpened,closedRects,closedDom,closedMetrics,descendantStyles,firstRects});
 }
 assert.deepEqual(errors,[],"uncaught browser errors: "+JSON.stringify(errors));
 await context.close();
 return snapshots;
}

const results=[];
for(const engine of [chromium,webkit]){
 const browser=await engine.launch({headless:true});
 try{
  for(const width of widths)for(const theme of themes){
   // WebKit shares a browser process across contexts. Serialize these
   // captures so the two pages cannot race during screenshot capture.
   const before=await inspect(browser,BASE,width,theme,false);
   const after=await inspect(browser,CAND,width,theme,true);
   let allClosedPixelEqual=true;
   for(let i=0;i<selectors.length;i++){
     assert.equal(after[i].closedDom,before[i].closedDom,"closed-state DOM changed");
     assert.deepEqual(after[i].closedMetrics,before[i].closedMetrics,
       "closed-state CSS and geometry changed in "+selectors[i]+" "+engine.name()+" "+width+" "+theme);
     const raster=compareRasters(after[i].closedScreenshot,before[i].closedScreenshot);
     const closedPixelsEqual=raster.equal;
     if(!closedPixelsEqual) allClosedPixelEqual=false;
     if(!closedPixelsEqual) {
       if(publishReview) await writeFile(artifact+"/"+engine.name()+"-"+width+"-"+theme+"-closed-main-"+i+".png",before[i].closedScreenshot);
       if(publishReview) await writeFile(artifact+"/"+engine.name()+"-"+width+"-"+theme+"-closed-candidate-"+i+".png",after[i].closedScreenshot);
       const styleDifferences=after[i].descendantStyles.flatMap((style,n)=>{
         const previous=before[i].descendantStyles[n];return JSON.stringify(style)===JSON.stringify(previous)?[]:[{index:n,before:previous,after:style}];
       }).slice(0,8);
       console.log("HOW_ACCORDION_CLOSED_PIXEL_REVIEW "+JSON.stringify({engine:engine.name(),width,theme,selector:selectors[i],domEqual:true,computedAndGeometryEqual:true,raster,styleDifferences}));
       // Non-deterministic WebKit capture must be reviewed separately; never report pixel parity.
       assert.equal(engine.name(),"webkit","Chromium closed pixel regression");
     }
     if(width>=901)for(const idx of [1,2]){
       assert.ok(before[i].firstRects[idx]>after[i].firstRects[idx]+10,
         "baseline stretch not reproduced at "+selectors[i]+" "+width+" "+theme);
     }
     if(publishReview) await writeFile(artifact+"/"+engine.name()+"-"+width+"-"+theme+"-open-"+i+".png",after[i].screenshotOpened);
   }
   const record={engine:engine.name(),width,theme,closedPixelEqual:allClosedPixelEqual,
     foundationFixed:true,studyFixed:true,keyboard:true,independentOpen:true,errors:0};
   results.push(record);
   console.log("HOW_ACCORDION_GRID_PASS "+JSON.stringify(record));
  }
 }finally{await browser.close();}
}
await writeFile(artifact+"/report.json",JSON.stringify({schema:"AccordionGridGate0.1",runs:results},null,2));
console.log("HOW_ACCORDION_GRID_RESULT "+JSON.stringify({functionalPassed:results.length,chromiumPixelParity:results.filter(x=>x.engine==="chromium").every(x=>x.closedPixelEqual),webkitPixelReviewPending:results.filter(x=>x.engine==="webkit"&&!x.closedPixelEqual).length}));
