(function () {
  "use strict";
  const status = document.getElementById("status");
  if (!["localhost", "127.0.0.1", ""].includes(location.hostname)) {
    status.textContent = "Estudo disponível somente localmente.";
    return;
  }
  const api = window.CasaSceneContexts;
  const kitchen = api.createContext({
    scene: window.CASA_EM_MODULOS_SCENE, catalog: window.CASA_EM_MODULOS_CATALOG,
    masks: window.CASA_EM_MODULOS_MASK_DATA, source: "Produto · cena existente",
    capabilities: { render: true, selection: true, visibility: true, finishes: true, pricing: false, public: false, seller: false }
  });
  const laundry = api.createContext(window.CASA_LAUNDRY_STUDY);
  // A second local study revision reuses the same assets. It has no published
  // collection, prices or access rights and exists only to exercise revision changes.
  const revisedStudy = structuredClone(window.CASA_LAUNDRY_STUDY);
  revisedStudy.scene.manifestVersion = "lavanderia-estudo@r2-lab";
  revisedStudy.scene.defaultConfiguration.visible = ["laundry-upper"];
  const laundryRevision = api.createContext(revisedStudy);
  const session = api.createSession([kitchen, laundry], kitchen.id);
  const reload = document.getElementById("reload-study");
  const renderer = window.CasaModulesSceneComponent;
  const visibility = window.CasaModulesVisibility;
  const core = window.CasaModulesCore;
  const base = document.getElementById("base");
  const layers = document.getElementById("layers");
  const hotspots = document.getElementById("hotspots");
  const controls = document.getElementById("controls");
  let selected = null;
  let unbindKeyboard = () => {};
  let studyAdapter = null;
  const kitchenStage = document.getElementById("kitchen-stage");
  const studyStage = document.getElementById("study-stage");
  function mountStudy(state) {
    studyAdapter?.unmount();
    studyAdapter = window.CASA_PUBLIC_SCENE_ADAPTERS.createLocalStudyAdapter(session.get().context, {
      sceneState: state, initialSelectedId: selected, assetPrefix: "../../../app/",
      onSelectionChange(selection) { selected = selection.moduleId; }
    });
    studyAdapter.mount(studyStage);
    selected = studyAdapter.getState().selectedEntityId;
  }
  function update() {
    const { context, state } = session.get();
    if (studyAdapter) {
      status.textContent = context.scene.label + " · " + context.revision + " · preços indisponíveis neste estudo";
      return;
    }
    const resolved = visibility.resolveVisibility(context.scene, state);
    for (const group of layers.children) group.hidden = !resolved[group.dataset.entityId]?.visible;
    renderer.updateHotspots(hotspots, resolved, selected);
    unbindKeyboard();
    const selectable = context.catalog.modules.filter(product => resolved[product.entityId]?.visible);
    unbindKeyboard = renderer.bindKeyboard(hotspots, selectable, () => selected, id => {
      selected = id;
      update();
    });
    status.textContent = context.scene.label + " · " + context.revision + " · preços indisponíveis neste estudo";
  }
  function render() {
    const { context, state } = session.get();
    studyAdapter?.unmount();
    studyAdapter = null;
    unbindKeyboard();
    const isStudy = context.id === laundry.id;
    reload.hidden = !isStudy;
    kitchenStage.hidden = isStudy;
    studyStage.hidden = !isStudy;
    (isStudy ? studyStage : kitchenStage).style.aspectRatio = context.scene.canvas.width + "/" + context.scene.canvas.height;
    selected = context.catalog.modules.find(m => state.visibilityByEntity[m.entityId])?.entityId || null;
    if (isStudy) {
      layers.replaceChildren();
      hotspots.replaceChildren();
      mountStudy(state);
    }
    else {
      renderer.renderLayers(context.scene, base, layers, context.masks, "../../../app/", { setLayerZIndex: true });
      renderer.renderHotspots(context.scene, context.catalog.modules, hotspots);
    }
    controls.replaceChildren();
    for (const product of context.catalog.modules) {
      const label = document.createElement("label");
      const checkbox = document.createElement("input"); checkbox.type = "checkbox";
      checkbox.checked = Boolean(state.visibilityByEntity[product.entityId]);
      checkbox.addEventListener("change", () => {
        session.update(current => core.setEntityVisibility(current, product.entityId, checkbox.checked));
        if (selected === product.entityId && !checkbox.checked) selected = null;
        if (studyAdapter) mountStudy(state);
        update();
      });
      label.append(checkbox, product.title); controls.append(label);
    }
    update();
  }
  reload.addEventListener("click", () => {
    const { context } = session.get();
    if (context.id !== laundry.id) return;
    const next = context.revision === laundry.revision ? laundryRevision : laundry;
    session.replaceContext(next, context.revision);
    render();
  });
  document.getElementById("scene").addEventListener("change", event => {
    session.select(event.target.value); render();
  });
  hotspots.addEventListener("click", event => {
    const button = event.target.closest("[data-select-scene-entity]");
    if (button) { selected = button.dataset.entityId; update(); }
  });
  render();
})();
