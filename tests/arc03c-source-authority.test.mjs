import catalog from "../app/core/ui-copy.js";
import test from "node:test";
import assert from "node:assert/strict";
import {access,copyFile,mkdtemp,mkdir,readFile,rm,writeFile} from "node:fs/promises";
import {dirname,join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {execFile} from "node:child_process";
import {performance} from "node:perf_hooks";
import {escapeHtml,projectPages} from "../scripts/compile-primary-pages.mjs";
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const normalizeNewlines=value=>value.replace(/\r\n/g,"\n");
const SLOT="<!-- ARC03_PRIMARY_HEADER -->";
const SOURCE_INPUTS=[
 "scripts/compile-primary-pages.mjs",
 "app/core/ui-copy.js",
 "architecture/fragments/primary-header.fragment.html",
 "architecture/fragments/primary-header.routes.json",
 "architecture/pages/root.page.html",
 "architecture/pages/about.page.html",
 "architecture/pages/how-it-works.page.html",
 "architecture/pages/viewer.page.html"
];
const ISOLATED_INPUTS=[
 ...SOURCE_INPUTS,
 "architecture/generated/primary-pages.manifest.json",
 "app/index.html",
 "app/about/index.html",
 "app/how-it-works/index.html",
 "app/viewer/index.html"
];
const gate=(mode="--check",root=ROOT)=>new Promise((done,reject)=>{
 execFile(process.execPath,[join(root,"scripts/compile-primary-pages.mjs"),mode],
  {cwd:root,encoding:"utf8",timeout:20000},(error,stdout,stderr)=>{
   // A timeout, signal or process-launch failure is not evidence of rejected drift.
   if(error&&(typeof error.code!=="number"||error.killed||error.signal))return reject(error);
   done({status:error?.code??0,stdout,stderr});
  });
});
const snapshot=async(root,paths)=>Promise.all(paths.map(file=>readFile(join(root,file))));
async function runIsolatedMutation(path,mutate,mode="--check",inputs=ISOLATED_INPUTS) {
 const root=await mkdtemp(join(tmpdir(),"m2d-arc03-source-authority-"));
 try {
  const liveBefore=await snapshot(ROOT,ISOLATED_INPUTS);
  const copyStart=performance.now();
  for(const file of inputs) {
   const destination=join(root,file);
   await mkdir(dirname(destination),{recursive:true});
   await copyFile(join(ROOT,file),destination);
  }
  const copyMs=performance.now()-copyStart;
  const copyBytes=liveBefore.reduce((sum,bytes,index)=>sum+(inputs.includes(ISOLATED_INPUTS[index])?bytes.length:0),0);
  const target=join(root,path),before=await readFile(target,"utf8");
  await mutate(target,before);
  const mutation=await readFile(target,"utf8");
  const fixtureBefore=await snapshot(root,inputs);
  const result=await gate(mode,root),after=await readFile(target,"utf8");
  assert.deepEqual(await snapshot(ROOT,ISOLATED_INPUTS),liveBefore,
   "all active source, generated HTML and manifest inputs must remain byte-identical");
  assert.deepEqual(await snapshot(root,inputs),fixtureBefore,
   "the negative compiler run must leave every copied input unchanged");
  for(const file of ISOLATED_INPUTS.filter(file=>!inputs.includes(file)))
   await assert.rejects(access(join(root,file)),{code:"ENOENT"},"negative source must not create "+file);
  return {root,mutation,after,liveBefore:liveBefore[ISOLATED_INPUTS.indexOf(path)].toString("utf8"),
   liveAfter:await readFile(join(ROOT,path),"utf8"),copyMs,copyBytes,...result};
 } finally {
  await rm(root,{recursive:true,force:true});
 }
}
async function assertRejectedMutation(path,mutate,expected) {
 const r=await runIsolatedMutation(path,mutate,"--check",SOURCE_INPUTS);
 assert.notEqual(r.status,0,"the isolated invalid source must fail");
 assert.match(r.stderr,expected);
 assert.equal(r.after,r.mutation,"the check must leave the negative fixture unchanged");
 assert.equal(r.liveAfter,r.liveBefore,"the active checkout must remain unchanged");
 await assert.rejects(access(r.root),{code:"ENOENT"},"the temporary fixture must be removed");
}

test("generated public pages and provenance manifest match authoritative source",async()=>{
 const r=await projectPages();
 assert.equal(r.manifest.authority,"architecture/pages");
 assert.deepEqual(r.manifest.pages.map(x=>x.route),["/","/about/","/how-it-works/","/viewer/"]);
 assert.equal(normalizeNewlines(await readFile("architecture/generated/primary-pages.manifest.json","utf8")),r.text);
 for(const p of r.pages) {
  assert.equal(normalizeNewlines(await readFile(p.output,"utf8")),p.html);
  assert.match(p.html,p.output==="app/viewer/index.html"?/<header class="viewer-header">/:/<header class="site-header site-header--public">/);
  assert.doesNotMatch(p.html,/<!-- ARC03_PRIMARY_HEADER -->/);
  const pageSource=r.manifest.pages.find(page=>page.output===p.output).source;
  const expectedPagePointers=[...(await readFile(pageSource,"utf8")).matchAll(/\{\{(copy\.[^{}]+)\}\}/g)]
   .map(([,key])=>"/"+key.split(".").slice(1).join("/")).sort();
  const actualPagePointers=p.sourceMap
   .filter(segment=>segment.origin.kind==="catalog-key"&&segment.origin.template?.path===pageSource)
   .map(segment=>segment.origin.pointer).sort();
  assert.deepEqual(actualPagePointers,expectedPagePointers,
   "every page-copy placeholder, including Viewer, must retain catalog provenance");
 }
 const x=await gate();assert.equal(x.status,0,x.stderr);
});
test("public copy is catalog-backed and remains static in generated HTML",async()=>{
 const r=await projectPages(),expected=[
  ["/brand/homeLinkAriaLabel","Casa em Módulos, início"],
  ["/brand/logoAlt","Casa em Módulos"],
  ["/navigation/primaryLabel","Navegação principal"],
  ["/navigation/environments","Ambientes"],
  ["/navigation/howItWorks","Como funciona"],
  ["/navigation/about","Quem somos"],
  ["/navigation/contactAriaLabel","Fale conosco pelo WhatsApp"],
  ["/navigation/contact","Fale conosco"],
  ["/navigation/menu/open","Abrir menu"]
 ];
 assert.equal(r.manifest.schema,"M2DARC03CPublishedPages/3");
 assert.equal(r.manifest.copyCatalog.path,"app/core/ui-copy.js");
 for(const page of r.pages.filter(page=>page.output!=="app/viewer/index.html")) {
  const catalogScript=/<script src="\/core\/ui-copy\.js\?v=[a-zA-Z0-9._-]+"><\/script>/;
  assert.equal((page.html.match(new RegExp(catalogScript.source,"g"))||[]).length,1,
   "each generated page loads the shared catalog exactly once");
  assert.match(page.html,/<a class="brand" href="[^"]+" aria-label="Casa em Módulos, início">/);
  assert.match(page.html,/<img[^>]+alt="Casa em Módulos">/);
  assert.match(page.html,/<nav id="primaryNav" aria-label="Navegação principal">/);
  assert.match(page.html,/<button class="menu-toggle"[^>]+aria-label="Abrir menu">/,
   "the public menu control stays accessible without JavaScript");
  for(const [,label] of expected.slice(3,6))assert.ok(page.html.includes(">"+label+"</a>"),label+" must be present without JS");
  assert.match(page.html,/<a class="header-cta" href="https:\/\/wa\.me\/" aria-label="Fale conosco pelo WhatsApp"><span>Fale conosco<\/span>/,
   "contact copy stays visible, accessible, and statically available without JavaScript");
  const comparisonRowLabels=[
   ["adaptation","Adaptação"],["quality","Qualidade"],["personalization","Personalização"],
   ["cost","Custo"],["stagedPurchase","Compra por etapas"],["production","Produção"]
  ];
  const comparisonCards=[
   ["readyMade","Móveis prontos",[
    "Dimensões e configurações da linha.","Varia conforme o produto e o fabricante.","Opções oferecidas pela linha.",
    "Varia conforme produto e configuração.","Depende da linha e da disponibilidade.","Produção da linha do fabricante."
   ]],
   ["traditional","Planejados tradicionais",[
    "Projeto definido para o ambiente.","Definida por materiais, projeto e execução.","Definida durante o projeto.",
    "Varia conforme projeto, materiais e serviço.","Definida com o prestador.","Produção conforme o projeto."
   ]],
   ["modular","Casa em Módulos",[
    "Combinação de módulos estudados para o empreendimento.","Padrão de marcenaria conforme especificações do projeto.",
    "Combinações de módulos, acabamentos e acessórios disponíveis.","Busca valores acessíveis por eficiência e escala.",
    "Possibilidade prevista no modelo, conforme regras comerciais.","Organizada a partir de uma plataforma modular por empreendimento."
   ]]
  ];
  const comparisonCopy=comparisonCards.flatMap(([cardKey,cardTitle,details])=>[
   [`/comparison/cards/${cardKey}`,cardTitle],
   ...comparisonRowLabels.flatMap(([labelKey,label],index)=>[
    [`/comparison/labels/${labelKey}`,label],
    [`/comparison/details/${cardKey}/${labelKey}`,details[index]]
   ])
  ]);
  const pageCopy=page.output==="app/index.html"
   ? [["/home/hero/eyebrow","Casa em Módulos"],["/home/hero/heading/assemble","Monte."],["/home/hero/heading/choose","Escolha."],["/home/hero/heading/enjoy","Aproveite."],["/home/hero/lead","Móveis inteligentes, pensados para o seu espaço e para o seu orçamento."],["/home/hero/description","Um novo conceito em mobiliário que une projeto, fabricação e instalação em uma solução simples, prática e acessível."],["/home/benefits/miniLabel","Vantagens"],["/actions/exploreEnvironments","Conheça nossos ambientes"],["/home/hero/aboutLink","Saiba mais"],["/video/youtubeLink","Assistir no YouTube ↗"],["/home/hero/artworkAlt","Cozinha planejada com uma mão segurando um celular"],["/home/hero/video/groupLabel","Vídeo de apresentação no celular"],["/home/hero/video/playLabel","Reproduzir o vídeo de apresentação"],["/video/fullscreen/open","Abrir vídeo em tela cheia"],["/video/fullscreen/open","Abrir vídeo em tela cheia"],["/home/benefits/stripLabel","Vantagens Casa em Módulos"],["/home/environments/eyebrow","Você escolhe o que precisa"],["/home/environments/heading","A gente já sabe como fazer."],["/home/environments/carousel/previous","Ambientes anteriores"],["/home/environments/carousel/page","Página do carrossel"],["/home/environments/carousel/next","Próximos ambientes"],["/home/story/eyebrow","Simples do início ao fim"],["/home/story/heading","Do seu espaço ao ambiente pronto."],["/home/story/description","Escolha o ambiente, conheça os módulos e encontre uma solução que acompanha sua rotina."],["/home/story/action","Encontre seu ambiente "],["/brand/logoAlt","Casa em Módulos"],["/footer/tagline","Móveis modulares pensados para a vida real."], ["/home/footer/environmentsLink","Voltar aos ambientes ↑"]]
   : page.output==="app/how-it-works/index.html"
    ? [["/video/youtubeLink","Assistir no YouTube ↗"],["/video/presentationTitle","Casa em Módulos — apresentação institucional"],...comparisonCopy,["/brand/logoAlt","Casa em Módulos"],["/footer/tagline","Móveis modulares pensados para a vida real."],["/footer/homeLink","Voltar ao início da página ↑"]]
    : page.output==="app/about/index.html"
     ? [["/actions/exploreEnvironments","Conheça nossos ambientes"],["/brand/logoAlt","Casa em Módulos"],["/footer/tagline","Móveis modulares pensados para a vida real."],["/footer/homeLink","Voltar ao início da página ↑"]]
     : [];
  const pageExpected=[...expected,...pageCopy];
  let introLogo=page.output==="app/index.html";
  const mapped=page.sourceMap.filter(segment=>{
   if(segment.origin.kind!=="catalog-key")return false;
   const pointer=segment.origin.pointer;
   if(pointer.startsWith("/publicPages/"))return false;
   if(page.output==="app/how-it-works/index.html"&&pointer==="/video/fullscreen/open")return false;
   if(introLogo&&pointer==="/brand/logoAlt"){introLogo=false;return false;}
   return true;
  });
  assert.deepEqual(mapped.map(segment=>segment.origin.pointer),pageExpected.map(([pointer])=>pointer));
  for(let i=0;i<mapped.length;i++) {
   const segment=mapped[i];
   assert.equal(segment.transform,"catalog-key-substitution");
   assert.equal(segment.origin.path,"app/core/ui-copy.js");
   assert.equal(Array.from(page.html).slice(segment.output.start,segment.output.end).join(""),pageExpected[i][1]);
  }
 }
 const home=r.pages.find(page=>page.output==="app/index.html");
 assert.match(home.html,/<a class="button button-dark" href="\/#ambientes">Conheça nossos ambientes <span aria-hidden="true">→<\/span><\/a>/,
  "the environments CTA retains its route and stays usable without JavaScript");
 assert.match(home.html,/<p class="eyebrow">Casa em Módulos<\/p>\s*<h1 id="heroTitle">Monte\.<br>Escolha\.<br><em>Aproveite\.<\/em><\/h1>\s*<p class="hero-lead">Móveis inteligentes, pensados para o seu espaço e para o seu orçamento\.<\/p>\s*<p class="hero-description">Um novo conceito em mobiliário que une projeto, fabricação e instalação em uma solução simples, prática e acessível\.<\/p>/,
  "the Home hero copy remains exact and statically rendered with its original heading markup");
 assert.match(home.html,/<div class="section-heading"><p class="eyebrow">Você escolhe o que precisa<\/p><h2 id="environmentsTitle">A gente já sabe como fazer\.<\/h2><\/div>/,
  "the Home environments heading remains exact and statically rendered with its original semantics");
 assert.match(home.html,/<section class="story-section" id="como-funciona"><p class="eyebrow">Simples do início ao fim<\/p><h2>Do seu espaço ao ambiente pronto\.<\/h2><p>Escolha o ambiente, conheça os módulos e encontre uma solução que acompanha sua rotina\.<\/p><a href="\/#ambientes">Encontre seu ambiente <span aria-hidden="true">→<\/span><\/a><\/section>/,
  "the Home story section keeps its exact copy, route, trailing-space boundary, and static markup");
 assert.match(home.html,/<a href="\/about\/">Saiba mais<\/a>/,
  "the approved hero link stays visible and usable without JavaScript");
 assert.match(home.html,/role="group" aria-label="Vídeo de apresentação no celular" hidden/,
  "the hero video group keeps its exact accessible name as static HTML");
 assert.match(home.html,/id="heroPhonePoster" type="button" aria-label="Reproduzir o vídeo de apresentação"/,
  "the hero video poster keeps its exact accessible name as static HTML");
 assert.match(home.html,/id="heroPhoneFullscreen" type="button" aria-label="Abrir vídeo em tela cheia" title="Abrir vídeo em tela cheia"/,
  "the fullscreen button keeps the shared catalog label in both accessible sinks");
 assert.match(home.html,/id="previousPage" aria-label="Ambientes anteriores"[^>]*>←<\/button><div class="pagination" id="pagination" aria-label="Página do carrossel"><\/div><button type="button" id="nextPage" aria-label="Próximos ambientes">→<\/button>/,
  "the environment carousel keeps its exact three accessible labels and static controls");
 assert.match(home.html,/id="miniBenefits" aria-label="Vantagens"><\/div>/,
  "the hero benefits region keeps its exact accessible name in static HTML");
 assert.match(home.html,/<section class="benefit-strip" aria-label="Vantagens Casa em Módulos">/,
  "the benefits strip keeps its distinct accessible name in static HTML");
 assert.match(home.html,/<a href="https:\/\/www\.youtube\.com\/shorts\/hgcJ1k7lFkE" target="_blank" rel="noopener noreferrer">Assistir no YouTube ↗<\/a>/,
  "the YouTube link keeps its destination and remains usable without JavaScript");
 assert.equal(home.sourceMap.find(segment=>segment.origin.pointer==="/home/hero/aboutLink")?.origin.template.path,
  "architecture/pages/root.page.html");
 const howItWorks=r.pages.find(page=>page.output==="app/how-it-works/index.html");
 assert.match(howItWorks.html,/<a class="video-youtube-link" href="https:\/\/www\.youtube\.com\/shorts\/hgcJ1k7lFkE" target="_blank" rel="noopener noreferrer">Assistir no YouTube ↗<\/a>/,
  "the How it works YouTube link keeps its destination and remains usable without JavaScript");
 assert.match(r.pages.find(page=>page.output==="app/about/index.html").html,/<footer class="site-footer">[\s\S]*?<a href="#topo">Voltar ao início da página ↑<\/a><\/footer>/,
  "About footer links to the page top without JavaScript");
 assert.match(r.pages.find(page=>page.output==="app/about/index.html").html,/<a class="about-text-link" href="\/#ambientes">Conheça nossos ambientes<\/a>/,
  "About environments CTA retains its route and remains usable without JavaScript");
 assert.match(howItWorks.html,/<footer class="site-footer">[\s\S]*?<a href="#topo">Voltar ao início da página ↑<\/a><\/footer>/,
  "How it works footer links to the page top without JavaScript");
 for(const page of r.pages.filter(page=>page.output!=="app/viewer/index.html"))assert.match(page.html,/<footer class="site-footer"[^>]*>[\s\S]*?<span>Móveis modulares pensados para a vida real\.<\/span>/,
  "the shared footer tagline stays static and exact on every primary page");
 for(const page of r.pages)assert.doesNotMatch(page.html,/\{\{copy\.[^{}]+\}\}/,
  "generated HTML contains no unresolved page-copy placeholders");
});
test("catalog text escapes HTML-sensitive characters",()=>{
 assert.equal(escapeHtml(`&<>"'`),"&amp;&lt;&gt;&quot;&#39;");
});
test("generated-page drift fails closed in independent parallel isolated fixtures",async(t)=>{
 const htmlPath="app/about/index.html",htmlBefore=await readFile(join(ROOT,htmlPath),"utf8");
 const manifestPath="architecture/generated/primary-pages.manifest.json";
 const manifestBefore=await readFile(join(ROOT,manifestPath),"utf8");
 const [html,manifest]=await Promise.all([
  runIsolatedMutation(htmlPath,
   (target,before)=>writeFile(target,before+"\n<!-- MANUAL_DRIFT -->\n"),"--build"),
  runIsolatedMutation(manifestPath,
   (target,before)=>writeFile(target,before+" \n"))
 ]);
 assert.notEqual(html.root,manifest.root,"parallel negative proofs must not share a worktree");
 assert.notEqual(html.status,0);
 assert.match(html.stderr,/Generated HTML drift/);
 assert.equal(html.after,html.mutation,"the compiler must not overwrite the negative fixture");
 assert.equal(html.liveAfter,htmlBefore,"the active checkout must remain unchanged");
 await assert.rejects(access(html.root),{code:"ENOENT"},"the temporary fixture must be removed");
 for(const [label,result] of [["html",html],["manifest",manifest]])
  t.diagnostic(label+" isolated copy: "+result.copyBytes+" bytes in "+result.copyMs.toFixed(1)+" ms");
 assert.notEqual(manifest.status,0);
 assert.match(manifest.stderr,/Generated manifest drift/);
 assert.equal(manifest.after,manifest.mutation,"the check must leave the negative fixture unchanged");
 assert.equal(manifest.liveAfter,manifestBefore,"the active checkout must remain unchanged");
 await assert.rejects(access(manifest.root),{code:"ENOENT"},"the temporary fixture must be removed");
});
test("compiler rejects unsafe and out-of-scope sources in isolated fixtures",async()=>{
 for(const [change,expected] of [
  [config=>{config.routes[1].route="/";},/Unsafe or duplicate primary route/],
  [config=>{config.routes[1].route="/admin/";},/Unsafe or duplicate primary route/],
  [config=>{config.routes[1].source="../../app/admin.html";},/Unsafe primary page source/]
 ]) {
  await assertRejectedMutation("architecture/fragments/primary-header.routes.json",
   async(target)=>{
    const config=JSON.parse(await readFile(target,"utf8"));
    change(config);
    await writeFile(target,JSON.stringify(config,null,2)+"\n");
   },expected);
 }

 await assertRejectedMutation("architecture/fragments/primary-header.routes.json",
  async(target)=> {
   const config=JSON.parse(await readFile(target,"utf8"));
   config.routes[0].brandHref="javascript:alert(1)";
   await writeFile(target,JSON.stringify(config,null,2)+"\n");
  },/Unsafe static link: brandHref/);
 await assertRejectedMutation("architecture/pages/root.page.html",
  (target,before)=>writeFile(target,before+"\n"+SLOT+"\n"),
  /Exactly one header slot required/);
 await assertRejectedMutation("architecture/pages/root.page.html",
  (target,before)=>writeFile(target,before+'\n<header class="site-header site-header--public"></header>\n'),
  /Duplicate authorial header/);
 await assertRejectedMutation("architecture/pages/root.page.html",
  (target,before)=>writeFile(target,before+'\n<header class="viewer-header"></header>\n'),
  /NAV-005 excluded/);
 await assertRejectedMutation("architecture/pages/root.page.html",
  (target,before)=>writeFile(target,before.replace("{{copy.home.hero.aboutLink}}","{{copy.home.hero.unapproved}}")),
  /Page copy placeholder is not approved/);
 await assertRejectedMutation("architecture/pages/viewer.page.html",
  (target,before)=>writeFile(target,before.replace('class="viewer-header"','class="site-header"')),
  /Viewer must retain its independent header/);
 await assertRejectedMutation("architecture/pages/viewer.page.html",
  (target,before)=>writeFile(target,before+'\n<header class="viewer-header"></header>\n'),
  /Viewer must have exactly one header/);
 await assertRejectedMutation("architecture/pages/viewer.page.html",
  (target,before)=>writeFile(target,before.replace("{{copy.viewer.shell.heading}}","{{copy.viewer.shell.unapproved}}")),
  /Page copy placeholder is not approved/);
 await assertRejectedMutation("architecture/fragments/primary-header.routes.json",
  async(target)=> {
   const config=JSON.parse(await readFile(target,"utf8"));
   config.status="EXPERIMENTAL_BUILD_TIME_ONLY_NOT_PUBLISHED";
   await writeFile(target,JSON.stringify(config,null,2)+"\n");
  },/BUILD_AUTHORITATIVE_ARC03C/);
 await assertRejectedMutation("app/core/ui-copy.js",
  (target,before)=>writeFile(target,before.replace('howItWorks: "Como funciona"','howItWorks: " "')),
  /Catalog entry must not be blank/);
 await assertRejectedMutation("app/core/ui-copy.js",
  (target,before)=>writeFile(target,before.replace('schema: "M2DUIStringCatalog/1"','schema: "M2DUIStringCatalog/99"')),
  /Unsupported UI copy catalog schema/);
 await assertRejectedMutation("app/core/ui-copy.js",
  (target,before)=>writeFile(target,before.replace('locale: "pt-BR"','locale: "en-US"')),
  /requires pt-BR copy/);
});
test("Viewer NAV-005 stays independently authored",async()=>{
 const html=await readFile("app/viewer/index.html","utf8");
 assert.match(html,/<header class="viewer-header">/);
 assert.doesNotMatch(html,/<header class="site-header/);
 const viewer=(await projectPages()).pages.find(page=>page.output==="app/viewer/index.html");
 assert.equal(viewer.html,normalizeNewlines(html));
 assert.match(viewer.html,/aria-label="Casa em Módulos — início"/);
 assert.match(viewer.html,/<nav id="primaryNav" class="viewer-header__nav" aria-label="Navegação pública">/);
 assert.match(viewer.html,/<h1>Cozinha Casa em Módulos<\/h1>/);
 assert.match(viewer.html,/<a href="\/">Voltar aos ambientes ↑<\/a>/);
 assert.ok(viewer.sourceMap.some(segment=>segment.origin.pointer==="/viewer/shell/heading"));
 assert.doesNotMatch(viewer.html,/\{\{copy\./);
});

// CMP-002/003: ensure the real compiler cannot rewrite private shells, and
// the editorial controllers do not acquire the shared navigation's selectors.
test("public compilation leaves private route shells untouched",async()=>{
 const privatePaths=["app/config/index.html","app/admin.html","app/access/index.html","app/access/manage.html"];
 const root=await mkdtemp(join(tmpdir(),"m2d-public-private-isolation-"));
 try {
  for(const file of [...ISOLATED_INPUTS,...privatePaths]) {
   const destination=join(root,file);
   await mkdir(dirname(destination),{recursive:true});
   await copyFile(join(ROOT,file),destination);
  }
  const before=await Promise.all(privatePaths.map(file=>readFile(join(root,file))));
  const result=await gate("--build",root);
  assert.equal(result.status,0,result.stderr);
  for(let i=0;i<privatePaths.length;i++)assert.deepEqual(await readFile(join(root,privatePaths[i])),before[i],privatePaths[i]+" is not a compiler output");
 } finally {await rm(root,{recursive:true,force:true});}
});
test("public editorial scripts do not own the shared menu selectors",async()=>{
 const paths=["app/landing/landing.js","app/about/about.js","app/how-it-works/how-it-works.js"];
 for(const path of paths){
  const code=await readFile(join(ROOT,path),"utf8");
  assert.doesNotMatch(code,/\b(?:menuToggle|primaryNav|menu-open)\b/,path+" must not own shared header state");
 }
});

test("public metadata and accessible illustrations retain page-specific catalog provenance",async()=>{
 const {pages}=await projectPages();
 const specs={
  "app/index.html":{page:"home",labels:["introLabel","introWords","moreInformationLabel",...["heading","searchLabel","search","campaign","room","viewer","configure"].map(key=>"campaignBrowser/"+key)]},
  "app/about/index.html":{page:"about",labels:["productionExperienceLabel"]},
  "app/how-it-works/index.html":{page:"howItWorks",labels:["studyAspects","receivingOptions","launchNotice","launchDuration"],
   images:["openingRoom","moduleDimensions","floorPlan","wallCabinet","tallUnit","sinkBase","twoDoorCabinet","moduleComposition","panels","platform","repeatedModules","sheetCutting","spaceStudy","inspection","finishSamples","linearHandles","knobHandles","closingRoom"]}
 };
 for(const [output,{page,labels,images=[]}] of Object.entries(specs)){
  const result=pages.find(p=>p.output===output),prefix="/publicPages/"+page+"/";
  const expected=["description","title",...labels,...images.map(key=>"images/"+key)].map(key=>prefix+key);
  const mapped=result.sourceMap.filter(s=>s.origin.kind==="catalog-key"&&s.origin.pointer.startsWith(prefix)&&!s.origin.pointer.startsWith(prefix+"editorial/"));
  assert.deepEqual(new Set(mapped.map(s=>s.origin.pointer)),new Set(expected),output);
  assert.equal(mapped.length,expected.length,output+" has one source for each field");
  for(const segment of mapped){
   const key=segment.origin.pointer.slice(prefix.length),value=key.split("/").reduce((node,part)=>node[part],catalog.publicPages[page]);
   const chars=Array.from(result.html),start=segment.output.start,end=segment.output.end;
   assert.equal(chars.slice(start,end).join(""),escapeHtml(value),segment.origin.pointer);
   const before=chars.slice(Math.max(0,start-100),start).join("");
   const campaignSinks={heading:'<h2 id="campaignBrowserTitle">',searchLabel:"<label>",search:'<button type="submit">',campaign:"<label>",room:"<label>",viewer:"<a data-viewer hidden>",configure:"<a data-config hidden>"};
   const sink=key.startsWith("campaignBrowser/")?campaignSinks[key.split("/")[1]]:key==="description"?'content="':key==="title"?"<title>":key.startsWith("images/")?'alt="':'aria-label="';
   assert.ok(before.endsWith(sink),segment.origin.pointer+" retains its intended sink");
  }
 }
});


// CMP-019: the permanent route contract covers every published HTML shell.
test("route composition declarations match compiler ownership and script-free boundaries",async()=>{
 const readme=await readFile(join(ROOT,"README.md"),"utf8");
 const section=readme.split("## Route composition")[1].split("## Public source")[0];
 const routes=[
  ["/","app/index.html","Generated editorial HTML",true],
  ["/about/","app/about/index.html","Generated editorial HTML",true],
  ["/how-it-works/","app/how-it-works/index.html","Generated editorial HTML",true],
  ["/viewer/","app/viewer/index.html","Independently authored header",true],
  ["/config/","app/config/index.html","Authored private shell",false],
  ["/admin.html","app/admin.html","Authored private shell",false],
  ["/access/","app/access/index.html","Authored private shell",false],
  ["/access/manage.html","app/access/manage.html","Authored private shell",false]
 ];
 const {pages}=await projectPages();
 const outputs=new Set(pages.map(page=>page.output));
 assert.deepEqual(outputs,new Set(routes.filter(([, , ,compiled])=>compiled).map(([,path])=>path)));
 for(const [route,path,strategy,compiled] of routes){
  const tick=String.fromCharCode(96);
  const row=section.split("\n").find(line=>line.startsWith("| "+tick+route+tick+" |"));
  assert.ok(row?.includes(strategy),route+" declares its owner");
  const html=await readFile(join(ROOT,path),"utf8");
  assert.match(html,/<h1\b/i,path+" has a static heading");
  if(!compiled) assert.match(html,/<noscript>[\s\S]*?JavaScript/i,path+" explains the runtime requirement");
  if(route==="/viewer/") assert.match(html,/<header class="viewer-header">/);
 }
});

test("public editorial and accessible copy retain catalog ownership", async () => {
 const inventory=JSON.parse(await readFile(join(ROOT,"architecture/arc13/ui-text-candidates.json"),"utf8"));
 for(const source of ["app/index.html","app/about/index.html","app/how-it-works/index.html"]) {
  const entries=inventory.entries.filter(entry=>entry.source===source);
  const residual=entries.filter(entry=>{
   const origin=entry.authoring?.origin;
   return origin?.kind==="page" &&
    (entry.sink.startsWith("text:") || ["attribute:aria-label","attribute:alt","attribute:title"].includes(entry.sink)) &&
    /\p{L}/u.test(entry.value||"");
  });
  assert.deepEqual(residual.map(entry=>[entry.line,entry.sink,entry.value]),[],
   source+" has no unowned editorial or accessible text");
  assert.ok(entries.some(entry=>entry.authoring?.origin?.kind==="catalog-key" &&
   entry.authoring.origin.pointer.includes("/editorial/")),source+" exposes editorial catalog provenance");
 }
});


test("shared styles resolve to one cache identity per resource across page shells",async()=>{
 const pages=[
  ["/","app/index.html"],["/about/","app/about/index.html"],
  ["/how-it-works/","app/how-it-works/index.html"],["/viewer/","app/viewer/index.html"],
  ["/access/","app/access/index.html"],["/access/manage.html","app/access/manage.html"],
  ["/admin.html","app/admin.html"],["/config/","app/config/index.html"]
 ];
 const identities=new Map();
 for(const [route,file] of pages){
  const html=await readFile(join(ROOT,file),"utf8");
  const links=[...html.matchAll(/<link\b[^>]*href="([^"]+)"[^>]*>/gi)]
   .map(match=>new URL(match[1],"https://local.invalid"+route));
  const required=["/ui-theme.css"];
  if(!["/admin.html","/config/"].includes(route))required.push("/public-theme.css");
  if(["/","/about/","/how-it-works/"].includes(route))required.push("/landing/landing.css");
  for(const resource of required){
   const matches=links.filter(url=>url.pathname===resource);
   assert.equal(matches.length,1,route+" loads "+resource+" once");
   const url=matches[0];assert.ok(url.search,resource+" has a cache version");
   const identity=url.pathname+url.search;
   assert.equal(identities.get(resource)||identity,identity,resource+" uses one version");
   identities.set(resource,identity);
  }
 }
});


test("public static visible and accessible language has catalog authority",async()=>{
 const sources=SOURCE_INPUTS.filter(path=>path.endsWith(".html"));
 const tokens=/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->|<[^>]+>|[^<]+/gi;
 const copy=/{{copy\.([A-Za-z0-9_.]+)}}/g;
 const check=(value,location)=>{
  for(const match of value.matchAll(copy)){
   const resolved=match[1].split(".").reduce((node,key)=>node?.[key],catalog);
   assert.equal(typeof resolved,"string",location+" resolves "+match[0]);
  }
  const remainder=value.replace(copy,"").replace(/&(?:#\d+|#x[\da-f]+|[a-z]+);/gi,"");
  assert.doesNotMatch(remainder,/\p{L}/u,location+" contains unowned static language");
 };
 for(const source of sources){
  const html=await readFile(join(ROOT,source),"utf8");
  for(const [token] of html.matchAll(tokens)){
   if(/^<(?:script|style)\b/i.test(token)||token.startsWith("<!--"))continue;
   if(!token.startsWith("<")){check(token,source+" text");continue;}
   const attrs=/\s(alt|aria-label|aria-description|title|placeholder)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
   for(const match of token.matchAll(attrs))check(match[2]??match[3],source+" "+match[1]);
   if(/^<meta\b/i.test(token)&&/\bname=["']description["']/i.test(token)){
    const content=token.match(/\bcontent\s*=\s*["']([^"']*)["']/i);
    assert.ok(content,source+" description has content");check(content[1],source+" description");
   }
  }
 }
});
