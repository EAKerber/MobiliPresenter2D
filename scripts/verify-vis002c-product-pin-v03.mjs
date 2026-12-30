// Verify the product-side copy of the VIS-002C v0.3 Design System artifact.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import {validateVis002cPinLifecycle} from "./vis002c-pin-lifecycle.mjs";
const read=path=>readFile(new URL("../"+path,import.meta.url),"utf8");
const canonicalText=text=>{
  assert.doesNotMatch(text, /\r(?!\n)/, "Text pin contains a lone CR byte");
  return text.replace(/\r\n/g, "\n");
};
const gitBlob=text=>{
  const canonical=canonicalText(text);
  return createHash("sha1").update("blob "+Buffer.byteLength(canonical,"utf8")+"\0").update(canonical,"utf8").digest("hex");
};
const pin=JSON.parse(await read("design-system/pins/vis-002/context-v0.3.0/PIN.json"));
const css=await read(pin.artifact.path);
const mapText=await read(pin.mapping.path);
const manifestText=await read(pin.manifest.path);
const mapping=JSON.parse(mapText),manifest=JSON.parse(manifestText);
assert.equal(pin.schema,"M2DProductContextualTextPin/0.3");
assert.equal(pin.status,"SCOPED_RUNTIME_AUTHORIZED_AND_RELEASED");
assert.equal(pin.runtimeStatus,"PRODUCTION_VERIFIED");
assert.equal(pin.designSystem.repository,"EAKerber/MobiliPresenter2D_DesignSystem");
assert.equal(pin.designSystem.sourceCommit,"2f11ecf8948c779706a0ce0795e088d29633fb7e");
const dsSourceRoot=process.env.VIS002C_DS_SOURCE_ROOT;
if(dsSourceRoot){
 const checkedOutCommit=execFileSync("git",["-C",resolve(dsSourceRoot),"rev-parse","HEAD"],{encoding:"utf8"}).trim();
 assert.equal(checkedOutCommit,pin.designSystem.sourceCommit,"Design System checkout must match the commit pinned by Product");
 const sourceFiles=[
  ["decisions.json",null,pin.designSystem.decisionGitBlob],
  [pin.designSystem.artifactSource,pin.artifact.path,pin.designSystem.artifactGitBlob],
  [pin.designSystem.mappingDocument,pin.mapping.path,pin.designSystem.mappingGitBlob],
  [pin.designSystem.manifestSource,pin.manifest.path,pin.designSystem.manifestGitBlob]
 ];
 for(const [sourcePath,productPath,expectedBlob] of sourceFiles){
  const source=await readFile(resolve(dsSourceRoot,sourcePath),"utf8");
  assert.equal(gitBlob(source),expectedBlob,"Design System source blob changed: "+sourcePath);
  if(productPath){
   const productCopy=await read(productPath);
   assert.equal(gitBlob(productCopy),expectedBlob,"Product copy differs from pinned Design System source: "+productPath);
  }
 }
 console.log("VIS002C_DS_SOURCE_PIN_PASS commit="+checkedOutCommit);
}else{
 console.log("VIS002C_DS_SOURCE_PIN_SKIPPED set VIS002C_DS_SOURCE_ROOT for cross-repository source verification");
}
assert.equal(pin.designSystem.decisionGitBlob,"63b60f8d87327c6fd1e80c8cdf4ff832c4089bfa");
assert.equal(gitBlob(css),pin.artifact.gitBlob);
assert.equal(gitBlob(mapText),pin.mapping.gitBlob);
assert.equal(gitBlob(manifestText),pin.manifest.gitBlob);
assert.equal(pin.artifact.gitBlob,pin.designSystem.artifactGitBlob);
assert.equal(pin.mapping.gitBlob,pin.designSystem.mappingGitBlob);
assert.equal(pin.manifest.gitBlob,pin.designSystem.manifestGitBlob);
assert.equal(pin.allowedSelectorsCount,10);
assert.equal(mapping.version,"0.3.0");
assert.equal(mapping.roleRef,"VIS-002.approvedPalette.colors.textPrimary.light");
assert.equal(mapping.value,"#292723");
assert.equal(mapping.contexts.length,10);
assert.equal(manifest.version,"0.3.0");
assert.equal(manifest.token,"--ds-vis002c-long-copy-light");
assert.equal(manifest.value,"#292723");
assert.deepEqual(manifest.contexts.map(({route,selector,background})=>({route,selector,background})),
 mapping.contexts.map(({route,selector,background})=>({route,selector,background})));
