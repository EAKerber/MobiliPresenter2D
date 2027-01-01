const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const vm = require("node:vm");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../app");
const sandbox = { window: {} };
vm.createContext(sandbox);
for (const file of ["data/scene-data.js", "data/catalog-data.js", "data/mock-price-book.js"]) {
  vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), sandbox);
}
const { CASA_EM_MODULOS_SCENE: scene, CASA_EM_MODULOS_CATALOG: catalog, CASA_EM_MODULOS_PRICE_BOOK: priceBook } = sandbox.window;
const defaults = require(path.join(root, "data/configurator-settings.js"));
const config = require(path.join(root, "core/configuration.js"));
const published = config.createDefaultAdministration(defaults, catalog, priceBook, scene);
const identity = 'const user={id:"test",email:"admin@example.test",roles:["admin"],app_metadata:{roles:["admin"]}}; export async function getUser(){return user} export async function handleAuthCallback(){return null} export function onAuthChange(){} export async function login(){return user} export async function requestPasswordRecovery(){} export async function recoverPassword(){return user} export async function acceptInvite(){return user} export async function updateUser(){return user}';
const commercial = require(path.join(root, "core/commercial-resources.js"));
let commercialState = {revision:0,resources:null};
let commercialWrites=0;
let assignmentState={revision:0,assignments:[]};
let assignmentConflict=false;
let campaignState = { revision:0, catalog:null };
let campaignWrites = 0;
let conflict = false;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const json = value => { res.writeHead(200, {"Content-Type":"application/json"}); res.end(JSON.stringify(value)); };
  if(url.pathname==="/api/commercial-assignments"){
    if(req.method==="GET")return json(assignmentState);
    if(req.method==="PUT"){
      let body="";req.on("data",chunk=>{body+=chunk;});req.on("end",()=>{
        const input=JSON.parse(body);
        if(assignmentConflict||input.expectedRevision!==assignmentState.revision){res.writeHead(409);return res.end("{}");}
        assignmentState={revision:assignmentState.revision+1,assignments:input.assignments};json(assignmentState);
      });return;
    }
  }
  if (url.pathname === "/api/commercial-resources") {
    const choices={campaigns:[{id:"camp-1",name:"Campanha teste"}],collections:[{id:"collection-1",revision:1}]};
    if(req.method==="GET")return json({...commercialState,choices});
    if(req.method==="PUT"){
      let body=""; req.on("data",chunk=>{body+=chunk;}); req.on("end",()=>{
        const input=JSON.parse(body), resources=structuredClone(input.resources);
        if(input.expectedRevision!==commercialState.revision){res.writeHead(409);return res.end("{}");}
        for(const kind of ["policies","templates"])for(const row of resources[kind])
          if(row.status==="approved" && row.approval===null)row.approval={actorId:"admin-test",at:"2027-01-01T00:00:00.000Z"};
        if(!commercial.validResources(resources)){res.writeHead(422);return res.end(JSON.stringify({error:"invalid_resources"}));}
        commercialWrites++;commercialState={revision:commercialState.revision+1,resources};json({...commercialState,choices});
      });return;
    }
  }
  if (url.pathname === "/api/campaign-catalog") {
    if (req.method === "GET") return json(campaignState);
    if (req.method === "PUT") {
      let body = "";
      req.on("data", chunk => { body += chunk; });
      req.on("end", () => {
        campaignWrites++;
        const input = JSON.parse(body);
        if (conflict || input.expectedRevision !== campaignState.revision) {
          res.writeHead(409, {"Content-Type":"application/json"}); return res.end(JSON.stringify({error:"revision_conflict"}));
        }
        campaignState = {revision:campaignState.revision+1,catalog:input.catalog}; json(campaignState);
      });
      return;
    }
  }
  if (url.pathname === "/api/admin-bootstrap") return json({ priceBook });
  if (url.pathname === "/api/configuration") return json(published);
  if (url.pathname === "/__identity_stub__.js") { res.writeHead(200, {"Content-Type":"text/javascript"}); return res.end(identity); }
  if (url.pathname === "/admin-test.html") {
    let html = fs.readFileSync(path.join(root, "admin.html"), "utf8");
    html = html.replace("</head>", '<script type="importmap">{"imports":{"@netlify/identity":"/__identity_stub__.js"}}</script></head>')
      .replace(/<script type="module" src="admin\/admin\.bundle\.js[^"]*"><\/script>/, '<script type="module" src="admin/admin.js"></script>')
      .replace(/<script type="module" src="\/core\/private-navigation\.bundle\.js[^"]*"><\/script>/, "");
    res.writeHead(200, {"Content-Type":"text/html"}); return res.end(html);
  }
  const file = path.resolve(root, "." + decodeURIComponent(url.pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  const ext = path.extname(file);
  res.writeHead(200, {"Content-Type": ({".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".html":"text/html"})[ext] || "application/octet-stream"});
  fs.createReadStream(file).pipe(res);
});
(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({headless:true, executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  try {
    for (const viewport of [{width:1280,height:800},{width:390,height:740},{width:320,height:256}]) {
      campaignState = {revision:0,catalog:null}; commercialState={revision:0,resources:null}; assignmentState={revision:0,assignments:[]}; assignmentConflict=false; conflict=false;
      const context = await browser.newContext({viewport, hasTouch: viewport.width < 500, isMobile: viewport.width < 500});
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto("http://127.0.0.1:" + server.address().port + "/admin-test.html");
      await page.locator("#editorPanel").waitFor({state:"visible"});
      const nav=page.locator("[data-admin-navigation]");
      assert.equal(await nav.evaluate(n=>getComputedStyle(n).position),viewport.height <= 480 ? "static" : "sticky");
      if (viewport.height <= 480) {
        await page.locator("#addStageButton").evaluate(n=>n.scrollIntoView({block:"start"}));
        const bounds = await nav.evaluate(n=>({bottom:n.getBoundingClientRect().bottom, scroll:window.scrollY}));
        const controlTop = await page.locator("#addStageButton").evaluate(n=>n.getBoundingClientRect().top);
        assert.ok(bounds.scroll > 0 && bounds.bottom <= controlTop, "navigation does not cover the editor");
        await context.close();
        continue;
      }
      for(const theme of ["light","dark"]){
        await page.evaluate(t=>{document.documentElement.dataset.theme=t;},theme);
        await page.locator("[data-admin-nav-collapse]").focus();
        await page.keyboard.press("Tab"); await page.keyboard.press("Shift+Tab");
        assert.equal(await page.locator("[data-admin-nav-collapse]").evaluate(n=>getComputedStyle(n).outlineStyle!=="none"),true);
        assert.equal(await nav.evaluate(n=>getComputedStyle(n).backgroundColor!=="rgba(0, 0, 0, 0)"),true);
        // Native selects and details summaries need the same visible focus as buttons.
        const expectedFocus = theme === "light" ? "rgb(104, 77, 30)" : "rgb(224, 196, 120)";
        for (const control of [page.locator("#stageKindInput"), page.locator("[data-hierarchy-choice-list] summary").first()]) {
          await control.focus(); await page.keyboard.press("Tab"); await page.keyboard.press("Shift+Tab");
          const ring = await control.evaluate(n => { const css=getComputedStyle(n); return [n.matches(":focus-visible"),css.outlineStyle,css.outlineColor]; });
          assert.deepEqual(ring,[true,"solid",expectedFocus],theme+" native control focus");
        }
        const selectedTab=page.locator('[data-admin-tab][aria-selected="true"]');
        await selectedTab.focus(); await page.keyboard.press("Tab"); await page.keyboard.press("Shift+Tab");
        assert.equal(await selectedTab.evaluate(n=>getComputedStyle(n).outlineOffset),"-3px","scrolling tabs keep focus inside");
      }

      if (viewport.width === 1280) {
        await page.locator('[data-admin-group="technical"]').click();
        await page.locator('[data-admin-tab="objects"]').click();
        const title = page.locator("#objectsList [data-object-title]").first();
        const original = await title.inputValue();
        await title.fill("Rascunho de teste");
        page.once("dialog", dialog => dialog.dismiss());
        await page.locator("#reloadPublishedButton").click();
        assert.equal(await title.inputValue(), "Rascunho de teste", "cancel preserves draft");
        await page.route("**/api/configuration", route => route.fulfill({status:503, body:"unavailable"}));
        page.once("dialog", dialog => dialog.accept());
        await page.locator("#reloadPublishedButton").click();
        await page.getByText("Não foi possível recarregar a publicação. O rascunho foi preservado.").waitFor();
        assert.equal(await title.inputValue(), "Rascunho de teste", "failed read preserves draft");
        await page.unroute("**/api/configuration");
        page.once("dialog", dialog => dialog.accept());
        await page.locator("#reloadPublishedButton").click();
        await page.getByText("Publicação recarregada. Nenhuma alteração foi publicada.").waitFor();
        assert.equal(await title.inputValue(), original, "successful read restores published values");
        await page.locator('[data-admin-group="management"]').click();
      }
      const group = id => page.locator('[data-admin-group="' + id + '"]');
      const tab = id => page.locator('[data-admin-tab="' + id + '"]');
      await group("technical").click();
      assert.equal(await tab("objects").isVisible(), true);
      assert.equal(await tab("pricing").isVisible(), false);
      await tab("objects").focus(); await page.keyboard.press("ArrowRight");
      assert.equal(await tab("finishes").getAttribute("aria-selected"), "true");
      await page.locator("[data-admin-favorite-toggle]").focus(); await page.keyboard.press("Enter");
      assert.equal(await page.locator("[data-admin-favorite-toggle]").getAttribute("aria-pressed"), "true");
      if (viewport.width < 500) {
        const cdp = await context.newCDPSession(page);
        const touchTab = async target => {
          await target.scrollIntoViewIfNeeded();
          const box = await target.boundingBox();
          assert.ok(box);
          const point = {x:box.x+box.width/2,y:box.y+box.height/2};
          await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
          await page.waitForTimeout(900);
          await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
        };
        await touchTab(tab("objects"));
        assert.equal(await tab("finishes").getAttribute("aria-selected"), "true", "long press does not select");
        assert.equal(await page.locator("[data-admin-favorites] button").count(), 2, "long press favorites inactive tab");
        await touchTab(tab("objects"));
        assert.equal(await page.locator("[data-admin-favorites] button").count(), 1, "long press removes favorite");
        await cdp.detach();
      }
      await group("commercial").click();
      assert.equal(await tab("pricing").getAttribute("aria-selected"), "true");
      await page.locator("[data-admin-favorites] button").click();
      assert.equal(await tab("finishes").getAttribute("aria-selected"), "true");
      const collapse = page.locator("[data-admin-nav-collapse]");
      await collapse.click(); assert.equal(await page.locator("#adminSectionNavigation").isVisible(), false);
      await collapse.click(); assert.equal(await page.locator("#adminSectionNavigation").isVisible(), true);
      await page.reload(); await page.locator("#editorPanel").waitFor({state:"visible"});
      assert.equal(await page.locator("[data-admin-favorites] button").count(), 1);
      await page.locator("[data-admin-favorites] button").click();
      await page.locator("[data-admin-favorite-toggle]").click();
      assert.equal(await page.locator("[data-admin-favorites]").isVisible(), false);
      await group("technical").click(); await tab("finishes").click();
      // A real material picker scrolls independently, then hands wheel
      // scrolling back to the page at its boundary.
      const picker = page.locator("details.multi-picker").first();
      await picker.locator("summary").click();
      const list = picker.locator(".multi-picker__list");
      const metrics = await list.evaluate(n=>({height:n.clientHeight, content:n.scrollHeight}));
      assert.ok(metrics.content > metrics.height, "fixture has an overflowing picker");
      await list.hover();
      const outerBefore = await page.evaluate(()=>window.scrollY);
      await page.mouse.wheel(0, 140);
      await page.waitForFunction(n=>n.scrollTop > 0, await list.elementHandle());
      assert.equal(await page.evaluate(()=>window.scrollY), outerBefore, "wheel scrolls the inner list first");
      const lastOption = list.locator("input").last();
      await lastOption.focus();
      assert.equal(await lastOption.evaluate(n=>document.activeElement===n), true, "keyboard reaches last option");
      assert.ok(await list.evaluate(n=>n.scrollTop > 0), "focus scrolls the inner list");
      await list.evaluate(n=>{n.scrollTop=n.scrollHeight;});
      await list.hover();
      const boundaryOuter = await page.evaluate(()=>window.scrollY);
      await page.mouse.wheel(0, 500);
      await page.waitForFunction(y=>window.scrollY > y, boundaryOuter);
      await picker.locator("summary").click();
      await group("management").click(); await tab("campaigns").click();
      const editor = page.locator("[data-campaign-editor]");
      await editor.getByText("Nenhum catálogo publicado.").waitFor();
      const writesBefore = campaignWrites;
      await editor.getByRole("button",{name:"Adicionar registro"}).click();
      const campaign = editor.getByRole("group",{name:"Campanhas",exact:true});
      await campaign.getByLabel("Identificador",{exact:true}).fill("camp-1");
      await campaign.getByLabel("Nome",{exact:true}).fill("Campanha teste");
      await campaign.getByLabel("Fuso horário IANA").fill("America/Sao_Paulo");
      const period = campaign.getByRole("group",{name:"Vigência original"});
      await period.getByLabel("Início").fill("2027-01-01"); await period.getByLabel("Fim").fill("2027-12-31");
      await campaign.getByRole("group",{name:"Endereços"}).getByRole("button",{name:"Adicionar"}).click();
      const address=campaign.getByRole("group",{name:"Endereços"});
      await address.getByLabel("Identificador").fill("addr-1");
      for (const [label,value] of Object.entries({Logradouro:"Rua Teste",Número:"1",Cidade:"São Paulo","UF ou região":"SP",CEP:"01000-000"})) await address.getByLabel(label,{exact:true}).fill(value);
      await editor.getByRole("button",{name:"Validar rascunho"}).click();
      await editor.getByText("Rascunho válido.").waitFor();
      assert.equal(campaignWrites,writesBefore);
      await editor.getByRole("button",{name:"Publicar catálogo"}).click();
      assert.equal(campaignWrites,writesBefore);
      await editor.getByRole("button",{name:"Confirmar publicação"}).click();
      await editor.getByText("Publicação confirmada.").waitFor();
      assert.equal(campaignWrites,writesBefore+1);
      assert.equal(campaignState.catalog.campaigns[0].revision,1);
      // Link a development to the draft campaign and its explicit address.
      await editor.getByRole("combobox",{name:"Tipo de registro"}).selectOption("developments");
      await editor.getByRole("button",{name:"Adicionar registro"}).click();
      const development=editor.getByRole("group",{name:"Empreendimentos",exact:true});
      await development.getByLabel("Identificador",{exact:true}).fill("dev-1");
      await development.getByLabel("ID da campanha").selectOption("camp-1");
      assert.equal(await development.getByLabel("ID do endereço na campanha").locator("option").count(),2);
      await development.getByLabel("ID do endereço na campanha").selectOption("addr-1");
      await development.getByLabel("Nome",{exact:true}).fill("Empreendimento teste");
      await development.getByRole("button",{name:"Remover registro"}).click();
      // Draft references expose only revisions belonging to the selected scope.
      const type=editor.getByRole("combobox",{name:"Tipo de registro"});
      await type.selectOption("collections");
      await editor.getByRole("button",{name:"Adicionar registro"}).click();
      const collection=editor.getByRole("group",{name:"Coleções",exact:true});
      await collection.getByLabel("Identificador",{exact:true}).fill("k1");
      await type.selectOption("priceBooks");
      await editor.getByRole("button",{name:"Adicionar registro"}).click();
      const book=editor.getByRole("group",{name:"Tabelas de preços",exact:true});
      await book.getByLabel("ID da campanha").selectOption("camp-1");
      await book.getByLabel("ID da coleção").selectOption("k1");
      await book.getByLabel("Revisão da coleção").selectOption("1");
      await book.getByLabel("Revisão",{exact:true}).fill("2");
      await type.selectOption("bindings");
      await editor.getByRole("button",{name:"Adicionar registro"}).click();
      const binding=editor.getByRole("group",{name:"Vínculos",exact:true});
      await binding.getByLabel("ID da campanha").selectOption("camp-1");
      await binding.getByLabel("ID da coleção").selectOption("k1");
      await binding.getByLabel("Revisão da coleção").selectOption("1");
      assert.deepEqual(await binding.getByLabel("Revisão da tabela de preços").locator("option").evaluateAll(
        options=>options.map(option=>option.value)),["","2"]);
      await binding.getByLabel("Revisão da tabela de preços").selectOption("2");
      // Discard the synthetic incomplete records without publishing.
      await editor.getByRole("button",{name:"Remover registro"}).click();
      await type.selectOption("priceBooks");
      await editor.getByRole("combobox",{name:"Registro",exact:true}).selectOption("0");
      await editor.getByRole("button",{name:"Remover registro"}).click();
      await type.selectOption("collections");
      await editor.getByRole("combobox",{name:"Registro",exact:true}).selectOption("0");
      await editor.getByRole("button",{name:"Remover registro"}).click();
      await editor.getByRole("combobox",{name:"Tipo de registro"}).selectOption("campaigns");
      await editor.getByRole("combobox",{name:"Registro",exact:true}).selectOption("0");
      await campaign.getByLabel("Nome",{exact:true}).fill("Nome alterado");
      conflict=true;
      await editor.getByRole("button",{name:"Publicar catálogo"}).click();
      await editor.getByRole("button",{name:"Confirmar publicação"}).click();
      await editor.getByText(/Conflito de revisão/).waitFor();
      assert.equal(await editor.getByRole("button",{name:"Publicar catálogo"}).isDisabled(),true);
      conflict=false;
      page.once("dialog", dialog => dialog.accept());
      await editor.getByRole("button",{name:"Recarregar catálogo"}).click();
      await editor.getByText("Catálogo carregado.").waitFor();
      await group("commercial").click(); await tab("commercial-resources").click();
      const resources=page.locator("[data-commercial-resources]");
      await resources.getByText("Nenhum recurso publicado.").waitFor();
      await resources.getByRole("button",{name:"Adicionar registro"}).click();
      const client=resources.getByRole("group",{name:"Clientes"});
      await client.getByLabel("Identificador").fill("client-1"); await client.getByLabel("Nome").fill("Cliente teste");
      await client.getByLabel("Ativo").check(); await client.getByLabel(/Campanha teste/).check();
      const before=commercialWrites;
      await resources.getByRole("button",{name:"Publicar recursos"}).click();
      assert.equal(commercialWrites,before);
      await resources.getByRole("button",{name:"Confirmar publicação"}).click();
      await resources.getByText("Publicação confirmada.").waitFor();
      assert.equal(commercialState.resources.clients[0].id,"client-1");
      await resources.getByRole("combobox",{name:"Registro",exact:true}).selectOption("0");
      await client.getByRole("button",{name:"Criar nova versão"}).click();
      await client.getByLabel("Nome").fill("Cliente revisado");
      await resources.getByRole("combobox",{name:"Tipo de recurso"}).selectOption("templates");
      await resources.getByRole("button",{name:"Adicionar registro"}).click();
      const template=resources.getByRole("group",{name:"Modelos de contrato"});
      await template.getByLabel("Identificador",{exact:true}).fill("template-1");
      await template.getByLabel("Campanha").selectOption("camp-1");
      await template.getByRole("button",{name:"Adicionar seção"}).click();
      await template.getByLabel("Identificador da seção").fill("section-1");
      await template.getByLabel("Título").fill("Condições");
      await template.getByRole("button",{name:"Adicionar cláusula"}).click();
      await template.getByLabel("Identificador da cláusula").fill("clause-1");
      await template.getByLabel("Texto",{exact:true}).fill("Olá {{clientName}}");
      await template.getByRole("button",{name:"Adicionar cláusula"}).click();
      await template.getByLabel("Identificador da cláusula").nth(1).fill("clause-2");
      await template.getByLabel("Texto",{exact:true}).nth(1).fill("Segunda");
      await template.getByRole("button",{name:"Mover cláusula para cima"}).nth(1).click();
      assert.equal(await template.getByLabel("Identificador da cláusula").first().inputValue(),"clause-2");
      assert.equal(await page.evaluate(()=>document.activeElement.dataset.templateOrder),"clause:0:0");
      await template.getByRole("button",{name:"Adicionar seção"}).click();
      await template.getByLabel("Identificador da seção").nth(1).fill("section-2");
      await template.getByLabel("Título").nth(1).fill("Segunda seção");
      await template.getByRole("button",{name:"Mover seção para cima"}).nth(1).click();
      assert.equal(await template.getByLabel("Identificador da seção").first().inputValue(),"section-2");
      assert.equal(await page.evaluate(()=>document.activeElement.dataset.templateOrder),"section:0");
      const writesBeforePreview=commercialWrites;
      await template.getByLabel("Condicional").first().check();
      await template.getByLabel("Identificador da condição").fill("cabinet");
      const preview=template.getByRole("group",{name:"Prévia do modelo"});
      await preview.getByRole("button",{name:"Gerar prévia"}).click();
      assert.equal(await preview.getByText("Segunda",{exact:true}).count(),0);
      await preview.getByLabel("IDs de módulos presentes, separados por vírgula").fill("cabinet");
      await preview.getByRole("button",{name:"Gerar prévia"}).click();
      await preview.getByText("Segunda",{exact:true}).waitFor();
      assert.equal(commercialWrites,writesBeforePreview,"preview does not publish or approve");
      await template.getByLabel("Estado").selectOption("approved");
      await template.getByLabel("Revisei e aprovo manualmente o texto deste modelo").check();
      await resources.getByRole("button",{name:"Publicar recursos"}).click();
      await resources.getByRole("button",{name:"Confirmar publicação"}).click();
      await resources.getByText("Publicação confirmada.").waitFor();
      assert.equal(commercialState.resources.clients.length,2);
      assert.equal(commercialState.resources.templates[0].approval.actorId,"admin-test");
      const assignments=page.locator("[data-commercial-assignments]");
      await assignments.getByText("Atribuições carregadas.").waitFor();
      await assignments.getByRole("button",{name:"Adicionar atribuição"}).click();
      const assignment=assignments.getByRole("group",{name:"Atribuição 1"});
      await assignment.getByLabel("ID da identidade").fill("identity-1");
      await assignment.getByLabel("Campanha",{exact:true}).selectOption("camp-1");
      await assignment.getByLabel("Ativa",{exact:true}).check();
      await assignment.getByLabel("Consultar negociações").check();
      await assignments.getByRole("button",{name:"Publicar atribuições"}).click();
      await assignments.getByRole("button",{name:"Confirmar publicação"}).click();
      await assignments.getByText("Publicação confirmada.").waitFor();
      assert.equal(assignmentState.assignments[0].identityId,"identity-1");
      assert.deepEqual(assignmentState.assignments[0].capabilities,["commercial.negotiation.read"]);
      await assignment.getByLabel("Ativa",{exact:true}).uncheck(); assignmentConflict=true;
      await assignments.getByRole("button",{name:"Publicar atribuições"}).click();
      await assignments.getByRole("button",{name:"Confirmar publicação"}).click();
      await assignments.getByText(/Conflito de revisão/).waitFor();
      assert.equal(await assignments.getByRole("button",{name:"Publicar atribuições"}).isDisabled(),true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log("Admin navigation browser PASS");
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
