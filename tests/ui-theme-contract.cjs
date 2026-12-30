"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");

const root = path.resolve(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const code = read("app/core/ui-theme.js");
const copyCode = read("app/core/ui-copy.js");
const copyWindow = {};
vm.runInNewContext(copyCode, { window: copyWindow }, { filename: "app/core/ui-copy.js" });
const copy = copyWindow.CASA_UI_COPY;
assert.equal(copy.schema, "M2DUIStringCatalog/1");
assert.equal(copy.locale, "pt-BR");
assert.deepEqual(JSON.parse(JSON.stringify(copy.theme.mode)), {
  auto: { full: "Automático", short: "Auto" },
  light: "Claro",
  dark: "Escuro"
});
assert.equal(copy.theme.toggle.ariaLabel, "Tema atual: {current}. Ativar {next}.");
assert.equal(copy.theme.toggle.title, "Tema: {current} (próximo: {next})");
assert.deepEqual(JSON.parse(JSON.stringify(copy.navigation.menu)), {
  open: "Abrir menu", close: "Fechar menu"
});
assert.equal(copy.navigation.logout, "Sair");
assert.equal(copy.navigation.logoutFailure, "Não foi possível encerrar o acesso. Verifique a conexão e tente novamente.");
assert.deepEqual(JSON.parse(JSON.stringify(copy.viewer.detailHeadings)), {
  components: "Componentes",
  requirements: "Requisitos"
});
const viewerDetailData = read("app/viewer/data.js");
const viewerDetailRenderer = read("app/viewer/viewer.js");
assert(viewerDetailData.includes('{ id: "components", source: "components"')
  && viewerDetailData.includes('{ id: "requirements", source: "requirements"')
  && !viewerDetailData.includes('title: "Componentes"')
  && !viewerDetailData.includes('title: "Requisitos"'), "Viewer detail layout keeps data sources and IDs separate from catalog copy");
assert(viewerDetailRenderer.includes("detailHeadingsCopy[descriptor.id]")
  && !viewerDetailRenderer.includes("descriptor.title"), "Viewer renders detail headings from the shared catalog");
assert.deepEqual(JSON.parse(JSON.stringify(copy.admin.loadState.bootstrapFailures)), {
  network: "Não foi possível conectar à administração. Tente novamente.",
  unauthorized: "Sessão ainda não confirmada. Verifique o acesso e tente novamente.",
  forbidden: "Sua conta não tem permissão administrativa.",
  unavailable: "Não foi possível carregar os dados administrativos. Tente novamente.",
  invalid: "Os dados administrativos recebidos são inválidos."
});
assert.deepEqual(JSON.parse(JSON.stringify(copy.navigation.privateMenu)), {
  privatePages: "Páginas privadas",
  publicPages: "Páginas públicas",
  configurator: "Configurador",
  administration: "Administração",
  manageAccesses: "Gerenciar acessos"
});
assert.deepEqual(JSON.parse(JSON.stringify(copy.navigation.privateAccessState)), {
  loading: "Verificando acesso…",
  lookupFailure: "Não foi possível verificar o acesso. Feche e abra o menu para tentar novamente.",
  anonymousAdminEntry: "Entrar na administração",
  denied: "Esta conta não tem acesso às páginas de gestão."
});
assert.equal(copy.navigation.contact, "Fale conosco");
assert.equal(copy.navigation.contactAriaLabel, "Fale conosco pelo WhatsApp");
assert.deepEqual(JSON.parse(JSON.stringify(copy.configurator.stageNavigation.compactLabels)), {
  modules: "Módulos",
  finishes: "Acab.",
  services: "Serv.",
  summary: "Resumo"
});
assert.deepEqual(JSON.parse(JSON.stringify(copy.configurator.miniScene)), {
  baseAlt: "Cenário da cozinha sem os módulos",
  viewerLabel: "Visualização da cozinha",
  countSingular: "módulo visível",
  countPlural: "módulos visíveis",
  controlsLabel: "Controles da mini-cena",
  pin: { pin: "Fixar cena", release: "Liberar cena" },
  transparency: "Alternar transparência",
  resize: { ariaLabel: "Alterar tamanho da mini-cena", title: "Alterar tamanho" },
  status: {
    pinned: "Cena fixada para contexto durante a configuração.",
    released: "Cena liberada para o fluxo normal.",
    launcherPinned: "Mini-cena fixada para contexto durante a configuração.",
    available: "Mini-cena disponível abaixo das etapas. Selecione um módulo diretamente na cena.",
    transparencyEnabled: "Mini-cena com transparência ativada.",
    opaque: "Mini-cena opaca.",
    size: { small: "Mini-cena pequena.", medium: "Mini-cena média.", large: "Mini-cena grande." }
  }
});
assert.deepEqual(JSON.parse(JSON.stringify(copy.video.fullscreen)), {
  open: "Abrir vídeo em tela cheia", close: "Sair da tela cheia", failure: "Não foi possível alterar a tela cheia. Tente novamente."
});
assert.deepEqual(JSON.parse(JSON.stringify(copy.admin.initialState)), {
  entityVisibility: "Iniciar visível no configurador",
  entityVisibilityAriaLabel: "Iniciar visível no configurador: {item}",
  viewerVisibility: "Iniciar visível no viewer",
  viewerVisibilityAriaLabel: "Iniciar visível no viewer: {item}",
  serviceActive: "Iniciar ativo",
  serviceActiveAriaLabel: "Iniciar ativo: {item}"
});
for (const [visible, accessible] of [
  ["entityVisibility", "entityVisibilityAriaLabel"],
  ["viewerVisibility", "viewerVisibilityAriaLabel"],
  ["serviceActive", "serviceActiveAriaLabel"]
]) {
  assert.ok(copy.admin.initialState[accessible].startsWith(copy.admin.initialState[visible] + ": "),
    "the accessible name includes the visible label for " + visible);
}

assert.deepEqual(JSON.parse(JSON.stringify(copy.admin.finishes)), {
  customerAvailability: "Disponível para clientes",
  customerAvailabilityAriaLabel: "{finish}: disponível para clientes",
  scopeLabel: "Aplicação",
  scopeAriaLabel: "{finish}: aplicação",
  scopeOptions: { global: "Global · conjunto todo", local: "Local · módulo individual" },
  globalAvailabilityPolicy: "Mantenha pelo menos um acabamento global disponível para clientes.",
  moduleOptionsAriaLabel: "Módulos que aceitam {finish}",
  moduleAvailabilityAriaLabel: "{finish}: disponível para o módulo {module}",
  localAssociationPolicy: "Mantenha este acabamento associado a pelo menos um módulo."
});
assert.deepEqual(JSON.parse(JSON.stringify(copy.admin.stages)), {
  availabilityActive: "Ativa",
  availabilityInactive: "Inativa",
  availabilityAriaLabel: "Ativar etapa {stage}",
  requiredAvailabilityPolicy: "Etapa obrigatória: não pode ser desativada nem removida.",
  emptyAvailabilityPolicy: "Adicione pelo menos um item antes de ativar esta etapa."
});
assert.deepEqual(JSON.parse(JSON.stringify(copy.admin.objectAssets)), {
  heading: "{item} · arquivos da cena",
  fields: {
    sceneImage: "Imagem da cena",
    detailImage: "Imagem dos detalhes",
    finishMask: "Máscara de acabamento"
  },
  defaultSelection: "Usar o padrão / sem máscara",
  previewAlt: "{asset} · {item}",
  previewUnavailable: "Prévia indisponível",
  emptyPreview: "Sem máscara · usar o recorte padrão",
  sceneEntityPolicy: "A lista contém apenas arquivos já presentes na cena. O painel não carrega arquivos novos nem permite caminhos externos.",
  nonSceneEntityPolicy: "Este item não possui camada visual própria na cena. Configure cores e texturas na biblioteca de materiais."
});
assert.deepEqual(JSON.parse(JSON.stringify(copy.admin.objectContentFields)), {
  publicName: "Nome público",
  description: "Descrição",
  benefitsPerLine: "Destaques (um por linha)",
  componentsPerLine: "Componentes (um por linha)",
  requirementsPerLine: "Requisitos (um por linha)"
});
assert.deepEqual(JSON.parse(JSON.stringify(copy.viewer.state)), {
  javascriptRequired: "Ative o JavaScript para visualizar os módulos e suas vistas técnicas.",
  empty: "Nenhum módulo está visível no viewer neste momento.",
  loading: "Carregando informações publicadas…",
  retry: "Tentar novamente",
  unavailable: "Informações temporariamente indisponíveis. Tente novamente mais tarde."
});
assert.deepEqual(JSON.parse(JSON.stringify(copy.viewer.views)), {
  show: "Mostrar vista {index}",
  previous: "Vista anterior",
  counter: "{current} / {total}",
  next: "Próxima vista"
});
assert.deepEqual(JSON.parse(JSON.stringify(copy.viewer.scene)), {
  selected: "Selecionado: {number} · {title}",
  heading: "Cena interativa",
  instruction: "Clique em um módulo ou use ←/→ e as teclas 1–7.",
  accessibleInstruction: "Cena da cozinha. Use as setas para percorrer os módulos ou as teclas de 1 a 7 para selecionar pelo número.",
  imageAlt: "Composição da cozinha Casa em Módulos",
  hotspotsLabel: "Módulos selecionáveis na cena",
  fallbackStatus: "Imagem indisponível",
  fallbackDescription: "A composição completa da cozinha não pôde ser exibida.",
  fallbackAccessibleLabel: "Cena da cozinha indisponível. A composição completa não pôde ser exibida."
});
const viewerCode = read("app/viewer/viewer.js");
assert(viewerCode.includes('theme.getCopy("viewer.state." + key, fallback)') &&
  viewerCode.includes('viewerCopy("empty", "Nenhum módulo está visível no viewer neste momento.")') &&
  viewerCode.includes('viewerCopy("loading", "Carregando informações publicadas…")') &&
  viewerCode.includes('viewerCopy("unavailable", "Informações temporariamente indisponíveis. Tente novamente mais tarde.")'),
"Viewer state messages use the canonical catalog with per-key local fallbacks");
assert(viewerCode.includes('viewerViewCopy("show", "Mostrar vista {index}")') &&
  viewerCode.includes('viewerViewCopy("previous", "Vista anterior")') &&
  viewerCode.includes('viewerViewCopy("next", "Próxima vista")') &&
  viewerCode.includes('viewerViewCopy("counter", "{current} / {total}")') &&
  viewerCode.includes('theme.getCopy("viewer.views." + key, fallback)'),
"Viewer navigation labels use four canonical keys, with both counter sinks sharing one key");
assert(viewerCode.includes('viewerSceneCopy("selected", "Selecionado: {number} · {title}")') &&
  viewerCode.includes('viewerSceneCopy("heading", "Cena interativa")') &&
  viewerCode.includes('viewerSceneCopy("instruction", "Clique em um módulo ou use ←/→ e as teclas 1–7.")') &&
  viewerCode.includes('theme.getCopy("viewer.scene." + key, fallback)'),
"Viewer scene heading, instruction and selection caption use canonical keys with local fallbacks");
const sceneAdaptersCode = read("app/viewer/scene-adapters.js");
assert(['sceneCopy("accessibleInstruction", "Cena da cozinha. Use as setas para percorrer os módulos ou as teclas de 1 a 7 para selecionar pelo número.")', 'sceneCopy("imageAlt", "Composição da cozinha Casa em Módulos")', 'sceneCopy("hotspotsLabel", "Módulos selecionáveis na cena")', 'sceneCopy("fallbackStatus", "Imagem indisponível")', 'sceneCopy("fallbackDescription", "A composição completa da cozinha não pôde ser exibida.")', 'sceneCopy("fallbackAccessibleLabel", "Cena da cozinha indisponível. A composição completa não pôde ser exibida.")'].every(value => sceneAdaptersCode.includes(value)) &&
  sceneAdaptersCode.includes('theme.getCopy("viewer.scene." + key, fallback)'),
"Viewer scene image, accessible names, and unavailable-state copy use canonical keys with local fallbacks");
for (const [file, controller] of [
  ["app/index.html", "app/landing/landing.js"],
  ["app/how-it-works/index.html", "app/how-it-works/how-it-works.js"]
]) {
  const html = read(file), code = read(controller);
  assert(html.includes('aria-label="Abrir vídeo em tela cheia"') && html.includes('title="Abrir vídeo em tela cheia"'), file + " keeps the static fullscreen label when JavaScript is unavailable");
  assert(code.includes("window.CasaPublicVideoFullscreen.bind") && code.includes("window.CASA_UI_COPY.video.fullscreen"), controller + " delegates fullscreen behavior with canonical labels to the shared controller");
  assert(!code.includes("Abrir vídeo em tela cheia") && !code.includes("Sair da tela cheia"), controller + " does not duplicate catalog labels");
}
const sharedFullscreenCode = read("app/core/public-video-fullscreen.js");
assert(sharedFullscreenCode.includes("copy.close") && sharedFullscreenCode.includes("copy.open"), "shared fullscreen controller uses both labels supplied by the canonical catalog");
const publicMenuCode = read("app/landing/header-menu.js");
const privateMenuCode = read("app/core/private-navigation.js");
assert(publicMenuCode.includes('getCopy("navigation.menu." + copyKey, fallback)') &&
  publicMenuCode.includes('open ? "Fechar menu" : "Abrir menu"'), "public menu uses shared semantic keys with predictable fallback");
assert(privateMenuCode.includes('getCopy("navigation.menu." + copyKey, fallback)') &&
  privateMenuCode.includes('open ? "Fechar menu" : "Abrir menu"'), "private menu shares menu keys and fallback behavior");
assert(privateMenuCode.includes('copy("navigation.logout", "Sair")'), "private logout label uses the canonical catalog with a local fallback");
assert(privateMenuCode.includes('copy("navigation.logoutFailure", "Não foi possível encerrar o acesso. Verifique a conexão e tente novamente.")'), "temporary logout failure uses a generic catalog message with a local fallback");
for (const [key, fallback] of [
  ["privatePages", "Páginas privadas"],
  ["publicPages", "Páginas públicas"],
  ["configurator", "Configurador"],
  ["administration", "Administração"],
  ["manageAccesses", "Gerenciar acessos"]
]) {
  assert(privateMenuCode.includes(`copy("navigation.privateMenu.${key}", "${fallback}")`), `private menu ${key} uses its catalog key and static fallback`);
}
for (const [key, fallback] of [
  ["loading", "Verificando acesso…"],
  ["lookupFailure", "Não foi possível verificar o acesso. Feche e abra o menu para tentar novamente."],
  ["anonymousAdminEntry", "Entrar na administração"],
  ["denied", "Esta conta não tem acesso às páginas de gestão."]
]) {
  assert(privateMenuCode.includes(`copy("navigation.privateAccessState.${key}", "${fallback}")`), `private access state ${key} uses its catalog key and static fallback`);
}
assert(privateMenuCode.includes('logoutButton.hidden = !user;') &&
  privateMenuCode.includes('logoutButton.setAttribute("data-private-logout", "")') &&
  privateMenuCode.includes('logoutButton.addEventListener("click"'), "shared navigation owns visibility and logout for every private route");
for (const controller of ["app/admin/admin.js", "app/access/manage.js"]) {
  const source = read(controller);
  assert(!source.includes('"/api/access/session/logout"') && !source.includes('logoutButton").addEventListener'), controller + " leaves logout to the shared navigation");
}
assert(code.includes("function getCopy(path, fallback)") &&
  code.includes('COPY.schema !== COPY_SCHEMA') &&
  code.includes('typeof value === "string"'), "catalog resolver detects invalid schema and missing/non-string keys");
// A versioned asset URL is a deployment contract; its historical token is not.
// Count actual tags, preserve synchronous bootstrap order and reject missing versions.
function versionedTag(html, tagName, attribute, assetPath, file) {
  const matches = [...html.matchAll(new RegExp("<" + tagName + "\\b[^>]*>", "gi"))]
    .flatMap((match) => {
      const value = match[0].match(new RegExp("\\s" + attribute + '="([^"]+)"'))?.[1];
      if (!value || value.split("?")[0] !== assetPath) return [];
      return [{ tag: match[0], index: match.index, value }];
    });
  assert.equal(matches.length, 1, file + " loads " + assetPath + " exactly once");
  const match = matches[0];
  assert.match(match.value.slice(assetPath.length), /^\?v=[a-zA-Z0-9_-]+$/, file + " uses a versioned URL for " + assetPath);
  return match;
}
for (const file of ["app/index.html", "app/about/index.html", "app/how-it-works/index.html", "app/viewer/index.html"]) {
  versionedTag(read(file), "script", "src", "/landing/header-menu.js", file);
}
const privateNavigationRevisions = new Set();
for (const file of ["app/access/index.html", "app/access/manage.html", "app/admin.html", "app/config/index.html"]) {
  const privateNavigation = read(file).match(/private-navigation\.bundle\.js\?v=([a-zA-Z0-9_-]+)/);
  assert(privateNavigation, file + " loads a versioned private menu bundle");
  privateNavigationRevisions.add(privateNavigation[1]);
}
assert.equal(privateNavigationRevisions.size, 1, "private pages use the same menu bundle revision");
for (const file of ["app/access/index.html", "app/access/manage.html", "app/admin.html"]) {
  const button = read(file).match(/<button\b[^>]*\bid="logoutButton"[^>]*>([^<]*)<\/button>/);
  assert(button && button[0].includes('class="private-menu__logout"') &&
    button[0].includes('type="button"') && /\bhidden\b/.test(button[0]) &&
    button[1] === copy.navigation.logout, file + " keeps the catalog-matched hidden logout fallback");
}

for (const file of [
  "app/index.html", "app/about/index.html", "app/how-it-works/index.html", "app/viewer/index.html",
  "app/access/index.html", "app/access/manage.html", "app/admin.html", "app/config/index.html"
]) {
  assert(read(file).includes('aria-label="Abrir menu"'), file + " keeps the static menu label as its no-JavaScript fallback");
}
const adminHeaderFallback = read("app/admin.html");
for (const key of ["restrictedEyebrow", "loginHeading", "loginIntro", "emailLabel", "passwordLabel", "submitLogin", "requestRecovery", "newPasswordLabel", "savePassword", "deniedHeading", "deniedIntroBefore", "deniedIntroAfter"]) {
  assert(adminHeaderFallback.includes(`data-admin-auth-copy="${key}">${copy.admin.authentication[key]}</`), `Admin retains the ${key} static login fallback`);
}
assert(adminHeaderFallback.includes(`data-admin-shell-copy="documentTitle">${copy.admin.shell.documentTitle}</title>`), "Admin retains its static document title");
assert.equal((adminHeaderFallback.match(/aria-label="Mostrar senha" title="Mostrar senha">Mostrar<\/button>/g) || []).length, 2,
  "both password reveal controls retain their static accessible name and label");
assert.match(adminHeaderFallback, /src="admin\/admin\.bundle\.js\?v=[a-zA-Z0-9_-]+(?:&amp;[a-zA-Z0-9_-]+=[a-zA-Z0-9_-]+)*"/, "Admin loads a versioned compiled bundle");
assert(adminHeaderFallback.includes(`aria-label="${copy.brand.homeLinkAriaLabel}"`), "Admin keeps the catalog-matched brand-link fallback");
assert(adminHeaderFallback.includes(`alt="${copy.brand.logoAlt}"`), "Admin keeps the catalog-matched logo alternative fallback");
assert(adminHeaderFallback.includes(`>${copy.brand.logoAlt}</strong>`), "Admin keeps the catalog-matched hidden brand fallback");
assert(adminHeaderFallback.includes(`>${copy.admin.shell.header.pageName}</small>`), "Admin keeps the catalog-matched page-name fallback");
assert(adminHeaderFallback.includes(`aria-label="${copy.admin.shell.header.menuLabel}"`), "Admin keeps the catalog-matched menu-landmark fallback");
const adminSource = read("app/admin/admin.js");
assert(adminSource.includes("user.email || adminShellCopy.header.userFallback") && !adminSource.includes('user.email || "Administrador"'), "Admin only substitutes the catalog fallback when the authenticated email is empty");
const adminMaterialsFallback = read("app/admin.html");
const adminMaterialsCopyCode = read("app/admin/admin.js");
for (const [key, value] of Object.entries(copy.admin.materials.librarySection)) {
  assert(adminMaterialsFallback.includes(`data-admin-materials-copy="${key}">${value}</`), `Admin keeps the static ${key} fallback aligned with its catalog entry`);
}
assert(adminMaterialsCopyCode.includes('querySelectorAll("[data-admin-materials-copy]")') &&
  adminMaterialsCopyCode.includes("materialAvailabilityCopy.librarySection"), "Admin binds static materials-library copy from the canonical catalog");
for (const [key, value] of Object.entries(copy.admin.publication.actions)) {
  assert(adminMaterialsFallback.includes(`data-admin-publication-copy="actions.${key}">${value}</button>`), `Admin keeps the static ${key} action fallback aligned with its catalog entry`);
}
assert(adminMaterialsCopyCode.includes('querySelectorAll("[data-admin-publication-copy]")') &&
  adminMaterialsCopyCode.includes("reduce((current, key) => current?.[key], publicationCopy)"), "Admin binds publication action labels from the canonical catalog");
const shells = [
  "app/index.html", "app/about/index.html", "app/how-it-works/index.html",
  "app/viewer/index.html", "app/access/index.html", "app/access/manage.html",
  "app/config/index.html", "app/admin.html"
];
const themeBootstrapRevisions = new Set();
for (const file of shells) {
  const html = read(file);
  const catalogTag = versionedTag(html, "script", "src", "/core/ui-copy.js", file);
  const themeTag = versionedTag(html, "script", "src", "/core/ui-theme.js", file);
  const themeStyle = versionedTag(html, "link", "href", "/ui-theme.css", file);
  themeBootstrapRevisions.add(themeTag.value);
  assert(catalogTag.index < themeTag.index && themeTag.index < themeStyle.index,
    file + " initializes the catalog, then the theme, before the theme stylesheet");
  for (const tag of [catalogTag, themeTag]) {
    assert.doesNotMatch(tag.tag, /\s(?:async|defer)(?=[\s=>])|\stype="module"/i,
      file + " must load the preference bootstrap synchronously");
  }
  assert(html.includes('sizes="32x32" href="/branding/favicon-32.png"'), file + " 32px favicon");
  assert(html.includes('sizes="192x192" href="/branding/android-chrome-192.png"'), file + " Android icon");
  assert(html.includes('sizes="180x180" href="/branding/apple-touch-icon.png"'), file + " Apple icon size");
  assert(html.includes('href="/branding/favicon.ico"'), file + " favicon");
  assert(html.includes('href="/branding/apple-touch-icon.png"'), file + " apple touch icon");
  if (file === "app/config/index.html") {
    assert(html.includes('class="brand__logo brand__logo--light" src="/branding/logo-light-splash-1548.png"') &&
      html.includes('class="brand__logo brand__logo--dark" src="/branding/logo-dark-splash-1548.png"'),
      "Configurator owns separate approved light and dark logos");
    assert(html.includes('.private-header--config .brand__logo--dark { display: none; }') &&
      html.includes('html[data-theme="dark"] .private-header--config .brand__logo--light { display: none; }') &&
      html.includes('html[data-theme="dark"] .private-header--config .brand__logo--dark { display: block; }'),
      "Configurator displays exactly the logo for its header theme");
    continue;
  }
  assert(html.includes("data-brand-variant"), file + " proper brand logo");
  assert(!html.includes('aria-hidden="true">▱</span>'), file + " no fake mark");
  const brandImages = [...html.matchAll(/<img\b[^>]*\bdata-brand-variant\b[^>]*>/gi)];
  assert(brandImages.length > 0, file + " has a theme-aware brand image");
  for (const [index, [tag]] of brandImages.entries()) {
    const lightSource = tag.match(/\bdata-src-light="([^"]+)"/i)?.[1];
    const darkSource = tag.match(/\bdata-src-dark="([^"]+)"/i)?.[1];
    assert.equal(darkSource, lightSource?.replace("/logo-light-", "/logo-dark-"),
      file + " brand image " + index + " pairs the approved light and dark assets");
    const size = lightSource?.includes("-splash-1548") ? [1548, 553] : [380, 136];
    assert.equal(tag.match(/\bwidth="(\d+)"/i)?.[1], String(size[0]), file + " brand width");
    assert.equal(tag.match(/\bheight="(\d+)"/i)?.[1], String(size[1]), file + " brand height");
    const initialSource = tag.match(/\bsrc="([^"]+)"/i)?.[1];
    assert.ok(lightSource, file + " brand image " + index + " has an approved light asset");
    assert.equal(initialSource, lightSource,
      file + " brand image " + index + " initially matches the light palette before theme bootstrap");
  }
}
assert.equal(themeBootstrapRevisions.size, 1, "all shells share the theme bootstrap revision");
const themeCSS = read("app/ui-theme.css");
const adminCSS = read("app/admin/admin.css");
const configCSS = read("app/styles.css");
// MD-010: the two pre-extraction rules in parent 94560aa9 were identical.
// Source blobs: admin 81b115d4a15409d5c46ba5590a19ef587d785a0,
// Config eb346a41ad91f6dc53875cb954e9018fdc1dd713. Extracted by be7b279b.
const legacyHiddenRule = ".visually-hidden { position:absolute!important; width:1px!important; height:1px!important; padding:0!important; margin:-1px!important; overflow:hidden!important; clip:rect(0,0,0,0)!important; white-space:nowrap!important; border:0!important; }";
const currentHiddenRule = themeCSS.match(/\.visually-hidden\s*\{[^}]*\}/)?.[0];
assert.equal(currentHiddenRule, legacyHiddenRule,
  "shared utility preserves the exact declarations of both pre-extraction consumers");