assert.equal(mapping.contexts.filter(c=>c.route==="/").length,3);
assert.equal(mapping.contexts.filter(c=>c.route==="/about/").length,3);
assert.equal(mapping.contexts.filter(c=>c.route==="/how-it-works/").length,4);
assert.ok(css.includes("--ds-vis002c-long-copy-light: #292723;"));
assert.equal((css.match(/--ds-vis002c-long-copy-light:/g)||[]).length,1);
assert.doesNotMatch(css,/\bcolor\s*:/i);
assert.doesNotMatch(css,/:root\s*\{/);
const importRule='@import url("/design-system/vis002c-long-copy-light-v0.3.0.css?v=vis002c-0.3.0");';
const landing=await read("app/landing/landing.css");
const lifecycle=validateVis002cPinLifecycle(pin,{environment:pin.runtimeVerification?.environment,consumerImported:landing.startsWith(importRule),manifest,mappingContexts:mapping.contexts});
assert.equal(lifecycle,"runtime-authorized");
assert.ok(landing.startsWith(importRule),"Scoped artifact must be imported before page styles");
const pageCss={
 "app/landing/landing.css":[
  ".hero-description",
  ".environment-feature .feature-copy > p:not(.eyebrow):not(.feature-availability)",
  ".story-section > p:not(.eyebrow)"
 ],
 "app/about/about.css":[
  ".about-scale p:not(.eyebrow)",
  ".about-closing > p:not(.eyebrow):not(.about-closing__signature)",
  ".about-scale__stat > span"
 ],
 "app/how-it-works/how-it-works.css":[
  ".how-hero-note",
  ".finish-copy > p:not(.eyebrow):not(.finish-signature)",
  ".commercial-clarity > p:not(.eyebrow)",
  ".launch-card .launch-copy > p"
 ]
};
// TOK-03 reuses this already authorized shared family. Verify the actual
// declarations, not just selector names appearing somewhere in a stylesheet.
const selection=JSON.parse(await read("docs/architecture/tokens/tok-03-candidate-audit-2026-12-02.json")).currentSelection;
assert.equal(selection.token,manifest.token);
assert.equal(selection.role,manifest.roleRef);
assert.equal(selection.designSystem.contractCommit,"7a2e1f36a571248e0b68778acce10e38fe4d760b");
assert.equal(selection.designSystem.pinnedArtifact, pin.designSystem.artifactGitBlob);
const routeFor={"app/landing/landing.css":"/","app/about/about.css":"/about/",
 "app/how-it-works/how-it-works.css":"/how-it-works/"};
for(const [path,selectors] of Object.entries(pageCss)){
 const text=(await read(path)).replace(/\/\*[\s\S]*?\*\//g,"");
 const blocks=[...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter(m=>m[2].includes("var(--ds-vis002c-long-copy-light)"));
 assert.equal(blocks.length,1,path+" must have one scoped role block");
 assert.equal(blocks[0][2].trim(),"color: var(--ds-vis002c-long-copy-light);");
 const actual=blocks[0][1].split(",").map(x=>x.trim());
 assert.deepEqual(actual.sort(),selectors.map(x=>'html[data-theme="light"] '+x).sort());
 const mapped=actual.map(x=>x.replace('html[data-theme="light"] ',"").replace(".environment-feature ",""));
 assert.deepEqual(mapped.sort(),mapping.contexts.filter(c=>c.route===routeFor[path]).map(c=>c.selector).sort());
 assert.equal(selection.consumers.find(c=>c.path===path)?.route,routeFor[path]);
}
for(const [path,selectors] of Object.entries(pageCss)){
 const text=await read(path);
 for(const superseded of selectors){
 const escaped=superseded.replace(/[.*+?^\${}()|[\]\\]/g,"\\$&");
 assert.doesNotMatch(text,new RegExp(escaped+"\\s*\\{\\s*color:\\s*#705c4b","i"),path+" retains a superseded light-copy declaration");
 }
 assert.ok(text.includes("color: var(--ds-vis002c-long-copy-light);"),path+" does not consume the pinned role");
 for(const selector of selectors)assert.ok(text.includes('html[data-theme="light"] '+selector),path+" missing "+selector);
}
for(const path of ["app/index.html","app/about/index.html","app/how-it-works/index.html"]){
 const html=await read(path);
 assert.match(html,/landing\/landing\.css/,"Landing stylesheet must be present on "+path);
}
console.log("VIS002C_PRODUCT_PIN_V03_PASS contexts="+mapping.contexts.length+" dark-theme-preserved");
