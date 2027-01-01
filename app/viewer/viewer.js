(function () {
  "use strict";
  const data = window.CASA_PUBLIC_VIEWER;
  const detailHeadingsCopy = { components: "Componentes", requirements: "Requisitos", ...window.CASA_UI_COPY?.viewer?.detailHeadings };
  const root = document.getElementById("viewerLayout");
  const renderers = new Map();
  const search = new URLSearchParams(window.location.search);
  const requestedModuleId = search.get("module");
  // Temporary A/B inspection of technical colors; no drawing data changes.
  if (search.get("technical") === "neutral") {
    document.documentElement.dataset.technicalPalette = "neutral";
  }
  const integration = window.CASA_PUBLIC_VIEWER_INTEGRATION || {};
  // Restore a visible selection when possible; otherwise use the deep link or adapter default.
  function start(publicData = null) {
    root.replaceChildren();
    const adapter = currentAdapter = window.CASA_PUBLIC_SCENE_ADAPTERS.create({
      ...(integration.repository || {}),
      ...(publicData || {}),
      initialSelectedId: window.history.state?.m2dViewerModuleId || requestedModuleId || undefined,
      onSelectionChange: null
    });
    if (!adapter.getState().visibleModuleIds.length) {
      const empty = document.createElement("p");
      empty.className = "viewer-empty-state";
      empty.setAttribute("role", "status");
      empty.textContent = viewerCopy("empty", "Nenhum módulo está visível no viewer neste momento.");
      root.replaceChildren(empty);
      return;
    }
    let currentView = 0;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function section(id, className, title, subtitle) {
    const block = element("section", `viewer-block ${className}`); block.id = `block-${id}`;
    if (title) {
      const heading = element("div", "block-heading");
      const left = element("div"); left.append(element("h2", "", title));
      if (subtitle) left.append(element("p", "", subtitle));
      heading.append(left); block.append(heading);
    }
    return block;
  }
  function valueFor(module, key) { return key.split(".").reduce((value, part) => value?.[part], module); }

  function renderOverview(target, module) {
    target.replaceChildren();
    target.append(element("p", "module-kicker", viewerText("overview.kicker", "{category} · Módulo {number}")
      .replace(/\{(category|number)\}/g, (_, key) => String(module[key]))));
    target.append(element("h2", "overview-title", module.title));
    if (module.benefits?.length) {
      const highlights = element("ul", "overview-highlights");
      module.benefits.forEach((item) => highlights.append(element("li", "", item)));
      target.append(highlights);
    }
    if (module.description) target.append(element("p", "overview-summary", module.description));
    // The adapter supplies only a validated public scalar.
    // Local pricebooks, URL flags and option pricing cannot authorize it.
    const basePriceCents = module.basePriceCents ?? null;
    const hasBasePrice = basePriceCents !== null;

    if (module.dimensionLabel || hasBasePrice) {
      const footer = element("div", "overview-footer");
      if (module.dimensionLabel) footer.append(element("p", "dimension-pill", module.dimensionLabel));
      if (hasBasePrice) {
        const amount = element("div", "overview-base-price");
        amount.append(element("span", "overview-base-price__label", module.campaignPriceKind === "post_campaign"
          ? "Valor pós-campanha do módulo" : viewerText("overview.basePrice", "Valor base do módulo")));
        amount.append(element("strong", "overview-base-price__amount",
          new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(basePriceCents / 100)));
        footer.append(amount);
      }
      target.append(footer);
    }
  }

  function renderViews(target, module) {
    const stage = target.querySelector(".view-stage");
    const counter = target.querySelector(".view-counter");
    const nav = target.querySelector(".mobile-view-nav");
    stage.replaceChildren(); nav.replaceChildren();
    const keys = module.views?.length ? module.views : ["front", "side", "isometric"];
    currentView = Math.min(currentView, keys.length - 1);
    keys.forEach((key, index) => {
      const spec = data.viewTypes[key] || data.viewTypes.isometric;
      const entity = adapter.getSceneEntity(module.id);
      const view = window.CASA_PUBLIC_TECHNICAL_VIEWS.render(module, spec.kind, spec.label, entity, entity && adapter.getAssetUrl(entity.asset), adapter.getSceneCanvas());
      view.classList.toggle("is-current", index === currentView); view.setAttribute("aria-current", String(index === currentView));
      stage.append(view);
      const dot = element("button"); dot.type = "button"; dot.setAttribute("aria-label", viewerViewCopy("show", "Mostrar vista {index}").replace("{index}", String(index + 1))); dot.setAttribute("aria-current", String(index === currentView));
      dot.addEventListener("click", () => { currentView = index; syncViewNavigation(keys.length); }); nav.append(dot);
    });
    counter.textContent = viewerCounter(currentView, keys.length);
    const previous = target.querySelector("[data-view-previous]"); const next = target.querySelector("[data-view-next]");
    stage.style.setProperty("--view-count", String(keys.length));
    previous.disabled = keys.length < 2; next.disabled = keys.length < 2;
    previous.onclick = () => { currentView = (currentView - 1 + keys.length) % keys.length; syncViewNavigation(keys.length); };
    next.onclick = () => { currentView = (currentView + 1) % keys.length; syncViewNavigation(keys.length); };
    let scrollTimer;
    const firstView = stage.firstElementChild;
    stage.scrollLeft = 0;
    stage.onscroll = () => {
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        if (stage.firstElementChild !== firstView || stage.scrollWidth <= stage.clientWidth + 1) return;
        const left = stage.getBoundingClientRect().left;
        const views = [...stage.children];
        const nearest = views.reduce((best, view, index) =>
          Math.abs(view.getBoundingClientRect().left - left) < Math.abs(views[best].getBoundingClientRect().left - left)
            ? index : best, 0);
        if (nearest !== currentView) {
          currentView = nearest;
          syncViewNavigation(keys.length, false);
        }
      }, 120);
    };
    function syncViewNavigation(count, scroll = true) {
      if (scroll) clearTimeout(scrollTimer);
      counter.textContent = viewerCounter(currentView, count);
      [...nav.children].forEach((dot, index) => dot.setAttribute("aria-current", String(index === currentView)));
      [...stage.children].forEach((view, index) => {
        view.classList.toggle("is-current", index === currentView);
        view.setAttribute("aria-current", String(index === currentView));
      });
      if (scroll) stage.children[currentView]?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest", inline: "start" });
    }
  }

  function renderDetails(target, module) {
    const grid = target.querySelector(".detail-grid"); grid.replaceChildren();
    const sections = data.detailLayout.filter((descriptor) => {
      const value = valueFor(module, descriptor.source);
      return Array.isArray(value) ? value.length > 0 : value != null && value !== "";
    });
    const hasRequirements = (module.requirements || []).length > 0;
    grid.classList.toggle("detail-grid--has-requirements", hasRequirements);
    sections.forEach((descriptor) => {
      const value = valueFor(module, descriptor.source);
      const panel = element("section", `detail-panel detail-panel--${descriptor.id}`);
      panel.append(element("h3", "", detailHeadingsCopy[descriptor.id]));
      const list = element("ul", "detail-list");
      (Array.isArray(value) ? value : [value]).forEach((item) => {
        const row = element("li", "detail-row");
        const icon = element("img"); icon.src = descriptor.placeholder; icon.alt = ""; icon.loading = "lazy";
        row.append(icon, element("span", "", item)); list.append(row);
      });
      panel.append(list); grid.append(panel);
    });
  }

  renderers.set("overview", (module) => renderOverview(root.querySelector("#block-overview"), module));
  renderers.set("scene", (module) => {
    root.querySelector("#sceneSelection").textContent = viewerSceneCopy("selected", "Selecionado: {number} · {title}")
      .replace(/\{(number|title)\}/g,
        (_, key) => String(module[key]));
  });
  renderers.set("views", (module) => renderViews(root.querySelector("#block-views"), module));
  renderers.set("details", (module) => renderDetails(root.querySelector("#block-details"), module));

  data.layout.forEach((blockId) => {
    if (blockId === "overview") {
      const block = section("overview", "block-overview"); root.append(block);
    } else if (blockId === "scene") {
      const block = section("scene", "block-scene",
        viewerSceneCopy("heading", "Cena interativa"),
        viewerSceneCopy("instruction", "Clique em um módulo ou use ←/→ e as teclas 1–7."));
      const stage = element("div", "scene-stage"); stage.id = "sceneStage";
      const caption = element("div", "scene-caption"); caption.id = "sceneSelection";
      block.append(stage, caption); root.append(block); adapter.mount(stage);
    } else if (blockId === "views") {
      const block = section("views", "block-views", viewerText("sections.viewsTitle", "Vistas técnicas"), viewerText("sections.viewsDescription", "Desenhos orientativos a partir das dimensões disponíveis."));
      const controls = element("div", "view-controls");
      const previous = element("button", "", "←"); previous.type = "button"; previous.dataset.viewPrevious = ""; previous.setAttribute("aria-label", viewerViewCopy("previous", "Vista anterior"));
      const counter = element("span", "view-counter", "1 / 1");
      const next = element("button", "", "→"); next.type = "button"; next.dataset.viewNext = ""; next.setAttribute("aria-label", viewerViewCopy("next", "Próxima vista"));
      controls.append(previous, counter, next); block.querySelector(".block-heading").append(controls);
      block.append(element("div", "view-stage"), element("div", "mobile-view-nav")); root.append(block);
    } else if (blockId === "details") {
      const block = section("details", "block-details", viewerText("sections.detailsTitle", "Detalhes do módulo"), viewerText("sections.detailsDescription", "Informações organizadas para consulta rápida."));
      block.append(element("div", "detail-grid")); root.append(block);
    }
  });

  adapter.subscribe(({ moduleId: id, module }) => {
    currentView = 0;
    renderers.get("overview")(module); renderers.get("scene")(module); renderers.get("views")(module); renderers.get("details")(module);
    // The scene adapter owns the hotspot's selected/pressed state. Do not
    // overwrite it from a second DOM loop with a different attribute key.
    integration.onSelectionChange?.({ moduleId: id, module, entity: adapter.getSceneEntity(id) });
  });
  const initial = adapter.getSelectedModule();
  renderers.get("overview")(initial); renderers.get("scene")(initial); renderers.get("views")(initial); renderers.get("details")(initial);
  integration.onSelectionChange?.(adapter.getSelection());
  }
  function loadViewer(restoreFocus = false) {
    const loading = document.createElement("p");
    loading.className = "viewer-public-feedback";
    loading.setAttribute("role", "status");
    loading.textContent = viewerCopy("loading", "Carregando informações publicadas…");
    loading.tabIndex = -1;
    root.replaceChildren(loading);
    if (restoreFocus) loading.focus({ preventScroll: true });
    Promise.resolve().then(async () => {
      const api = window.CasaPublicCampaignContext;
      // Legacy links still use the existing published projection. A contextual
      // link must fail closed if its context adapter is missing or invalid.
      if (!api) {
        const params = new URLSearchParams(window.location.search);
        if (["campaignId", "roomId", "unitId"].some(key => params.has(key))) throw new Error("campaign_context_unavailable");
        return window.CASA_PUBLIC_VIEWER_DATA.load();
      }
      const selected = api.selection(window.location.search);
      if (!selected) return window.CASA_PUBLIC_VIEWER_DATA.load();
      const context = await api.load(selected, window.CASA_EM_MODULOS_SCENE);
      const projection = await window.CASA_PUBLIC_VIEWER_DATA.load({ includePrices: false });
      return api.applyViewer(projection, context);
    })
      .then((projection) => {
        if (suspended) return;
        const keepFocus = document.activeElement === loading;
        start(projection);
        if (keepFocus) {
          const target = root.querySelector("h2") || root;
          target.tabIndex = -1;
          target.focus({ preventScroll: true });
        }
      })
      .catch(() => {
        if (suspended) return;
        const keepFocus = document.activeElement === loading;
        disposeViewer();
        // Retry the published endpoint only. Never substitute static data.
        const feedback = document.createElement("div");
        feedback.className = "viewer-public-feedback";
        const message = document.createElement("p");
        message.className = "viewer-public-error";
        message.setAttribute("role", "alert");
        message.textContent = viewerCopy("unavailable", "Informações temporariamente indisponíveis. Tente novamente mais tarde.");
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "viewer-retry";
        retry.textContent = viewerCopy("retry", "Tentar novamente");
        retry.addEventListener("click", () => loadViewer(true));
        feedback.append(message, retry);
        root.replaceChildren(feedback);
        if (keepFocus) retry.focus({ preventScroll: true });
      });
  }
  loadViewer();

  function viewerCopy(key, fallback) {
    const theme = window.CASA_UI_THEME;
    return theme && typeof theme.getCopy === "function"
      ? theme.getCopy("viewer.state." + key, fallback)
      : fallback;
  }
  function viewerText(key, fallback) {
    const theme = window.CASA_UI_THEME;
    return theme && typeof theme.getCopy === "function" ? theme.getCopy("viewer." + key, fallback) : fallback;
  }
  function viewerViewCopy(key, fallback) {
    const theme = window.CASA_UI_THEME;
    return theme && typeof theme.getCopy === "function"
      ? theme.getCopy("viewer.views." + key, fallback)
      : fallback;
  }
  function viewerCounter(current, total) {
    return viewerViewCopy("counter", "{current} / {total}")
      .replace("{current}", String(current + 1))
      .replace("{total}", String(total));
  }
  function viewerSceneCopy(key, fallback) {
    const theme = window.CASA_UI_THEME;
    return theme && typeof theme.getCopy === "function"
      ? theme.getCopy("viewer.scene." + key, fallback)
      : fallback;
  }
  let suspended = false;
  let currentAdapter = null;

  function disposeViewer() {
    currentAdapter?.unmount();
    currentAdapter = null;
    renderers.clear();
  }
  // A restored page must recheck publication, including revoked prices and visibility.
  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) return;
    suspended = true;
    const moduleId = currentAdapter?.getSelection().moduleId;
    if (moduleId) {
      try { window.history.replaceState({ ...window.history.state, m2dViewerModuleId: moduleId }, ""); }
      catch { /* Selection is optional when history is unavailable. */ }
    }
    disposeViewer();
    root.replaceChildren();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) window.location.reload();
  });
})();