const hiddenRuleCount = (themeCSS.match(/\.visually-hidden\s*\{/g) || []).length;
assert.equal(hiddenRuleCount, 1, "shared theme owns one visually-hidden utility");
assert(!adminCSS.includes(".visually-hidden {") && !configCSS.includes(".visually-hidden {"),
  "route stylesheets do not duplicate the shared utility");
assert(!configCSS.includes(".sr-only {"), "Config does not own a duplicate hidden utility");
assert(read("app/config/index.html").includes('class="visually-hidden" id="configurationAnnouncement" aria-live="polite"'),
  "Config announcements retain their live region using the shared utility");
assert(read("app/admin.html").includes('<strong class="visually-hidden" data-admin-shell-copy="brand.logoAlt">Casa em Módulos</strong>'),
  "Admin keeps its visually-hidden brand text");
assert(read("app/config/index.html").includes('<h1 class="visually-hidden" data-config-copy="configurator.shell.pageName">Monte sua cozinha por módulos</h1>'),
  "Config keeps a real visually-hidden page heading");
const navCSS = read("app/landing/landing.css");
assert(navCSS.includes('.site-header nav a[aria-current="page"]'), "shared active navigation styling");
for (const file of ["app/index.html", "app/about/index.html", "app/how-it-works/index.html"]) {
  assert(read(file).includes('aria-current="page"'), file + " active route announced");
}
assert(code.includes('.site-header .header-actions') &&
  code.includes('presentationActions.insertBefore(button, presentationActions.querySelector(".menu-toggle") || null)'),
  "presentation pages mount compact theme control inside their sticky header");
assert(code.includes('.viewer-heading > .eyebrow') &&
  !code.includes('.environment-feature:not([hidden])'), "only viewer uses contextual first-screen introduction");
assert(code.includes('contextRow.appendChild(contextEyebrow)') &&
  code.includes('contextRow.appendChild(button)'), "viewer eyebrow and toggle share a contextual row");
assert(code.includes("ui-theme-utility") && code.includes("header.parentNode.insertBefore(utility, header.nextSibling)"),
  "remaining functional fallback remains at top of page");
function privateHeaderOrder(hasRestoreControl) {
  const hooks = {};
  const order = hasRestoreControl ? ["restore", "menu"] : ["menu"];
  const restoreControl = hasRestoreControl ? {
    parentNode: null,
    insertAdjacentElement(position, element) {
      assert.equal(position, "afterend");
      order.splice(order.indexOf("restore") + 1, 0, "theme");
    }
  } : null;
  const actions = {
    firstChild: hasRestoreControl ? restoreControl : order[0],
    querySelector(selector) { return selector === "#restoreButton" ? restoreControl : null; },
    insertBefore(_element, reference) {
      assert.equal(reference, this.firstChild);
      order.unshift("theme");
    }
  };
  if (restoreControl) restoreControl.parentNode = actions;
  let themeButton = null;
  const document = {
    documentElement: { style: {}, setAttribute() {} },
    readyState: "loading",
    querySelector(selector) {
      if (selector === ".private-header__actions, .topbar__actions, .admin-topbar__actions") return actions;
      return null;
    },
    querySelectorAll(selector) { return selector === "[data-ui-theme-toggle]" && themeButton ? [themeButton] : []; },
    createElement(tag) {
      assert.equal(tag, "button");
      themeButton = {
        classList: { add() {} },
        setAttribute() {},
        addEventListener() {},
        querySelector() { return null; }
      };
      return themeButton;
    },
    addEventListener(name, handler) { hooks[name] = handler; }
  };
  const window = {
    CASA_UI_COPY: copy,
    localStorage: { getItem() { return null; } },
    addEventListener() {}
  };
  vm.runInNewContext(code, { window, document }, { filename: "app/core/ui-theme.js" });
  hooks.DOMContentLoaded();
  return order;
}
assert.deepEqual(privateHeaderOrder(true), ["restore", "theme", "menu"],
  "configurator theme control follows restore in both DOM and keyboard order");
assert.deepEqual(privateHeaderOrder(false), ["theme", "menu"],
  "admin keeps theme control before the menu when no restore control exists");
assert(themeCSS.includes('.ui-theme-context-row > .ui-theme-toggle') &&
  themeCSS.includes('min-height: 44px; min-width: 44px;'),
  "contextual control keeps the required 44px touch target");
assert(themeCSS.includes('.ui-theme-context-row .ui-theme-toggle__label-short'),
  "small-screen layout preserves a textual mode label");
assert(themeCSS.includes(".site-header .ui-theme-toggle--header") &&
  themeCSS.includes("@media (max-width: 1150px)"),
  "header theme control is compact across desktop/mobile");
// DS-01 #206: homologated variant A is dark-sheet + light geometry.
assert(themeCSS.includes('html[data-theme="dark"] .technical-view {') &&
  themeCSS.includes('background: #252622;') &&
  themeCSS.includes('stroke: #ddd5c9;'),
  "approved technical variant A is the default dark palette");
// DS-01 #205-#206: palette only, technical geometry and labels unchanged.
assert(themeCSS.includes('html[data-theme="dark"] .detail-row {') &&
  themeCSS.includes('background: var(--public-surface-soft);'), "dark detail cards use shell tokens");
assert(themeCSS.includes('html[data-theme="dark"] .technical-view {') &&
  themeCSS.includes('background: #252622;') && themeCSS.includes('stroke: #ddd5c9;'),
  "dark technical sheets use light strokes");
assert(themeCSS.includes('html[data-theme="dark"][data-technical-palette="neutral"] .technical-view {'),
  "previous marfim palette available for A/B");
assert(read("app/viewer/viewer.js").includes('search.get("technical") === "neutral"'),
  "query override does not modify technical drawing generator");
// Public presentation header and comparison align with already approved brand assets.
const how = read("app/how-it-works/index.html");
const about = read("app/about/index.html");
const howStyles = read("app/how-it-works/how-it-works.css");
assert(howStyles.includes('.integration-image-frame { display: block; position: relative; width: min(100%, 320px); height: auto; max-height: 160px; margin-inline: auto; aspect-ratio: 2 / 1; border-radius: 10px; }') &&
  howStyles.includes('.integration-image-frame > img { display: block; width: 100%; height: 100%; object-fit: contain; border-radius: inherit;') &&
  howStyles.includes('.integration-image-frame { width: min(100%, 250px); max-height: 125px; }'),
  "integration illustration box follows 900x450 original at both breakpoints so rounded corners clip the visible white rectangle");
assert(how.includes('class="header-cta" href="https://wa.me/"') &&
  how.includes('Fale conosco pelo WhatsApp') &&
  how.includes('src="/landing/assets/icons/ui/white/whatsapp.svg"'),
  "how-it-works contact CTA matches the shared public header");
assert(about.includes('href="https://wa.me/"'), "contact target matches existing public pages");
assert(!howStyles.includes('.how-page .header-cta span:first-child { display: none; }'),
  "how-it-works no longer replaces the WhatsApp contact icon with a bare arrow on mobile");
assert(how.includes('class="comparison-brand-logo" data-brand-variant') &&
  how.includes('data-src-light="/branding/logo-light-splash-1548.png"') &&
  how.includes('data-src-dark="/branding/logo-dark-splash-1548.png"') &&
  !how.includes('src="assets/comparacao-casa-em-modulos.svg"'),
  "comparison uses complete approved logos for both modes");
assert(themeCSS.includes('html[data-theme="dark"] .integration-callout {') &&
  themeCSS.includes('html[data-theme="dark"] .integration-callout p { color: var(--public-muted); }') &&
  themeCSS.includes('html[data-theme="dark"] .integration-callout img { mix-blend-mode: normal; }'),
  "dark integration card uses theme tokens without editing its image");
const landing = read("app/index.html");
assert(landing.includes('id="introSplash"') && landing.includes('logo-light-splash-1548.png'));
assert(landing.includes('id="environmentTrack"'));
assert(landing.includes('id="featureAvailability"') &&
  landing.includes("Visualização em breve") && landing.includes('id="featureImageFallback"'),
  "coming-soon and fallback present");
const landingJS = read("app/landing/landing.js");
const landingData = read("app/landing/data.js");
const landingSandbox = { window: {} };
vm.runInNewContext(read("app/core/ui-copy.js"), landingSandbox);
vm.runInNewContext(landingData, landingSandbox);
assert.deepEqual(Array.from(landingSandbox.window.CASA_PUBLIC_LANDING.environments)
  .filter((environment) => Boolean(environment.destination)).map((environment) => environment.id),
  ["cozinha"], "only kitchen has an actual viewer destination");
assert(landingJS.includes("const version = ++selectionVersion") &&
  landingJS.includes("if (version !== selectionVersion) return") &&
  landingJS.includes("preparedFeatureImage(environment.featureImage)"),
  "decoded image required before updates; stale clicks ignored");
assert(landingJS.includes("featureImage.replaceWith(image)") &&
  landingJS.includes("featureAvailability.hidden = available") &&
  landingJS.includes("featureAction.hidden = !available"), "atomic availability and image switch");
assert(navCSS.includes(".feature-copy > p.feature-availability[hidden]") &&
  navCSS.includes(".feature-art #featureImage[hidden]"), "hidden state respects higher specificity");
assert(landing.includes('class="environment-art environment-art--feature"') &&
  landing.includes('id="featureImage"'), "feature composition retains the accessible interior image");
const sceneJS = read("app/landing/landing.js");
assert(sceneJS.includes('art.className = "environment-art"') &&
  sceneJS.includes('card.append(art, title, copy)'), "card composition shares the same wrapper");
assert(navCSS.includes(".environment-art::after") &&
  navCSS.includes('html[data-theme="dark"] .environment-art::after'), "frame is theme-dependent in CSS");
assert(!navCSS.includes('canvas('), "no runtime canvas or scene assets");
const names = ["cozinha", "sala", "quarto", "escritorio", "lavanderia"];
for (const name of names) for (const dimension of ["large", "small"]) {
  const file = "app/landing/assets/icons/" + dimension + "/" + name + ".webp";
  const bytes = fs.readFileSync(path.join(root, file));
  assert.equal(bytes.toString("ascii", 0, 4), "RIFF", "webp RIFF signature: " + file);
  assert.equal(bytes.toString("ascii", 8, 12), "WEBP", "webp format signature: " + file);
}
for (const theme of ["light", "dark"]) {
  const svg = read("app/landing/assets/icons/frame-" + theme + ".svg");
  assert(svg.includes('viewBox="0 0 900 738"') && svg.includes('#AE5B09'),
    "approved SVG frame geometry and brand color: " + theme);
}
assert(read("app/about/index.html").includes('aria-controls="primaryNav"'));
assert(read("app/about/index.html").includes('header-menu.js'));
assert(read("app/admin.html").includes('id="loginForm"'));
assert(read("app/config/index.html").includes('id="restoreButton"'));

const expectedBlobs = {
  "app/branding/logo-light-380.png": "636b0e72187d6dc00d760dbce5f05d11c99cc5f4",
  "app/branding/logo-dark-380.png": "7b6391a2c003089f937a0c83ad767e495e36f187",
  "app/branding/logo-light-splash-1548.png": "8cec3ce04e8aec8fa57588b80de1b645268f3afe",
  "app/branding/logo-dark-splash-1548.png": "11a776419b62429f95813eeaaea32b395b87343b",
  "app/branding/favicon.ico": "b5e83a00d7900df9b56887bc3357dfbae58833bd",
  "app/branding/favicon-32.png": "47a89a6a3d04ad785884ae2e11b4f6f15a6b2107",
  "app/branding/apple-touch-icon.png": "67ff91be09892b10a4a3dd492ab63974d4d78361",
  "app/branding/android-chrome-192.png": "f7b17b47bd0830709569faea35d1cabf51a5faf2"
};
for (const [file, expected] of Object.entries(expectedBlobs)) {
  const bytes = fs.readFileSync(path.join(root, file));
  const hash = crypto.createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
  assert.equal(hash, expected, "homologated asset unchanged: " + file);
}
// Intrinsic PNG dimensions must agree with the declared icon and logo sizes.
for (const [file, width, height] of [
  ["favicon-32.png", 32, 32], ["apple-touch-icon.png", 180, 180], ["android-chrome-192.png", 192, 192],
  ["logo-light-380.png", 380, 136], ["logo-dark-380.png", 380, 136],
  ["logo-light-splash-1548.png", 1548, 553], ["logo-dark-splash-1548.png", 1548, 553]
]) {
  const bytes = fs.readFileSync(path.join(root, "app/branding", file));
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", file + " PNG signature");
  assert.equal(bytes.toString("ascii", 12, 16), "IHDR", file + " PNG header");
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [width, height], file + " intrinsic size");
}
const iconBytes = fs.readFileSync(path.join(root, "app/branding/favicon.ico"));
assert.equal(iconBytes.readUInt16LE(0), 0, "ICO reserved header");
assert.equal(iconBytes.readUInt16LE(2), 1, "ICO image type");
const iconCount = iconBytes.readUInt16LE(4);
assert.ok(iconCount > 0 && 6 + 16 * iconCount <= iconBytes.length, "ICO directory");
for (let index = 0; index < iconCount; index++) {
  const entry = 6 + 16 * index;
  const length = iconBytes.readUInt32LE(entry + 8), offset = iconBytes.readUInt32LE(entry + 12);
  assert.ok(length > 0 && offset >= 6 + 16 * iconCount && offset + length <= iconBytes.length, "ICO image bounds");
}

