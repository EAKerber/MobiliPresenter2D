const {chromium}=require("playwright"), {spawn,execFileSync}=require("node:child_process"), fs=require("node:fs");
const fullAudit=process.argv.includes("--full-audit");
const server=spawn(process.execPath,["tests/ci/local-buyer-config-server.mjs"],{env:{...process.env,CI_LOCAL_CONFIG_PORT:"0"},stdio:["ignore","pipe","pipe"]});
const ready=new Promise((resolve,reject)=>{let b="";const t=setTimeout(()=>reject(Error("server timeout")),15000);server.stdout.on("data",x=>{b+=x;const l=b.split("\n").find(v=>v.startsWith("CI_LOCAL_BUYER_DEFAULTS_FIXTURE_READY "));if(l){clearTimeout(t);resolve(JSON.parse(l.slice(l.indexOf(" ")+1)).port)}});server.once("exit",c=>{clearTimeout(t);reject(Error("server exit "+c))})});
(async()=>{
 let browser;
 try{
  const port=await ready;
  browser=await chromium.launch({headless:true});
  const states=[];
  for(const width of (fullAudit?[320,390,768,1050,1366]:[320,768,1366]))for(const theme of ["light","dark"])for(const policy of ["default","dock-disabled"]){
   const context=await browser.newContext({viewport:{width,height:700},deviceScaleFactor:1,colorScheme:theme,reducedMotion:"reduce",serviceWorkers:"block"});
   await context.route("**/*",async r=>{
    const url=new URL(r.request().url());
    if(url.origin!=="http://127.0.0.1:"+port)return r.abort();
    if(policy==="dock-disabled"&&url.pathname==="/api/buyer-configuration"){
     const response=await r.fetch(),body=await response.json();
     body.presentationPolicy.shell.bottomDock.enabled=false;
     return r.fulfill({response,json:body});
    }
    return r.continue();
   });
   await context.addInitScript(t=>localStorage.setItem("casa-ui-theme-mode-v1",t),theme);
   const page=await context.newPage();
   await page.goto("http://127.0.0.1:"+port+"/config/",{waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>document.documentElement.dataset.publishedConfigurationStatus==="validated");
   const dockEnabled=await page.locator(".flow-actions").getAttribute("data-bottom-dock-enabled");
   if(dockEnabled!==String(policy==="default"))throw Error("Unexpected dock policy: "+policy);
   for(const step of (fullAudit?["modules","finishes","services","summary"]:["modules","services"])){
    if(step!=="modules"){
     await page.locator('.flow-nav [data-step="'+step+'"]').click();
     await page.waitForFunction(id=>document.querySelector('.flow-nav [data-step="'+id+'"]')?.getAttribute('aria-current')==='step',step);
    }
    for(const scroll of [0,1]){
     await page.evaluate(f=>window.scrollTo(0,Math.max(0,document.documentElement.scrollHeight-innerHeight)*f),scroll);
     await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
     const candidates=await page.evaluate(fullAudit=>{
      const cv=document.createElement("canvas").getContext("2d");
      const out=[];
      for(const el of document.querySelectorAll(".flow-nav *, .flow-actions *")){
       const nodes=[...el.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim());
       if(!nodes.length)continue;
       const chain=[];for(let n=el;n;n=n.parentElement)chain.push(getComputedStyle(n));
       if(!chain.some(s=>(s.backdropFilter||s.webkitBackdropFilter||"none")!=="none"))continue;
       if(chain.some(s=>s.display==="none"||s.visibility!=="visible"||s.opacity!=="1"||s.filter!=="none"||s.mixBlendMode!=="normal"))continue;
       const s=getComputedStyle(el);
       const after=getComputedStyle(el,"::after");
       const pseudo=fullAudit && el.matches(".flow-step__label") && after.content!=="none" && after.content!=="normal" && parseFloat(after.fontSize)>0;
       const fragments=[];
       if(pseudo){
        const content=after.content; const text=content.startsWith('"')&&content.endsWith('"')?content.slice(1,-1):content;
        fragments.push({text,style:after,rects:[el.getBoundingClientRect()],kind:"pseudo-after"});
       }else for(const n of nodes){
        const range=document.createRange();range.selectNodeContents(n);
        fragments.push({text:n.textContent.trim().slice(0,100),style:s,rects:range.getClientRects(),kind:"text"});
       }
       for(const fragment of fragments){
        const style=fragment.style;
        cv.clearRect(0,0,1,1);cv.fillStyle=style.webkitTextFillColor||style.color;cv.fillRect(0,0,1,1);
        const rgba=[...cv.getImageData(0,0,1,1).data];
        for(const r of fragment.rects){
         const x=Math.max(0,Math.ceil(r.left)),y=Math.max(0,Math.ceil(r.top)),right=Math.min(innerWidth,Math.floor(r.right)),bottom=Math.min(innerHeight,Math.floor(r.bottom));
         if(right<=x||bottom<=y)continue;
         const hit=document.elementFromPoint((x+right)/2,(y+bottom)/2);
         if(hit!==el&&!el.contains(hit))continue;
         out.push({text:fragment.text,kind:fragment.kind,surface:el.closest(".flow-nav")?"navigation":"dock",rect:{x,y,right,bottom},rgba,fontSize:parseFloat(style.fontSize),weight:parseInt(style.fontWeight)||400});
        }
       }
      }
      return out;
     },fullAudit);
     const style=await page.addStyleTag({content:".flow-nav,.flow-nav *,.flow-nav *::after,.flow-actions,.flow-actions *,.flow-actions *::after{-webkit-text-fill-color:transparent!important;text-shadow:none!important}"});
     const png=await page.screenshot({scale:"css",animations:"disabled"});
     await style.evaluate(n=>n.remove());
     const measured=await page.evaluate(async({data,candidates})=>{
      const img=new Image();img.src="data:image/png;base64,"+data;await img.decode();
      const c=document.createElement("canvas");c.width=img.width;c.height=img.height;const ctx=c.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,0,0);const pixels=ctx.getImageData(0,0,c.width,c.height).data;
      const lum=rgb=>{const v=rgb.slice(0,3).map(n=>{n/=255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]};
      return candidates.map(o=>{
       let min=Infinity,max=0,samples=0;
       for(let y=o.rect.y;y<o.rect.bottom;y+=2)for(let x=o.rect.x;x<o.rect.right;x+=2){
        const i=(y*c.width+x)*4,bg=[pixels[i],pixels[i+1],pixels[i+2]],a=o.rgba[3]/255;
        const fg=bg.map((v,k)=>o.rgba[k]*a+v*(1-a));const l1=lum(bg),l2=lum(fg),ratio=(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);
        min=Math.min(min,ratio);max=Math.max(max,ratio);samples++;
       }
       const threshold=o.fontSize>=24||(o.fontSize>=18.667&&o.weight>=700)?3:4.5;
       return {...o,min:Number(min.toFixed(2)),max:Number(max.toFixed(2)),samples,threshold};
      });
     },{data:png.toString("base64"),candidates});
     states.push({width,theme,policy,step,scroll,measured});
    }
   }
   await context.close();
  }
  const paths=["app/styles.css","app/app.js","app/config/index.html","app/data/presentation-policy-defaults.js","app/core/presentation-contract.js","app/core/published-buyer-projection.js","tests/ci/local-buyer-config-server.mjs","tests/ci/config-painted-backdrop.cjs"];
  const git=(...args)=>execFileSync("git",["-c","safe.directory="+process.cwd(),...args],{encoding:"utf8"}).trim();
  const report={mode:fullAudit?"full-audit":"gate",source:{commit:git("rev-parse","HEAD"),runnerBlob:git("hash-object",__filename),blobs:Object.fromEntries(paths.map(p=>[p,git("rev-parse","HEAD:"+p)]))},scope:"Local Chromium synthetic published configuration; sampled painted backdrop under text bounding rectangles, 2px grid. Text fill hidden for backdrop capture. Conservative geometric samples, not WCAG certification.",states};
  const path=process.argv[2]; if(!path)throw Error("Pass a .json.gz output path");
  require("node:fs").writeFileSync(path,require("node:zlib").gzipSync(Buffer.from(JSON.stringify(report)+"\n")));
  const rows=states.flatMap(s=>s.measured.map(m=>({...m,width:s.width,theme:s.theme,policy:s.policy,step:s.step,scroll:s.scroll})));
  if(fullAudit){
   const generated=rows.filter(r=>r.kind==="pseudo-after");
   if(new Set(generated.map(r=>r.text)).size<4)throw Error("Missing compact navigation labels");
   for(const theme of ["light","dark"])if(!generated.some(r=>r.theme===theme))throw Error("Missing compact labels: "+theme);
  }
  if(!rows.length || states.length!==(fullAudit?160:48))throw Error("Incomplete painted sample");
  for(const theme of ["light","dark"])for(const policy of ["default","dock-disabled"]){
   for(const surface of (policy==="default"?["navigation","dock"]:["navigation"])){
    if(!rows.some(r=>r.theme===theme&&r.policy===policy&&r.surface===surface&&r.samples>0))throw Error("Missing painted coverage: "+theme+"/"+policy+"/"+surface);
   }
   if(policy==="dock-disabled"&&rows.some(r=>r.policy===policy&&r.surface==="dock"))throw Error("Disabled dock was sampled");
  }
  const failures=rows.filter(r=>!r.samples||!Number.isFinite(r.min)||r.min<r.threshold);
  if(failures.length)throw Error("Painted backdrop contrast below threshold: "+JSON.stringify(failures.slice(0,8)));
  console.log(JSON.stringify({states:states.length,rows:rows.length,below:rows.filter(x=>x.min<x.threshold).length,worst:rows.sort((a,b)=>a.min-b.min).slice(0,8).map(({text,min,max,threshold,width,theme,surface})=>({text,min,max,threshold,width,theme,surface})),path}));
 }finally{if(browser)await browser.close();server.kill()}
})().catch(e=>{console.error(e);process.exitCode=1});
