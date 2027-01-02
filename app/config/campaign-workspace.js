(function startCampaignWorkspace() {
  "use strict";
  if (!document.documentElement.hasAttribute("data-campaign-context")) return;
  const api = window.CasaPublicCampaignContext;
  const host = document.createElement("section");
  host.className = "campaign-workspace";
  host.setAttribute("aria-label", "Configuração da campanha");
  document.querySelector(".workspace").before(host);
  const el = (tag, text) => { const node = document.createElement(tag); if (text) node.textContent = text; return node; };
  function feedback(message, retry = false) {
    host.replaceChildren();
    const status = el("p", message); status.setAttribute("role", retry ? "alert" : "status"); host.append(status);
    if (retry) {
      const button = el("button", "Tentar novamente"); button.type = "button";
      button.addEventListener("click", load); host.append(button);
    }
    const back = el("a", "Voltar às campanhas"); back.href = "/#ambientes"; host.append(back);
  }
  async function load() {
    feedback("Carregando a configuração da campanha…");
    try {
      const selected = api.selection(location.search);
      if (!selected) throw new Error("missing_context");
      const response = await fetch("/api/campaign-configurator?" + api.query(selected), { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error("buyer_unavailable");
      const buyer = api.validateWorkspace(await response.json());
      const resources = window.CasaCampaignSceneBindings.createResourceRegistry([{
        scene: window.CASA_EM_MODULOS_SCENE, catalog: window.CASA_EM_MODULOS_CATALOG,
        masks: window.CASA_EM_MODULOS_MASK_DATA
      }]);
      const binding = window.CasaCampaignSceneBindings.resolve(buyer.context.collectionId,
        buyer.context.collectionRevision, buyer.context.sceneId, buyer.context.sceneVersion);
      const resolved = resources.resolve(binding);
      if (!resolved) throw new TypeError();
      const context = api.validate(buyer.context, selected, resolved.scene);
      const { scene, catalog, masks } = resolved;
      const allowed = new Set(context.modules.filter(item => item.status === "available").map(item => item.id));
      const products = catalog.modules.filter(item => allowed.has(item.entityId) && buyer.objects[item.entityId]);
      if (!allowed.size || products.length !== allowed.size) throw new Error("unsupported_modules");
      const core = window.CasaModulesCore, visibility = window.CasaModulesVisibility;
      const component = window.CasaModulesSceneComponent;
      const state = core.createInitialState(scene);
      // The scene defaults cannot authorize a module outside this campaign.
      scene.entities.filter(entity => entity.kind === "module" && entity.controllable)
        .forEach(entity => core.setEntityVisibility(state, entity.id, allowed.has(entity.id)));
      // Older workspace DTOs identify the kitchen light by its legacy ID.
      const lightingIds = new Set(buyer.lightingIds ?? (buyer.lightingAvailable ? ["lighting-08"] : []));
      if ([...lightingIds].some(id => !scene.entities.some(entity => entity.id === id && entity.kind === "lighting" && entity.controllable)))
        throw new Error("unsupported_lighting");
      scene.entities.filter(entity => entity.kind === "lighting" && entity.controllable)
        .forEach(entity => core.setEntityVisibility(state, entity.id, false));
      core.setGlobalSelection(state, { serviceIds: [] });
      host.replaceChildren();
      host.append(el("h2", "Configuração da campanha"),
        el("p", selected.campaignId + " · " + selected.roomId + (selected.unitId ? " · " + selected.unitId : "")),
        el("p", "A seleção será validada e calculada no servidor ao criar a negociação."));
      const stage = el("div"); stage.className = "campaign-stage";
      const base = el("img"); base.className = "scene-layer"; base.alt = scene.label;
      const layers = el("div"); layers.className = "campaign-layers";
      const hotspots = el("div"); hotspots.className = "scene-hotspots";
      stage.append(base, layers, hotspots); host.append(stage);
      component.renderLayers(scene, base, layers, masks);
      component.renderHotspots(scene, products, hotspots);
      const list = el("fieldset"); list.append(el("legend", "Módulos disponíveis")); host.append(list);
      const controls = new Map();
      const serviceControls = new Map();
      const serviceIds = new Set(buyer.services.map(service => service.id));
      const status = el("p"); status.setAttribute("role", "status");
      let negotiateButton = null, validSelection = true;
      function sync() {
        const effective = window.CasaModulesConfiguration.resolveEventState(scene, state, buyer.events, buyer.dependencies);
        const active = id => Object.hasOwn(effective.visibilityByEntity, id)
          ? effective.visibilityByEntity[id] : effective.globalSelections.serviceIds.includes(id);
        validSelection = effective.globalSelections.serviceIds.every(id => serviceIds.has(id)) &&
          scene.entities.every(entity => !active(entity.id) || (
          (entity.kind !== "module" || allowed.has(entity.id))
          && (entity.kind !== "lighting" || lightingIds.has(entity.id))
          && window.CasaModulesConfiguration.requirementsForEntity(scene, entity.id, buyer.dependencies).every(active)));
        layers.hidden = hotspots.hidden = !validSelection;
        if (negotiateButton) negotiateButton.disabled = !validSelection;
        const resolved = visibility.resolveVisibility(scene, effective);
        layers.querySelectorAll(".layer-group").forEach(layer => {
          const visible = Boolean(resolved[layer.dataset.entityId]?.visible);
          layer.classList.toggle("is-hidden", !visible); layer.setAttribute("aria-hidden", String(!visible));
        });
        component.updateHotspots(hotspots, resolved, state.selectedEntityId);
        controls.forEach((input, id) => { input.checked = active(id); });
        serviceControls.forEach((input, id) => { input.checked = active(id); });
        if (!validSelection) status.textContent = "A seleção exige itens indisponíveis nesta campanha. Revise os módulos.";
      }
      let dirty = false;
      function markDirty() {
        if (dirty) return;
        dirty = true;
      }
      window.addEventListener("beforeunload", event => {
        if (dirty) { event.preventDefault(); event.returnValue = ""; }
      });
      function toggle(id, checked) {
        if (!allowed.has(id) && !lightingIds.has(id)) return;
        const requirements = key => window.CasaModulesConfiguration.requirementsForEntity(scene, key, buyer.dependencies);
        const permitted = key => allowed.has(key) || lightingIds.has(key);
        function selectRequired(key, visiting = new Set()) {
          if (visiting.has(key)) return true;
          if (!permitted(key)) return false;
          visiting.add(key);
          return requirements(key).every(required => selectRequired(required, visiting));
        }
        if (checked && !selectRequired(id)) {
          sync(); status.textContent = "Os itens necessários não estão disponíveis nesta campanha."; return;
        }
        function applyRequired(key, seen = new Set()) {
          if (seen.has(key)) return;
          seen.add(key); core.setEntityVisibility(state, key, true);
          requirements(key).forEach(required => applyRequired(required, seen));
        }
        function removeDependents(key, seen = new Set()) {
          if (seen.has(key)) return;
          seen.add(key);
          scene.entities.filter(entity => requirements(entity.id).includes(key)).forEach(entity => {
            core.setEntityVisibility(state, entity.id, false); removeDependents(entity.id, seen);
          });
        }
        if (checked) applyRequired(id); else removeDependents(id);
        core.setEntityVisibility(state, id, checked); state.selectedEntityId = id;
        markDirty();
        sync();
        if (validSelection) status.textContent = state.visibilityByEntity[id] !== controls.get(id)?.checked
          ? "Seleção ajustada pelas regras da configuração."
          : checked ? "Módulo incluído na simulação." : "Módulo removido da simulação.";
      }
      products.forEach(product => {
        const label = el("label"), input = el("input"); input.type = "checkbox";
        input.addEventListener("change", () => toggle(product.entityId, input.checked));
        label.append(input, document.createTextNode(buyer.objects[product.entityId].title));
        list.append(label); controls.set(product.entityId, input);
      });
      for (const id of lightingIds) {
        const label = el("label"), input = el("input"); input.type = "checkbox";
        input.addEventListener("change", () => toggle(id, input.checked));
        label.append(input, document.createTextNode(scene.entities.find(entity => entity.id === id).label || "Iluminação"));
        list.append(label); controls.set(id, input);
      }
      const serviceList = el("fieldset"); serviceList.append(el("legend", "Serviços adicionais"));
      for (const service of buyer.services) {
        const label = el("label"), input = el("input"); input.type = "checkbox";
        input.checked = state.globalSelections.serviceIds.includes(service.id);
        input.addEventListener("change", () => {
          const requested = input.checked;
          core.setGlobalService(state, service.id, requested);
          markDirty();
          sync();
          if (validSelection) status.textContent = input.checked !== requested
            ? "Seleção ajustada pelas regras da configuração."
            : requested ? "Serviço incluído na simulação." : "Serviço removido da simulação.";
        });
        serviceControls.set(service.id, input);
        label.append(input, document.createTextNode(service.title)); serviceList.append(label);
      }
      if (buyer.services.length) host.append(serviceList);
      hotspots.addEventListener("click", event => {
        const button = event.target.closest("[data-select-scene-entity]");
        if (!button) return;
        state.selectedEntityId = button.dataset.entityId; sync();
        status.textContent = buyer.objects[state.selectedEntityId].title;
      });
      const back = el("a", "Voltar às campanhas"); back.href = "/#ambientes";
      if (buyer.canNegotiate === true) {
        const negotiate = negotiateButton = el("button", "Preparar negociação"); negotiate.type = "button";
        negotiate.addEventListener("click", async () => {
          if (!validSelection) return;
          try {
            const { stageCommercialSelection } = await import("/commercial/selection-handoff.mjs");
            stageCommercialSelection({ ...selected, collectionId: context.collectionId, collectionRevision: context.collectionRevision, state });
            dirty = false; location.assign("/commercial/");
          } catch { status.textContent = "Não foi possível transferir a seleção. Tente novamente."; }
        });
        host.append(negotiate);
      }
      host.append(status, back); sync();
    } catch {
      feedback("Não foi possível validar a configuração desta campanha. Verifique seu acesso e tente novamente.", true);
    }
  }
  load();
})();