function harness(osDark, initialMode, copyOverride) {
  const selectedCopy = arguments.length >= 3 ? copyOverride : copy;
  const saved = initialMode ? { "casa-ui-theme-mode-v1": initialMode } : {};
  const hooks = {};
  const warnings = [];
  const media = { matches: osDark, addEventListener: (name, cb) => { hooks["media:" + name] = cb; } };
  const attrs = {};
  const rootElement = { style: {}, setAttribute: (k,v) => { attrs[k] = v; } };
  const images = [];
  const themeLabels = { full: { textContent: "" }, short: { textContent: "" } };
  const themeButton = {
    setAttribute(k,v) { attrs["button:" + k] = v; },
    querySelector(selector) {
      if (selector === ".ui-theme-toggle__label-long") return themeLabels.full;
      if (selector === ".ui-theme-toggle__label-short") return themeLabels.short;
      return null;
    }
  };
  const document = {
    documentElement: rootElement,
    readyState: "loading",
    querySelectorAll(selector) {
      if (selector === "img[data-brand-variant]") return images;
      if (selector === "[data-ui-theme-toggle]") return [themeButton];
      return [];
    },
    querySelector() { return null; },
    addEventListener(name, fn) { hooks["doc:" + name] = fn; }
  };
  const window = {
    CASA_UI_COPY: selectedCopy,
    console: { warn(message) { warnings.push(message); } },
    matchMedia() { return media; },
    localStorage: { getItem(k) { return saved[k] || null; }, setItem(k,v) { saved[k] = v; } },
    addEventListener(name, fn) { hooks["win:" + name] = fn; }
  };
  vm.runInNewContext(code, { window, document }, { filename: "app/core/ui-theme.js" });
  return { hooks, media, attrs, saved, window, images, themeLabels, warnings };
}
// A key that fails repeatedly emits one diagnostic, not one per render.
const malformedLocale = harness(false, null, { ...copy, locale: "en-US" });
assert.equal(malformedLocale.window.CASA_UI_THEME.getCopy("navigation.menu.close", "Fechar menu"), "Fechar menu");
malformedLocale.window.CASA_UI_THEME.getCopy("navigation.menu.close", "Fechar menu");
assert.equal(malformedLocale.warnings.filter((message) => message.includes("navigation.menu.close")).length, 1,
  "a missing/invalid catalog key is diagnosed once and has an explicit fallback");
