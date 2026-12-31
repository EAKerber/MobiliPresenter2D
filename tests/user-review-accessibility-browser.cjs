const http=require("node:http"),fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {chromium}=require("playwright");
const root=path.resolve("app");
const mime={".html":"text/html",".css":"text/css",".js":"text/javascript",".svg":"image/svg+xml",".png":"image/png",".webp":"image/webp"};
const server=http.createServer((req,res)=>{
  let name=decodeURIComponent(new URL(req.url,"http://localhost").pathname);
  if(name.endsWith("/"))name+="index.html";
  const file=path.resolve(root,"."+name);
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}
  fs.readFile(file,(err,data)=>{if(err){res.writeHead(404).end();return}res.writeHead(200,{"Content-Type":mime[path.extname(file)]||"application/octet-stream"}).end(data)});
});
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const base="http://127.0.0.1:"+server.address().port;
 const browser=await chromium.launch({headless:true,...(process.env.M2D_CHROMIUM_CHANNEL?{channel:process.env.M2D_CHROMIUM_CHANNEL}:{})});
 try {
  const page=await browser.newPage();
  for (const width of [320, 1366]) {
    await page.setViewportSize({width,height:720});
    await page.goto(base+"/how-it-works/");
    const summaries=page.locator(".foundation-item > summary, .study-topics details > summary");
    assert.equal(await summaries.count(),6);
    for (const summary of await summaries.all()) {
      await summary.focus();
      const collapsed=await summary.evaluate(e=>e.parentElement.getBoundingClientRect().height);
      await summary.press("Enter");
      const expanded=await summary.evaluate(e=>({open:e.parentElement.open,
        height:e.parentElement.getBoundingClientRect().height,
        radius:parseFloat(getComputedStyle(e.parentElement).borderTopLeftRadius),
        outline:getComputedStyle(e.parentElement).outlineStyle}));
      assert.equal(expanded.open,true);
      assert.ok(expanded.height>collapsed,"focus outline follows expanded card");
      assert.ok(expanded.radius>0,"focus follows rounded corners");
      assert.equal(expanded.outline,"solid");
      await summary.press("Enter");
    }
    await page.locator("footer a").click();
    assert.equal(new URL(page.url()).hash,"#topo");
    await page.waitForFunction(()=>window.scrollY<3);
  }
  await page.goto(base+"/about/");
  await page.locator("footer a").click();
  assert.equal(new URL(page.url()).hash,"#topo");
  await page.waitForFunction(()=>window.scrollY<3);
  await page.goto(base+"/");
  assert.notEqual(await page.locator(".intro-splash").evaluate(e=>getComputedStyle(e).display),"none");
  await page.goto(base+"/about/");await page.locator("header .brand").click();
  assert.equal(await page.locator(".intro-splash").evaluate(e=>getComputedStyle(e).display),"none");
  // Hold the runtime at the bottom of the document. The workspace must never
  // paint while the published configuration is still unverified.
  let releaseRuntime;
  let runtimePaused;
  const runtimeIntercepted=new Promise(resolve=>{runtimePaused=resolve});
  const runtimeGate=new Promise(resolve=>{releaseRuntime=resolve});
  await page.route("**/app.js?*",async route=>{runtimePaused();await runtimeGate;await route.continue()});
  let buyerRequests=0;
  await page.route("**/api/buyer-configuration",r=>{
    buyerRequests++;
    return r.fulfill({status:503,body:"{}"});
  });
  try {
    await page.goto(base+"/config/",{waitUntil:"commit"});
    let timeout;
    try {
      await Promise.race([runtimeIntercepted,new Promise((_,reject)=>{
        timeout=setTimeout(()=>reject(new Error("configurator runtime was not intercepted")),10000);
      })]);
    } finally {clearTimeout(timeout)}
    await page.locator(".workspace").waitFor({state:"attached"});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await page.locator(".workspace").isVisible(),false,
      "unverified configurator must remain hidden before the runtime starts");
  } finally { releaseRuntime(); }
  await page.waitForFunction(()=>document.documentElement.dataset.publishedConfigurationStatus==="invalid");
  assert.equal(buyerRequests,1,"the running configurator must receive the simulated publication failure");
  assert.equal(await page.locator(".workspace").isVisible(),false);
  assert.equal(await page.locator(".published-config-error").isVisible(),true);
  console.log("Public focus, navigation, intro and fail-closed configuration passed");
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