const missingCatalog = harness(false, null, undefined);
assert.equal(missingCatalog.window.CASA_UI_THEME.getMode(), "auto", "theme initializes without the catalog");
assert.equal(missingCatalog.attrs["data-theme"], "light", "theme still applies its resolved palette without the catalog");
assert.equal(missingCatalog.attrs["button:aria-label"], "Tema atual: Automático. Ativar Claro.");
assert.equal(missingCatalog.attrs["button:title"], "Tema: Automático (próximo: Claro)");
assert.equal(missingCatalog.themeLabels.full.textContent, "Automático");
assert(missingCatalog.warnings.length >= 1, "missing catalog is diagnosed");
const invalidSchema = harness(false, null, { schema: "other", locale: "pt-BR" });
assert.equal(invalidSchema.attrs["button:aria-label"], "Tema atual: Automático. Ativar Claro.", "invalid schema selects the predictable fallback");
const missingThemeKeys = JSON.parse(JSON.stringify(copy));
delete missingThemeKeys.theme.mode.auto.short;
delete missingThemeKeys.theme.toggle.ariaLabel;
missingThemeKeys.theme.mode.dark = "   ";
const fallbackForThemeKeys = harness(false, null, missingThemeKeys);
assert.equal(fallbackForThemeKeys.themeLabels.short.textContent, "Auto", "missing short mode label falls back by key");
assert.equal(fallbackForThemeKeys.attrs["button:aria-label"], "Tema atual: Automático. Ativar Claro.", "missing aria template falls back by key");
assert.equal(fallbackForThemeKeys.window.CASA_UI_THEME.getCopy("theme.mode.dark", "Escuro"), "Escuro", "blank copy falls back by key");
const missingMenuKey = harness(false, null);
assert.equal(missingMenuKey.window.CASA_UI_THEME.getCopy("navigation.menu.close", "Fechar menu"), "Fechar menu");
const missingMenuCopy = JSON.parse(JSON.stringify(copy));
delete missingMenuCopy.navigation.menu.close;
const fallbackForMenuKey = harness(false, null, missingMenuCopy);
assert.equal(fallbackForMenuKey.window.CASA_UI_THEME.getCopy("navigation.menu.close", "Fechar menu"), "Fechar menu", "missing menu key selects its explicit fallback");
assert(fallbackForMenuKey.warnings.some((message) => message.includes("navigation.menu.close")), "missing menu key is diagnosed");
function publicMenuHarness(themeService, hasMedia = true) {
  const handlers = {};
  const attributes = { "aria-expanded": "false" };
  const toggle = {
    closest() { return null; },
    getAttribute(name) { return attributes[name]; },
    setAttribute(name, value) { attributes[name] = value; },
    addEventListener(name, handler) { handlers["toggle:" + name] = handler; }
  };
  const nav = {
    contains() { return false; },
    querySelector() { return null; },
    addEventListener(name, handler) { handlers["nav:" + name] = handler; }
  };
  const document = {
    body: { classList: { toggle() {} } },
    activeElement: null,
    getElementById(id) { return id === "menuToggle" ? toggle : id === "primaryNav" ? nav : null; },
    addEventListener(name, handler) { handlers["document:" + name] = handler; }
  };
  const window = { CASA_UI_THEME: themeService };
  if (hasMedia) window.matchMedia = () => ({ matches: false, addEventListener() {} });
  vm.runInNewContext(publicMenuCode, { window, document, Element: function Element() {} }, { filename: "app/landing/header-menu.js" });
  handlers["toggle:click"]({ detail: 1 });
  assert.equal(attributes["aria-label"], "Fechar menu", "menu without theme/catalog uses its open-state fallback");
  handlers["toggle:click"]({ detail: 1 });
  assert.equal(attributes["aria-label"], "Abrir menu", "menu without theme/catalog uses its closed-state fallback");
}
publicMenuHarness(undefined);
publicMenuHarness(undefined, false);
const darkDefault = harness(true);
assert.equal(darkDefault.window.CASA_UI_THEME.getMode(), "auto");
assert.equal(darkDefault.window.CASA_UI_THEME.getResolved(), "dark");
assert.equal(darkDefault.attrs["data-theme"], "dark");
assert.equal(darkDefault.attrs["button:aria-label"], "Tema atual: Automático. Ativar Claro.");
assert.equal(darkDefault.attrs["button:title"], "Tema: Automático (próximo: Claro)");
assert.equal(darkDefault.themeLabels.full.textContent, "Automático");
assert.equal(darkDefault.themeLabels.short.textContent, "Auto");
assert.equal(Object.keys(darkDefault.saved).length, 0, "auto default must not persist");
assert.equal(darkDefault.window.CASA_UI_THEME.setMode("light"), true);
assert.equal(darkDefault.attrs["data-theme"], "light");
assert.equal(darkDefault.attrs["button:aria-label"], "Tema atual: Claro. Ativar Escuro.");
assert.equal(darkDefault.attrs["button:title"], "Tema: Claro (próximo: Escuro)");
assert.equal(darkDefault.themeLabels.full.textContent, "Claro");
assert.equal(darkDefault.themeLabels.short.textContent, "Claro");
assert.equal(darkDefault.saved["casa-ui-theme-mode-v1"], "light");
assert.equal(darkDefault.window.CASA_UI_THEME.setMode("invalid"), false);
assert.equal(darkDefault.attrs["data-theme"], "light");
darkDefault.hooks["win:storage"]({ key: "casa-ui-theme-mode-v1", newValue: "auto" });
assert.equal(darkDefault.attrs["data-theme"], "dark");
assert.equal(darkDefault.themeLabels.full.textContent, "Automático");
assert.equal(darkDefault.themeLabels.short.textContent, "Auto");
darkDefault.media.matches = false;
darkDefault.hooks["media:change"]();
assert.equal(darkDefault.attrs["data-theme"], "light");
const cachedTheme = harness(false);
cachedTheme.window.CASA_UI_THEME.setMode("light");
cachedTheme.saved["casa-ui-theme-mode-v1"] = "dark";
cachedTheme.hooks["win:pageshow"]({ persisted: false });
assert.equal(cachedTheme.window.CASA_UI_THEME.getMode(), "light", "ordinary pageshow does not replace the current choice");
cachedTheme.hooks["win:pageshow"]({ persisted: true });
assert.equal(cachedTheme.window.CASA_UI_THEME.getMode(), "dark", "cached page reads the latest stored choice");
assert.equal(cachedTheme.attrs["data-theme"], "dark");
delete cachedTheme.saved["casa-ui-theme-mode-v1"];
cachedTheme.hooks["win:pageshow"]({ persisted: true });
assert.equal(cachedTheme.window.CASA_UI_THEME.getMode(), "auto", "removed preference returns to system mode");
cachedTheme.window.CASA_UI_THEME.setMode("dark");
cachedTheme.hooks["win:storage"]({ key: null, newValue: null });
assert.equal(cachedTheme.window.CASA_UI_THEME.getMode(), "auto", "storage clear resets the preference");
assert.equal(darkDefault.themeLabels.full.textContent, "Automático");
assert.equal(darkDefault.themeLabels.short.textContent, "Auto");
const lightSaved = harness(true, "light");
assert.equal(lightSaved.attrs["data-theme"], "light", "explicit wins over OS");
lightSaved.media.matches = false;
lightSaved.hooks["media:change"]();
assert.equal(lightSaved.window.CASA_UI_THEME.getMode(), "light");
function makeBrandImage(attributes) {
  const listeners = {};
  return {
    style: { visibility: "" }, currentSrc: attributes.src, complete: true, naturalWidth: 380,
    get src() { return attributes.src || ""; },
    getAttribute(name) { return attributes[name] ?? null; },
    setAttribute(name, value) { attributes[name] = value; if (name === "src") this.complete = false; },
    removeAttribute(name) { delete attributes[name]; },
    addEventListener(name, listener) { (listeners[name] ||= new Set()).add(listener); },
    removeEventListener(name, listener) { listeners[name]?.delete(listener); },
    load() {
      this.currentSrc = this.src;
      this.complete = true;
      this.naturalWidth = 380;
      for (const listener of [...(listeners.load || [])]) listener();
    }
  };
}
const attributes = {
  "data-src-light": "/branding/logo-light-splash-1548.png",
  "data-src-dark": "/branding/logo-dark-splash-1548.png",
  src: "/branding/logo-light-splash-1548.png"
};
const defaultBrand = makeBrandImage(attributes);
darkDefault.images.push(defaultBrand);
darkDefault.window.CASA_UI_THEME.setMode("dark");
assert.equal(attributes.src, "/branding/logo-dark-splash-1548.png");
assert.equal(defaultBrand.style.visibility, "hidden");
defaultBrand.load();
assert.equal(defaultBrand.style.visibility, "");
assert.equal(darkDefault.attrs["button:aria-label"], "Tema atual: Escuro. Ativar Automático.");
assert.equal(darkDefault.attrs["button:title"], "Tema: Escuro (próximo: Automático)");
assert.equal(darkDefault.themeLabels.full.textContent, "Escuro");
assert.equal(darkDefault.themeLabels.short.textContent, "Escuro");
darkDefault.window.CASA_UI_THEME.setMode("light");
assert.equal(attributes.src, "/branding/logo-light-splash-1548.png");
defaultBrand.load();
assert.equal(defaultBrand.style.visibility, "");
const configLogoTheme = harness(true, "light");
const configLogoAttributes = {
  "data-src-light": "/branding/logo-light-splash-1548.png",
  "data-src-dark": "/branding/logo-dark-splash-1548.png",
  src: "/branding/logo-light-splash-1548.png"
};
const configBrand = makeBrandImage(configLogoAttributes);
configLogoTheme.images.push(configBrand);
configLogoTheme.window.CASA_UI_THEME.setMode("light");
assert.equal(configLogoAttributes.src, "/branding/logo-light-splash-1548.png",
  "Explicit light mode keeps the dark-ink Configurator logo with a dark OS preference");
configLogoTheme.window.CASA_UI_THEME.setMode("dark");
configBrand.load();
assert.equal(configBrand.style.visibility, "");
assert.equal(configLogoAttributes.src, "/branding/logo-dark-splash-1548.png",
  "Configurator uses the light-ink logo on its dark header");
// The editorial figures and interactive selection cards share a class name
// but have different owners and must not style one another.
for (const [sheet, owner] of [
  ["app/styles.css", ".module-list > .module-card"],
  ["app/how-it-works/how-it-works.css", ".module-grid > .module-card"]
]) {
  const selectors = [...read(sheet).matchAll(/([^{}]+)\{/g)].map(match => match[1]);
  const cards = selectors.filter(selector => /\.module-card(?![\w-])/.test(selector));
  assert.ok(cards.length > 0, sheet);
  for (const selector of cards) {
    for (const part of selector.split(",")) {
      if (/\.module-card(?![\w-])/.test(part)) assert.ok(part.includes(owner), sheet + ": " + part);
    }
  }
}
assert.match(read("app/config/index.html"), /class="module-list" id="moduleList"/);
assert.match(read("architecture/pages/how-it-works.page.html"), /class="module-grid"/);
// Scene tags share their shape and surface; each renderer retains its text color.
const sceneCss = read("app/core/scene-component.css");
const tagRule = sceneCss.match(/\.scene-hotspot__tag\s*\{([^}]+)\}/)?.[1] || "";
for (const property of ["border:", "border-radius:", "background:", "font-size:", "font-weight:"]) {
  assert.ok(tagRule.includes(property), "shared scene tag owns " + property);
}
for (const sheet of ["app/styles.css", "app/viewer/viewer.css"]) {
  const rule = read(sheet).match(/\.scene-hotspot__tag\s*\{([^}]+)\}/)?.[1] || "";
  assert.match(rule, /color:/, sheet + " retains its own tag color");
  assert.doesNotMatch(rule, /(?:border|background|font-size|font-weight):/, sheet + " does not duplicate tag skin");
}
console.log("DS-01 asset hashes, eight shells, catalog-backed theme labels, theme auto/explicit/sync and image switching: PASS");

// Mask coordinates and structure geometry are shared; finish treatment remains contextual.
const sharedMasks = read("app/core/scene-component.css");
const maskCoordinates = sharedMasks.match(/\.finish-layer, \.structure-layer\s*\{([^}]+)\}/)?.[1] || "";
for (const property of ["mask-position: center", "mask-repeat: no-repeat", "mask-size: contain", "mask-mode: alpha"]) {
  assert.ok(maskCoordinates.includes(property), "shared mask coordinates own " + property);
}
for (const sheet of ["app/styles.css", "app/viewer/viewer.css"]) {
  assert.doesNotMatch(read(sheet), /(?:-webkit-)?mask-image: var\(--(?:structure-)?mask-image\)/, sheet + " delegates scene masks");
  assert.doesNotMatch(read(sheet), /\.structure-layer\s*\{/, sheet + " delegates structure geometry");
}
