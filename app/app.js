(function startConfigurator(global) {
  "use strict";

  function uiCopy(path, fallback) {
    const theme = global.CASA_UI_THEME;
    return theme && typeof theme.getCopy === "function" ? theme.getCopy(path, fallback) : fallback;
  }

  function formatDetailCopy(template, values) {
    return template.replace(/\{([A-Za-z][A-Za-z0-9]*)\}/g, (match, key) =>
      Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match);
  }

  function finishCopy(key, fallback, values = {}) {
    return uiCopy("configurator.finishSwatches." + key, fallback)
      .replace(/\{(finish|module)\}/g, (match, name) =>
        Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : match);
  }
  // Contextual sessions use the dedicated, fail-closed campaign workspace.
  if (global.document.documentElement.hasAttribute("data-campaign-context")) return;
  if (!ensureRuntimeAvailable()) return;
  let scene = structuredClone(global.CASA_EM_MODULOS_SCENE);
  const inlineMasks = global.CASA_EM_MODULOS_MASK_DATA;
  const core = global.CasaModulesCore;
  const visibility = global.CasaModulesVisibility;
  const validation = global.CasaModulesValidation;
  const fingerprint = global.CasaModulesFingerprint;
  const finishes = global.CasaModulesFinishes;
  const sceneComponent = global.CasaModulesSceneComponent;
  let catalog = structuredClone(global.CASA_EM_MODULOS_CATALOG);
  const configurationCore = global.CasaModulesConfiguration;
  const flowCore = global.CasaModulesFlow;
  const layoutProfiles = global.CasaModulesLayoutProfiles;
  const presentationCore = global.CasaModulesPresentation;
  let presentationPolicy = global.CASA_EM_MODULOS_PRESENTATION_POLICY;
  const administrationV5 = global.CasaModulesAdministrationV5;
  const buyerProjection = global.CasaModulesPublishedBuyerProjection;
  const flowLayout = global.CasaModulesFlowLayout;
  const hierarchyDefaults = global.CASA_EM_MODULOS_HIERARCHY_DEFAULTS;
  const priceBook = structuredClone(global.CASA_EM_MODULOS_PRICE_BOOK);
  const pricingContract = global.CasaModulesPricingContract;
  const pricing = global.CasaModulesPricing;
  let pricingRules = null;
  let configuratorSettings = global.CASA_EM_MODULOS_CONFIGURATOR_DEFAULTS;
  let finishSettings = new Map(catalog.options.finishes.map((finish) => [finish.id, { scope: "global", enabled: finish.status === "published", moduleIds: catalog.modules.map((module) => module.entityId) }]));
  let dynamicDependencies = [];
  let dynamicEvents = [];
  let configuredObjectAssets = {};
  let normalizedFlow = null;
  let flowLayoutErrors = [];
  let initialStateApplied = false;

  function amountPricingCents(role, id) {
    const rule = pricing.amountRule(pricingRules, role, id);
    return rule?.cents ?? null;
  }

  function handleFrontTotal() {
    return Number.isSafeInteger(pricingRules?.allocation?.handleFrontTotal)
      ? pricingRules.allocation.handleFrontTotal
      : 0;
  }

  if (!scene || !inlineMasks || !core || !visibility || !validation || !fingerprint || !finishes || !sceneComponent || !catalog || !priceBook || !pricingContract || !pricing || !configurationCore || !flowCore || !layoutProfiles || !presentationCore || !presentationPolicy || !flowLayout || !hierarchyDefaults || !configuratorSettings || !administrationV5 || !buyerProjection) {
    throw new Error("Não foi possível carregar os dados da cena 2D.");
  }
  try { validation.assertValidScene(scene); } catch (error) { failClosedPublishedConfiguration(error); return; }

  function publishNormalizedFlow(settings) {
    normalizedFlow = flowCore.normalizeFlow(settings, configurationCore.itemRegistry(catalog), hierarchyDefaults);
    presentationCore.assertValidPolicy(presentationPolicy, layoutProfiles.PROFILES, normalizedFlow);
    global.CASA_NORMALIZED_FLOW = normalizedFlow;
    global.CASA_KEYBOARD_SHORTCUTS?.setFlow?.(normalizedFlow);
    return normalizedFlow;
  }

  const initialAdministration = configurationCore.createDefaultAdministration(configuratorSettings, catalog, priceBook, scene);
  pricingRules = pricingContract.normalize(priceBook.pricing);
  dynamicDependencies = initialAdministration.dependencies;
  dynamicEvents = initialAdministration.events;
  configuredObjectAssets = initialAdministration.objectAssets;
  publishNormalizedFlow(initialAdministration);

  let state = core.createInitialState(scene);
  let currentStep = "modules";
  let detailOrigin = null;
  const moduleViewScrollTopById = new Map();
  let mobileScenePinEnabled = true;
  let mobileSceneIsMini = false;
  let mobileSceneAnchorHeight = 0;
  let mobileSceneTransparent = false;
  let mobilePipSizeIndex = 1;
  let mobilePipPosition = null;
  let mobilePipWidth = null;

  const sceneBase = document.getElementById("sceneBase");
  const sceneLayers = document.getElementById("sceneLayers");
  const sceneViewer = document.getElementById("viewer");
  const sceneImageFallback = document.getElementById("sceneImageFallback");
  const sceneHotspots = document.getElementById("sceneHotspots");
  const moduleList = document.getElementById("moduleList");
  const finishSwatches = document.getElementById("finishSwatches");
  const moduleDetail = document.getElementById("moduleDetail");
  const selectionFrame = document.getElementById("selectionFrame");
  const viewerHint = document.getElementById("viewerHint");
  const summaryContent = document.getElementById("summaryContent");
  const nextStepButton = document.getElementById("nextStepButton");
  const configurationValue = document.getElementById("configurationValue");
  const modulesPanel = document.getElementById("modulesPanel");
  const moduleDetailPlaceholder = document.getElementById("moduleDetailPlaceholder");
  const finishesStagePanel = document.getElementById("finishesStagePanel");
  const frontFinishPanel = document.getElementById("frontFinishPanel");
  const stonePanel = document.getElementById("stonePanel");
  const servicesPanel = document.getElementById("servicesPanel");

  if (sceneImageFallback) {
    const status = sceneImageFallback.querySelector(".scene-image-fallback__status");
    const description = sceneImageFallback.querySelector(".scene-image-fallback__description");
    if (status) status.textContent = uiCopy("viewer.scene.fallbackStatus", "Imagem indisponível");
    if (description) description.textContent = uiCopy("viewer.scene.fallbackDescription", "A composição completa da cozinha não pôde ser exibida.");
  }

  function coverSceneForUnavailableImage() {
    if (!sceneViewer || !sceneImageFallback || !sceneImageFallback.hidden) return;
    if (sceneHotspots && sceneHotspots.contains(document.activeElement)) { sceneViewer.tabIndex = -1; sceneViewer.focus({ preventScroll: true }); }
    sceneViewer.querySelectorAll(".scene-layer, #sceneLayers, #sceneHotspots, #alignmentGrid, #selectionFrame").forEach((element) => { element.hidden = true; });
    sceneImageFallback.hidden = false;
    sceneViewer.dataset.sceneImageUnavailable = "true";
    sceneViewer.setAttribute("aria-label", uiCopy(
      "viewer.scene.fallbackAccessibleLabel",
      "Cena da cozinha indisponível. A composição completa não pôde ser exibida."
    ));
  }

  function handleSceneImageError(event) {
    const image = event.target;
    if (!image || image.tagName !== "IMG") return;
    if (image === sceneBase) {
      coverSceneForUnavailableImage();
      return;
    }
    const layerGroup = image.closest(".layer-group");
    if (!layerGroup || layerGroup.hidden || layerGroup.classList.contains("is-hidden")) return;
    coverSceneForUnavailableImage();
  }

  sceneViewer?.addEventListener("error", handleSceneImageError, true);
  const summaryPanel = document.getElementById("summaryPanel");
  const lightingToggle = document.getElementById("lightingToggle");
  const configurationAnnouncement = document.getElementById("configurationAnnouncement");
  const handleOptions = document.getElementById("handleOptions");
  const servicesChecklist = document.getElementById("servicesChecklist");
  const stonePackageOptions = document.getElementById("stonePackageOptions");
  const stoneSkirtingToggle = document.getElementById("stoneSkirtingToggle");
  const viewerCard = document.getElementById("viewerCard");
  const viewerPipControls = document.querySelector(".viewer-pip-controls");
  const viewerAnchor = document.getElementById("viewerAnchor");
  const viewerPinSentinel = document.getElementById("viewerPinSentinel");
  const mobileScenePin = document.getElementById("mobileScenePin");
  const mobileSceneTransparency = document.getElementById("mobileSceneTransparency");
  const mobileSceneResize = document.getElementById("mobileSceneResize");
  const mobileSceneResizeHandle = document.getElementById("mobileSceneResizeHandle");
  const mobileSceneRepin = document.getElementById("mobileSceneRepin");
  if (viewerCard) viewerCard.setAttribute("aria-label", uiCopy("configurator.miniScene.viewerLabel", "Visualização da cozinha"));
  if (viewerPipControls) viewerPipControls.setAttribute("aria-label", uiCopy("configurator.miniScene.controlsLabel", "Controles da mini-cena"));
  if (mobileSceneTransparency) {
    mobileSceneTransparency.setAttribute("aria-label", uiCopy("configurator.miniScene.transparency", "Alternar transparência"));
    mobileSceneTransparency.title = uiCopy("configurator.miniScene.transparency", "Alternar transparência");
  }
  if (mobileSceneResize) {
    mobileSceneResize.setAttribute("aria-label", uiCopy("configurator.miniScene.resize.ariaLabel", "Alterar tamanho da mini-cena"));
    mobileSceneResize.title = uiCopy("configurator.miniScene.resize.title", "Alterar tamanho");
  }
  const flowNav = document.querySelector(".flow-nav");
  const flowActions = document.querySelector(".flow-actions");
  const stagePanels = new Map([
    ["modules", modulesPanel], ["finishes", finishesStagePanel], ["services", servicesPanel], ["summary", summaryPanel]
  ]);
  const selectedFinishDescription = document.getElementById("selectedFinishDescription");
  const catalogByEntityId = new Map(catalog.modules.map((module) => [module.entityId, module]));
  const serviceById = new Map(catalog.services.map((service) => [service.id, service]));
  const stageConfig = (id) => normalizedFlow?.stages?.find((stage) => stage.id === id) || null;
  const stageItemIds = (stage) => stage?.groups?.flatMap((group) => group.sections.flatMap((section) => section.itemIds)) || [];
  const stageKind = (stage) => stage?.kind || stage?.id;
  const boundFlowSectionFor = (element) => {
    if (!element) return null;
    const stageId = element.closest("[data-flow-group-grid]")?.dataset.flowGroupGrid;
    const sectionId = element.closest("[data-keyboard-section]")?.dataset.keyboardSection;
    if (!stageId || !sectionId) return null;
    const stage = normalizedFlow?.stages?.find((entry) => entry.id === stageId);
    return stage?.groups.flatMap((group) => group.sections).find((section) => section.id === sectionId) || null;
  };
  const itemAvailable = (itemId) => flowCore.itemAvailable(normalizedFlow, itemId);
  const stageOwns = (stageId, itemId) => flowCore.stageOwns(normalizedFlow, stageId, itemId);
  const enabledStages = () => (normalizedFlow?.stages || []).filter((stage) => stage.enabled);
  const moduleIdSet = new Set(catalog.modules.map((item) => item.entityId));
  const configuredModuleIds = () => new Set(enabledStages().flatMap(stageItemIds).filter((id) => moduleIdSet.has(id)));
  const requirementsForEntity = (entityId) =>
    configurationCore.requirementsForEntity(
      scene, entityId, dynamicDependencies
    );
  const eventIsActive = (rule) =>
    configurationCore.isEventActive(state, rule);
  const eventOverrideForTarget = (id) => dynamicEvents.find((rule) => rule.action === "set-enabled" && rule.targetId === id && eventIsActive(rule));
  const eventAdjustedState = () => configurationCore.resolveEventState(scene, state, dynamicEvents, dynamicDependencies);
  const selectionIsActive = (id) => {
    const effective = eventAdjustedState();
    return Object.hasOwn(effective.visibilityByEntity, id) ? Boolean(effective.visibilityByEntity[id]) : Boolean(effective.globalSelections?.serviceIds?.includes(id));
  };
  const detailPageByEntity = new Map();
  const detailInteractionByEntity = new Set();
  const detailViewsCollapsedByEntity = new Set();
  const detailSelectionPulseByEntity = new Set();
  const detailNavigationAttentionByEntity = new Set();
  let detailCarouselTimer = null;
  let detailCarouselTransitionTimer = null;
  let lastResolved = null;
  const customStagePanels = new Map();
  const originalSceneEntities = new Map(scene.entities.map((entity) => [entity.id, structuredClone(entity)]));

  function configuredEntity(entity) {
    const assets = configuredObjectAssets[entity.id];
    return assets ? { ...entity, asset: assets.imageAsset || originalSceneEntities.get(entity.id)?.asset || entity.asset, maskAsset: assets.maskAsset || originalSceneEntities.get(entity.id)?.maskAsset || entity.maskAsset } : entity;
  }

  function setFlowLayoutErrors(errors) {
    flowLayoutErrors = errors;
    global.CASA_FLOW_LAYOUT_ERRORS = flowLayoutErrors.map((error) => ({ ...error }));
    if (errors.length) console.error("Flow layout invariant failure", errors);
  }

  function validateRendererComponentBinding(stageId, section, element, context = {}) {
    const expected = section?.component;
    const bound = element?.dataset?.renderComponent || "";
    if (!bound) {
      return [{
        code: "missing-component-binding",
        stageId,
        sectionId: section?.id,
        component: expected,
        ...context,
        message: `missing renderer component: ${stageId}/${section?.id}`
      }];
    }
    if (bound !== expected) {
      return [{
        code: "component-binding-mismatch",
        stageId,
        sectionId: section?.id,
        component: expected,
        boundComponent: bound,
        ...context,
        message: `renderer component mismatch: ${stageId}/${section?.id} expected ${expected} but found ${bound}`
      }];
    }
    element.dataset.flowComponent = expected;
    return [];
  }

  function validateCustomStageBindings() {
    const errors = [];
    (normalizedFlow?.stages || []).filter((stage) => stage.kind === "custom" && stage.enabled).forEach((stage) => {
      const plan = flowLayout.stageLayout(normalizedFlow, stage.id);
      const panel = customStagePanels.get(stage.id);
      if (!plan || !panel) {
        errors.push({ code: "missing-custom-stage-binding", stageId: stage.id, message: `missing custom stage renderer: ${stage.id}` });
        return;
      }
      const sections = plan.groups.flatMap((group) => group.sections);
      sections.forEach((section) => {
        const matches = [...panel.querySelectorAll("[data-keyboard-section]")]
          .filter((element) => element.dataset.keyboardSection === section.id);
        if (matches.length !== 1) {
          errors.push({
            code: matches.length ? "duplicate-section-binding" : "missing-section-binding",
            stageId: stage.id,
            sectionId: section.id,
            message: matches.length
              ? `multiple renderer sections: ${stage.id}/${section.id}`
              : `missing renderer section: ${stage.id}/${section.id}`
          });
          return;
        }
        errors.push(...validateRendererComponentBinding(stage.id, section, matches[0]));
      });
    });
    return errors;
  }

  function mountStageGroups(stageId, stageRoot) {
    const plan = flowLayout.stageLayout(normalizedFlow, stageId);
    if (!plan || !stageRoot) return [];
    const grids = [...stageRoot.querySelectorAll(":scope > [data-flow-group-grid]")];
    if (grids.length !== 1) {
      return [{
        code: grids.length ? "ambiguous-group-grid" : "missing-group-grid",
        stageId,
        message: grids.length
          ? `multiple group grids for ${stageId}`
          : `missing group grid for ${stageId}`
      }];
    }
    const grid = grids[0];
    grid.dataset.flowGroupGrid = stageId;

    const errors = [];
    const shells = [...grid.querySelectorAll(":scope > [data-flow-group-shell]")];
    const groupSlots = [...grid.querySelectorAll(":scope > [data-flow-group-slot]")];
    const shellById = new Map(shells.map((shell) => [shell.dataset.flowGroupShell, shell]));
    const expectedGroupIds = new Set(plan.groups.map((group) => group.id));
    const expectedSectionIds = new Set(plan.groups.flatMap((group) => group.sections.map((section) => section.id)));
    const allSectionElements = [...grid.querySelectorAll("[data-keyboard-section]")];
    const sectionSlots = [...grid.querySelectorAll("[data-flow-section-slot]")];
    if (shellById.size !== shells.length) return duplicateGroupBindingErrors(shells, stageId);
    allSectionElements.forEach((element) => {
      const expected = expectedSectionIds.has(element.dataset.keyboardSection);
      if (!expected && element.dataset.flowGeneratedSection === "true") {
        [...element.querySelectorAll(":scope > [data-flow-section-slot]")].forEach((slot) => {
          slot.hidden = true;
          grid.append(slot);
        });
        element.remove();
        return;
      }
      element.hidden = !expected;
    });
    sectionSlots.forEach((slot) => {
      const owner = slot.closest("[data-keyboard-section]");
      slot.hidden = !owner || !expectedSectionIds.has(owner.dataset.keyboardSection);
    });

    shells.forEach((shell) => {
      const groupId = shell.dataset.flowGroupShell;
      const expected = expectedGroupIds.has(groupId);
      const claimedNeutralSlot = shell.dataset.flowGeneratedGroup === "true" && Boolean(shell.dataset.flowGroupSlot);
      if (!expected && claimedNeutralSlot) {
        shell.hidden = true;
        shell.querySelectorAll("[data-flow-group-label]").forEach((label) => {
          label.textContent = "";
        });
        delete shell.dataset.flowGroupShell;
        delete shell.dataset.flowGeneratedGroup;
        delete shell.dataset.flowGroup;
        delete shell.dataset.flowSpan;
        shellById.delete(groupId);
        return;
      }
      shell.hidden = !expected;
    });
    groupSlots.forEach((slot) => {
      if (!slot.dataset.flowGroupShell) slot.hidden = true;
    });

    const shellClassName = String(grid.dataset.flowGroupClass || "").trim();
    const syncGroupLabel = (shell, group) => {
      shell.querySelectorAll("[data-flow-group-label]").forEach((label) => {
        label.textContent = group.label;
      });
    };
    const createGroupShell = (group) => {
      const affinitySlots = groupSlots.filter((slot) =>
        !slot.dataset.flowGroupShell
        && slot.dataset.flowGroupSlot === group.id
      );
      if (affinitySlots.length > 1) {
        return {
          element: null,
          error: {
            code: "ambiguous-group-slot",
            stageId,
            groupId: group.id,
            message: `multiple neutral renderer group slots match ${stageId}/${group.id}`
          }
        };
      }
      if (affinitySlots.length === 1) {
        const shell = affinitySlots[0];
        shell.dataset.flowGroupShell = group.id;
        shell.dataset.flowGeneratedGroup = "true";
        shell.hidden = false;
        syncGroupLabel(shell, group);
        shellById.set(group.id, shell);
        return { element: shell, error: null };
      }
      if (!shellClassName) {
        return {
          element: null,
          error: {
            code: "missing-group-binding",
            stageId,
            groupId: group.id,
            message: `missing renderer group: ${stageId}/${group.id}`
          }
        };
      }
      const shell = document.createElement("div");
      shell.className = shellClassName;
      shell.dataset.flowGroupShell = group.id;
      shell.dataset.flowGeneratedGroup = "true";
      grid.append(shell);
      shellById.set(group.id, shell);
      return { element: shell, error: null };
    };

    const createSectionShell = (section) => {
      const unclaimedCompatibleSlots = sectionSlots.filter((slot) =>
        !slot.closest("[data-keyboard-section]")
        && slot.dataset.renderComponent === section.component
      );
      const affinitySlots = unclaimedCompatibleSlots.filter((slot) =>
        slot.dataset.flowSlotItem
        && section.itemIds.includes(slot.dataset.flowSlotItem)
      );
      const genericSlots = unclaimedCompatibleSlots.filter((slot) => !slot.dataset.flowSlotItem);
      const compatibleSlots = affinitySlots.length ? affinitySlots : genericSlots;
      if (compatibleSlots.length !== 1) {
        return {
          element: null,
          error: {
            code: compatibleSlots.length ? "ambiguous-section-slot" : "missing-section-binding",
            stageId,
            sectionId: section.id,
            component: section.component,
            message: compatibleSlots.length
              ? `multiple neutral renderer slots match ${stageId}/${section.id}`
              : `missing renderer section: ${stageId}/${section.id}`
          }
        };
      }

      const slot = compatibleSlots[0];
      const sectionClassName = String(slot.dataset.flowSectionClass || "").trim();
      if (!sectionClassName) {
        return {
          element: null,
          error: {
            code: "missing-section-class",
            stageId,
            sectionId: section.id,
            component: section.component,
            message: `missing visual section class for ${stageId}/${section.id}`
          }
        };
      }

      const element = document.createElement("section");
      element.className = sectionClassName;
      element.dataset.keyboardSection = section.id;
      element.dataset.keyboardBehavior = section.behavior;
      element.dataset.renderComponent = section.component;
      element.dataset.flowGeneratedSection = "true";
      const heading = document.createElement("h3");
      heading.id = `flowSectionHeading-${stageId}-${section.id}`;
      const headingClassName = String(slot.dataset.flowSectionHeadingClass || "").trim();
      if (headingClassName) heading.className = headingClassName;
      heading.textContent = section.label;
      element.setAttribute("aria-labelledby", heading.id);
      slot.hidden = false;
      element.append(heading, slot);
      allSectionElements.push(element);
      return { element, error: null };
    };

    plan.groups.forEach((group) => {
      let shell = shellById.get(group.id);
      if (!shell) {
        const generated = createGroupShell(group);
        if (generated.error) {
          errors.push(generated.error);
          return;
        }
        shell = generated.element;
      }

      shell.hidden = false;
      syncGroupLabel(shell, group);
      shell.dataset.flowGroup = group.id;
      shell.dataset.flowSpan = String(group.span);
      grid.append(shell);

      const ordered = [];
      group.sections.forEach((section) => {
        // Authored V5 hierarchy can move a semantic section between groups.
        // Resolve its unique DOM owner across the stage, then append it to the
        // destination shell below so its interactive adapters move with it.
        let matches = allSectionElements.filter((element) =>
          grid.contains(element) && element.dataset.keyboardSection === section.id
        );
        if (!matches.length) {
          const generated = createSectionShell(section);
          if (generated.element) matches = [generated.element];
          else if (generated.error) {
            errors.push({ ...generated.error, groupId: group.id });
            return;
          }
        }
        if (matches.length !== 1) {
          errors.push({
            code: "duplicate-section-binding",
            stageId,
            groupId: group.id,
            sectionId: section.id,
            message: `multiple renderer sections: ${stageId}/${group.id}/${section.id}`
          });
          return;
        }
        const element = matches[0];
        errors.push(...validateRendererComponentBinding(stageId, section, element, { groupId: group.id }));
        element.dataset.flowSection = section.id;
        element.dataset.flowPresentation = section.presentation || "auto";
        ordered.push(element);
      });

      ordered.forEach((element) => shell.append(element));
    });

    return errors;
  }

  function applyModuleViewMarkers(plan, adapters) {
    plan.views.forEach((view) => {
      const matches = adapters.filter((adapter) => adapter.dataset.stageViewId === view.id);
      if (matches.length !== 1) return;
      const adapter = matches[0];
      adapter.dataset.sourceSection = view.sourceSectionId;
      adapter.dataset.viewRole = view.role;
      if (view.relation) {
        adapter.dataset.viewRelation = view.relation.kind;
        adapter.dataset.viewRelationOf = view.relation.of;
      } else {
        delete adapter.dataset.viewRelation;
        delete adapter.dataset.viewRelationOf;
      }
      if (view.projection) adapter.dataset.viewProjection = view.projection;
      else delete adapter.dataset.viewProjection;
    });
  }

  function rememberModuleViewScrollPositions(profile = document.documentElement.dataset.layoutProfile) {
    if (profile !== "stacked") return;
    const container = modulesPanel?.querySelector("[data-stage-view-layout='modules']");
    if (!container) return;
    container.querySelectorAll(":scope > [data-stage-view-id]").forEach((adapter) => {
      moduleViewScrollTopById.set(adapter.dataset.stageViewId, adapter.scrollTop);
    });
  }

  function restoreModuleViewScrollPositions(profile) {
    if (profile !== "stacked" || !moduleViewScrollTopById.size) return;
    requestAnimationFrame(() => {
      const container = modulesPanel?.querySelector("[data-stage-view-layout='modules']");
      if (!container || document.documentElement.dataset.layoutProfile !== "stacked") return;
      container.querySelectorAll(":scope > [data-stage-view-id]").forEach((adapter) => {
        const stored = moduleViewScrollTopById.get(adapter.dataset.stageViewId);
        if (stored != null) adapter.scrollTop = stored;
      });
    });
  }

  function syncModuleViewVisibility(plan, adapters) {
    if (!plan || !Array.isArray(plan.views)) return;
    const primaryView = plan.views.find((view) => view.role === "primary");
    const companionView = plan.views.find((view) => view.relation?.kind === "companion" || view.role === "companion");
    if (!primaryView || !companionView) return;
    const primary = adapters.find((adapter) => adapter.dataset.stageViewId === primaryView.id);
    const companion = adapters.find((adapter) => adapter.dataset.stageViewId === companionView.id);
    if (!primary || !companion) return;

    const replace = companionView.projection === "replace";
    const detailOpen = Boolean(state.selectedEntityId) && document.body.classList.contains("has-module-detail");
    const primaryWillHide = replace && detailOpen;
    const companionWillHide = replace && !detailOpen;
    const active = document.activeElement;
    const activeInPrimary = active instanceof Element && primary.contains(active);
    const activeInCompanion = active instanceof Element && companion.contains(active);

    primary.hidden = primaryWillHide;
    companion.hidden = companionWillHide;
    primary.dataset.viewVisible = String(!primaryWillHide);
    companion.dataset.viewVisible = String(!companionWillHide);

    if (primaryWillHide && activeInPrimary) focusDetailClose();
    else if (companionWillHide && activeInCompanion) restoreDetailOrigin(detailOrigin);
  }

  function mountModuleViewPanes(profile = currentLayoutProfile()) {
    const plan = flowLayout.moduleViewLayout(normalizedFlow, presentationPolicy, profile);
    const container = modulesPanel?.querySelector("[data-stage-view-layout='modules']");
    if (!plan || !container) return [{ code: "missing-module-view-layout", message: "modules view layout is missing" }];
    if (plan.error) return [{ code: plan.error, stageId: "modules", message: plan.error }];
    const adapters = [...container.querySelectorAll(":scope > [data-stage-view-id]")];
    const expectedIds = new Set(plan.views.map((view) => view.id));
    const errors = [];

    plan.views.forEach((view) => {
      const matches = adapters.filter((adapter) => adapter.dataset.stageViewId === view.id);
      if (matches.length !== 1) {
        errors.push({
          code: matches.length ? "duplicate-view-binding" : "missing-view-binding",
          stageId: "modules",
          viewId: view.id,
          message: matches.length
            ? `multiple Modules view adapters: ${view.id}`
            : `missing Modules view adapter: ${view.id}`
        });
        return;
      }
      const adapter = matches[0];
      const boundComponent = adapter.dataset.renderComponent || "";
      if (!boundComponent) {
        errors.push({ code: "missing-view-component-binding", stageId: "modules", viewId: view.id, component: view.component, message: `missing Modules view component: ${view.id}` });
      } else if (boundComponent !== view.component) {
        errors.push({
          code: "view-component-binding-mismatch",
          stageId: "modules",
          viewId: view.id,
          component: view.component,
          boundComponent,
          message: `Modules view component mismatch: ${view.id} expected ${view.component} but found ${boundComponent}`
        });
      } else {
        adapter.dataset.flowComponent = view.component;
      }
    });

    adapters.forEach((adapter) => {
      if (!expectedIds.has(adapter.dataset.stageViewId)) {
        errors.push({
          code: "unexpected-view-binding",
          stageId: "modules",
          viewId: adapter.dataset.stageViewId,
          message: `unexpected Modules view adapter: ${adapter.dataset.stageViewId}`
        });
      }
    });

    applyModuleViewMarkers(plan, adapters);
    syncModuleViewVisibility(plan, adapters);
    return errors;
  }

  function syncModuleViewProjection(profile = currentLayoutProfile()) {
    const plan = flowLayout.moduleViewLayout(normalizedFlow, presentationPolicy, profile);
    const container = modulesPanel?.querySelector("[data-stage-view-layout='modules']");
    if (!plan || plan.error || !container) return;
    const adapters = [...container.querySelectorAll(":scope > [data-stage-view-id]")];
    applyModuleViewMarkers(plan, adapters);
    syncModuleViewVisibility(plan, adapters);
  }

  function applyBuyerFlowLayout() {
    const errors = [];
    (normalizedFlow?.stages || []).forEach((stage) => {
      const kind = stageKind(stage);
      if (kind === "custom") return;
      if (kind === "modules") {
        errors.push(...mountModuleViewPanes());
        return;
      }
      if (!stagePanels.has(kind)) {
        errors.push({
          code: "missing-core-stage-renderer",
          stageId: stage.id,
          stageKind: kind,
          message: `missing core stage renderer: ${stage.id} (${kind})`
        });
        return;
      }
      errors.push(...mountStageGroups(stage.id, stagePanelFor(stage)));
    });
    errors.push(...validateCustomStageBindings());
    setFlowLayoutErrors(errors);
    return errors;
  }

  function stagePanelFor(stage) {
    const kind = stageKind(stage);
    if (stagePanels.has(kind)) return stagePanels.get(kind);
    let panel = customStagePanels.get(stage.id);
    if (!panel) {
      panel = document.createElement("section");
      panel.className = "panel custom-stage-panel";
      panel.id = `customStage-${stage.id}`;
      panel.setAttribute("aria-labelledby", `${panel.id}-heading`);
      document.querySelector(".controls").insertBefore(panel, document.querySelector(".flow-actions"));
      customStagePanels.set(stage.id, panel);
    }
    return panel;
  }

  function renderSceneFromData() {
    try { sceneComponent.renderLayers(scene, sceneBase, sceneLayers, inlineMasks, "", {
      prepareEntity: configuredEntity,
      setLayerZIndex: true
    }); } catch (error) { if (error?.name !== "SceneAssetUnavailableError") throw error; coverSceneForUnavailableImage(); }
  }

  function renderModuleControlsFromData() {
    moduleList.replaceChildren();

    scene.entities
      .filter((entity) => entity.controllable)
      .filter((entity) => entity.kind === "module" && configuredModuleIds().has(entity.id))
      .sort((left, right) => left.zIndex - right.zIndex || left.id.localeCompare(right.id))
      .forEach((entity) => {
        const product = catalogByEntityId.get(entity.id);
        if (!product) return;
        const card = document.createElement("article");
        card.className = "module-card";
        card.dataset.entityId = entity.id;

        const toggleLabel = document.createElement("label");
        toggleLabel.className = "module-card__toggle";
        toggleLabel.htmlFor = `toggle-${entity.id}`;

        const input = document.createElement("input");
        input.id = `toggle-${entity.id}`;
        input.type = "checkbox";
        input.dataset.moduleToggle = entity.id;
        input.setAttribute("aria-label", formatDetailCopy(uiCopy("configurator.controls.include", "Incluir {title}"), { title: product.title }));
        input.checked = eventAdjustedState().visibilityByEntity[entity.id];
        const override = eventOverrideForTarget(entity.id);
        input.disabled = Boolean(override);
        input.title = override ? uiCopy("configurator.selectionState.eventControlled", "Controlado por um evento da configuração.") : ""; describeDisabledControl(input);

        const number = document.createElement("span");
        number.className = "module-number";
        number.textContent = entity.alias;

        const copy = document.createElement("span");
        copy.className = "module-card__copy";
        const title = document.createElement("strong");
        title.textContent = product.title;
        const dimensions = document.createElement("small");
        dimensions.textContent = productForCurrentConfiguration(product).dimensions.display;
        copy.append(title, dimensions);

        const inspect = document.createElement("button");
        inspect.type = "button";
        inspect.className = "module-card__inspect";
        inspect.dataset.selectEntity = entity.id;
        inspect.setAttribute("aria-controls", "moduleDetail");
        inspect.setAttribute("aria-expanded", "false");
        inspect.setAttribute("aria-label", formatDetailCopy(uiCopy("configurator.controls.inspect", "Ver detalhes de {title}"), { title: product.title }));
        const inspectAffordance = document.createElement("span");
        inspectAffordance.className = "module-card__inspect-affordance";
        inspectAffordance.setAttribute("aria-hidden", "true");
        inspectAffordance.textContent = "›";

        toggleLabel.append(input);
        inspect.append(number, copy, inspectAffordance);
        card.append(toggleLabel, inspect);
        moduleList.append(card);
      });
  }

  function renderSceneHotspotsFromData() {
    sceneComponent.renderHotspots(scene, catalogByEntityId, sceneHotspots, "", {
      filterEntity: (entity) => configuredModuleIds().has(entity.id),
      getHotspotLabels: (product) => ({ reference: product.referenceLabel, title: product.title })
    });
  }

  function selectedModuleFinish(entityId = state.selectedEntityId) {
    return core.finishForEntity(state, entityId);
  }

  function materialBackground(material) {
    return material?.textureAsset ? `url("${material.textureAsset}")` : material?.textureCss || "none";
  }

  function renderFinishControlsFromData() {
    finishSwatches.replaceChildren();
    catalog.options.finishes.filter((finish) => finish.status === "published" && finishSettings.get(finish.id)?.enabled && finishSettings.get(finish.id)?.scope === "global").forEach((finish) => {
      const button = document.createElement("button");
      button.className = "swatch";
      button.type = "button";
      button.dataset.finishId = finish.id;
      button.dataset.color = finish.color;
      button.style.setProperty("--swatch", finish.color);
      button.style.setProperty("--swatch-texture", materialBackground(finish));
      button.style.setProperty("--swatch-size", finish.textureSize || "cover");
      button.title = finish.publicLabel;
      button.setAttribute("aria-label", finishCopy("globalAria", "Aplicar {finish} ao conjunto", { finish: finish.publicLabel }));
      const selected = core.globalFinishId(state) === finish.id;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
      finishSwatches.append(button);
    });
    if (selectedFinishDescription) {
      const finish = catalog.options.finishes.find((item) => item.id === core.globalFinishId(state));
      selectedFinishDescription.textContent = finish ? finishCopy("selected", "Selecionada: {finish}.", { finish: finish.publicLabel }) : "";
    }
  }

  function renderHandleControlsFromData() {
    if (!handleOptions) return;
    const help = document.getElementById("handleHelp");
    handleOptions.replaceChildren();
    if (help) help.textContent = handleFrontTotal() ? formatDetailCopy(uiCopy("configurator.controls.handleHelp", "Rateio global entre frentes elegíveis: {count}."), { count: handleFrontTotal() }) : "";
    const current = selectedHandle();
    catalog.options.handles.forEach((handle) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "handle-option";
      button.dataset.handleId = handle.id;
      const active = handle.id === current.id;
      button.classList.toggle("is-selected", active);
      button.setAttribute("aria-pressed", String(active));
      button.setAttribute("aria-label", formatDetailCopy(uiCopy("configurator.controls.selectHandle", "Selecionar puxador {label}"), { label: handle.label }));

      const orientation = document.createElement("span");
      orientation.className = "handle-option__orientation";
      orientation.setAttribute("aria-hidden", "true");
      orientation.style.setProperty("--handle-swatch", handle.color || "#817c73");
      const door = document.createElement("i");
      door.className = "handle-option__door";
      const drawer = document.createElement("i");
      drawer.className = "handle-option__drawer";
      orientation.append(door, drawer);

      const copy = document.createElement("span");
      copy.className = "handle-option__copy";
      const label = document.createElement("strong");
      label.textContent = handle.label;
      const description = document.createElement("small");
      const value = amountPricingCents("handleChoiceTotal", handle.id);
      const fronts = handleFrontTotal();
      const perFront = value && fronts ? [...new Set(pricing.distributeCents(value, fronts))].sort((a, b) => a - b).map(formatCurrency).join(" – ") : "";
      if (value === null) description.textContent = handle.description + " · " + uiCopy("configurator.moduleDetail.pending", "Em configuração"); else description.textContent = value
        ? formatDetailCopy(uiCopy("configurator.controls.handlePrice", "{description} · {perFront} por frente; {total} no conjunto completo."), { description: handle.description, perFront, total: formatCurrency(value) })
        : handle.description;
      copy.append(label, description);
      button.append(orientation, copy);
      handleOptions.append(button);
    });
  }

  function renderStonePackages() {
    if (!stonePackageOptions) return;
    stonePackageOptions.replaceChildren();
    const activeId = state.globalSelections?.stonePackageId || "stone-existing";
    catalog.options.stonePackages.forEach((stone) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "global-option";
      button.dataset.stonePackageId = stone.id;
      button.classList.toggle("is-selected", stone.id === activeId);
      button.setAttribute("aria-pressed", String(stone.id === activeId));
      button.setAttribute("aria-label", formatDetailCopy(uiCopy("configurator.controls.selectStone", "Selecionar pedra {label}"), { label: stone.label }));
      const swatch = document.createElement("span");
      swatch.className = "global-option__swatch";
      swatch.setAttribute("aria-hidden", "true");
      swatch.style.backgroundColor = stone.swatchColor || stone.color || "#938d84";
      swatch.style.backgroundImage = materialBackground(stone);
      swatch.style.backgroundSize = stone.textureAsset ? "cover" : "16px 16px";
      const title = document.createElement("strong");
      title.textContent = stone.label;
      const description = document.createElement("small");
      const value = amountPricingCents("globalAdjustment", stone.id);
      if (value === null) description.textContent = stone.description + " · " + uiCopy("configurator.moduleDetail.pending", "Em configuração"); else description.textContent = stone.description + (value ? " · +" + formatCurrency(value) : uiCopy("configurator.controls.stoneNoExtra", " · sem adicional."));
      button.append(swatch, title, description);
      stonePackageOptions.append(button);
    });
    if (stoneSkirtingToggle) {
      stoneSkirtingToggle.checked = Boolean(eventAdjustedState().globalSelections?.serviceIds?.includes("stone-skirting"));
      const override = eventOverrideForTarget("stone-skirting");
      stoneSkirtingToggle.disabled = Boolean(override);
      stoneSkirtingToggle.title = override ? uiCopy("configurator.selectionState.eventControlled", "Controlado por um evento da configuração.") : ""; describeDisabledControl(stoneSkirtingToggle);
    }
  }

  function renderServiceChecklist() {
    if (!servicesChecklist) return;
    servicesChecklist.replaceChildren();
    const section = boundFlowSectionFor(servicesChecklist);
    if (!section) return;
    const selected = new Set(eventAdjustedState().globalSelections?.serviceIds || []);
    section.itemIds.map((id) => serviceById.get(id)).filter(Boolean).forEach((service) => {
      const card = document.createElement("label");
      card.className = "service-check";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.dataset.globalServiceId = service.id;
      input.dataset.flowItemId = service.id;
      input.checked = selected.has(service.id);
      const override = eventOverrideForTarget(service.id);
      input.disabled = Boolean(override) || service.status === "included";
      input.title = override ? uiCopy("configurator.selectionState.eventControlled", "Controlado por um evento da configuração.") : ""; describeDisabledControl(input);
      input.setAttribute("aria-label", service.title);
      const copy = document.createElement("span");
      const title = document.createElement("strong");
      title.textContent = service.title;
      const description = document.createElement("small");
      const value = amountPricingCents("globalAdjustment", service.id);
      description.textContent = service.description + (value === null ? " · " + uiCopy("configurator.moduleDetail.pending", "Em configuração") : value ? " · +" + formatCurrency(value) : "");
      copy.append(title, description);
      card.append(input, copy);
      servicesChecklist.append(card);
    });
  }

  function selectedFrontFinishLabel(product) {
    const id = product ? selectedModuleFinish(product.entityId) : core.globalFinishId(state);
    return finishLabelById(id);
  }

  function selectedHandle() {
    const id = core.globalHandleId(state);
    return catalog.options.handles.find((handle) => handle.id === id) || catalog.options.handles[0];
  }

  function selectedStonePackage() {
    const id = state.globalSelections?.stonePackageId || "stone-existing";
    return catalog.options.stonePackages.find((stone) => stone.id === id) || catalog.options.stonePackages[0];
  }

  function formatDimension(value) {
    return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(value);
  }

  function productForCurrentConfiguration(product) {
    if (!product.dimensions?.nominalMm || !product.dimensions?.geometryMm) return product;
    const configuredNominal = configuratorSettings?.moduleDimensions?.[product.entityId];
    const nominalMm = { ...product.dimensions.nominalMm };
    if (configuredNominal) {
      ["width", "height", "depth"].forEach((axis) => {
        if (Number.isFinite(configuredNominal[axis]) && configuredNominal[axis] > 0) nominalMm[axis] = configuredNominal[axis];
      });
    }
    const displayOrder = product.dimensions.displayAxes === "A × P × E" ? ["height", "depth", "width"] : ["width", "height", "depth"];
    const display = `${displayOrder.map((dimension) => formatDimension(nominalMm[dimension])).join(" × ")} mm`;
    const hasNominalOverride = ["width", "height", "depth"].some((axis) => nominalMm[axis] !== product.dimensions.nominalMm[axis]);
    const nominalProduct = hasNominalOverride
      ? { ...product, dimensions: { ...product.dimensions, nominalMm, display } }
      : product;
    const {
      nominalMm: effectiveNominal,
      geometryMm,
      applied
    } = configurationCore.resolveDimensionEvents(
      product.entityId,
      nominalMm,
      product.dimensions.geometryMm,
      dynamicEvents,
      state
    );

    if (!applied.length) return nominalProduct;

    const changes = dimensionConfigurationChanges(applied);

    return {
      ...product,
      dimensions: {
        ...product.dimensions,
        display: `${displayOrder.map((axis) => formatDimension(effectiveNominal[axis])).join(" × ")} mm`,
        nominalMm: effectiveNominal,
        geometryMm
      },
      configurationNote: formatDimensionRule(changes)
    };
  }
  function createDetailList(items, className) {
    const list = document.createElement("ul");
    list.className = className;
    items.forEach((item) => {
      const listItem = document.createElement("li");
      listItem.textContent = item;
      list.append(listItem);
    });
    return list;
  }

  function createMaterialFact(label, value) {
    const fact = document.createElement("span");
    const heading = document.createElement("strong");
    heading.textContent = label;
    fact.append(heading, document.createTextNode(value));
    return fact;
  }

  function appendPriceBreakdownRow(list, label, value, detail) {
    const row = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = label;
    const definition = document.createElement("dd");
    const amount = document.createElement("strong");
    amount.textContent = value;
    definition.append(amount);
    if (detail) {
      const note = document.createElement("small");
      note.textContent = detail;
      definition.append(note);
    }
    row.append(term, definition);
    list.append(row);
  }

  function createCommercialItemPriceBreakdown(product, itemPricing) {
    const breakdown = document.createElement("dl");
    breakdown.className = "module-detail__price-breakdown";

    appendPriceBreakdownRow(breakdown, uiCopy("configurator.moduleDetail.priceModule", "Módulo"), formatCurrency(itemPricing.baseCents), uiCopy("configurator.moduleDetail.priceBase", "Valor-base do módulo."));

    if (itemPricing.finishCents) {
      appendPriceBreakdownRow(breakdown, uiCopy("configurator.moduleDetail.priceFinish", "Acabamento"), "+" + formatCurrency(itemPricing.finishCents),
        formatDetailCopy(uiCopy("configurator.moduleDetail.priceFinishDetail", "{label} · adicional percentual do módulo."), { label: selectedFrontFinishLabel(product) }));
    }

    if (itemPricing.handleCents) {
      const handle = selectedHandle();
      const allocations = pricing.distributeCents(itemPricing.handleCents, itemPricing.handleFrontCount);
      const allocationNote = allocations.length
        ? formatDetailCopy(uiCopy("configurator.moduleDetail.priceAllocation", "Frentes no rateio: {count}. Cotas: {amounts}."), { count: allocations.length, amounts: allocations.map(formatCurrency).join(" · ") })
        : uiCopy("configurator.moduleDetail.priceNoFronts", "Sem frentes aplicáveis.");
      appendPriceBreakdownRow(breakdown, uiCopy("configurator.moduleDetail.priceHandle", "Puxador"), "+" + formatCurrency(itemPricing.handleCents), handle.label + " · " + allocationNote);
    }

    if (itemPricing.localCents) {
      appendPriceBreakdownRow(breakdown, uiCopy("configurator.moduleDetail.priceStone", "Pedra cooktop"), "+" + formatCurrency(itemPricing.localCents), uiCopy("configurator.moduleDetail.priceStoneDetail", "Obrigatória neste módulo."));
    }
    return breakdown;
  }

  function createOrientativeInternalFront(dimensions, layout) {
    const card = document.createElement("figure");
    card.className = "module-detail__view";
    const caption = document.createElement("figcaption");
    caption.textContent = uiCopy("configurator.moduleViews.internal", "Vista interna");

    const svg = CasaTechnicalDrawings.internalFront({ widthMm: dimensions.width, segments: layout.segments });
    card.append(caption, svg);
    return card;
  }

  function createCarouselPage(label, content, note) {
    const page = document.createElement("section");
    page.className = "module-detail__carousel-page";
    const heading = document.createElement("h4");
    heading.textContent = label;
    const contentArea = document.createElement("div");
    contentArea.className = "module-detail__carousel-content";
    contentArea.append(content);
    page.append(heading, contentArea);
    if (note) {
      const description = document.createElement("p");
      description.className = "module-detail__carousel-note";
      description.textContent = note;
      page.append(description);
    }
    return page;
  }

  function createModuleFocus(entity, product) {
    entity = configuredEntity(entity);
    const bounds = entity.alphaBounds;
    const focus = document.createElement("div");
    focus.className = "module-detail__focus";
    focus.style.setProperty("--focus-ratio", `${bounds.width} / ${bounds.height}`);
    const image = document.createElement("img");
    image.className = "module-detail__focus-image";
    image.src = configuredObjectAssets[entity.id]?.detailImageAsset || entity.asset;
    image.alt = formatDetailCopy(uiCopy("configurator.moduleDetail.focusAria", "Recorte isolado de {title}"), { title: product.title });
    image.draggable = false;
    image.style.width = `${(scene.canvas.width / bounds.width) * 100}%`;
    image.style.left = `${-(bounds.x / bounds.width) * 100}%`;
    image.style.top = `${-(bounds.y / bounds.height) * 100}%`;
    const maskAsset = finishes.resolveMaskAsset(entity, lastResolved);
    const maskSource = inlineMasks[maskAsset];
    let finishLayer = null;
    if (maskSource) {
      const finish = catalog.options.finishes.find((item) => item.id === selectedModuleFinish(entity.id)) || catalog.options.finishes[0];
      finishLayer = document.createElement("span");
      finishLayer.className = "module-detail__focus-finish";
      finishLayer.setAttribute("aria-hidden", "true");
      finishLayer.style.width = image.style.width;
      finishLayer.style.left = image.style.left;
      finishLayer.style.top = image.style.top;
      finishLayer.style.backgroundImage = materialBackground(finish);
      finishLayer.style.backgroundColor = finish.color;
      finishLayer.style.backgroundSize = finish.textureSize || "160px 160px";
      finishLayer.style.setProperty("--focus-mask-image", `url("${maskSource}")`);
      finishLayer.style.setProperty("--focus-finish-opacity", String(finishes.resolveOverlayOpacity(finish, finish.color)));
    }
    focus.append(image);
    if (finishLayer) focus.append(finishLayer);
    return focus;
  }

  function drawingSpecFor(product) {
    const nominal = product.dimensions.nominalMm;
    if (product.drawingSpec?.kind === "panel") {
      return {
        kind: "panel",
        faceWidthMm: product.drawingSpec.faceWidthMm,
        faceHeightMm: product.drawingSpec.faceHeightMm,
        extrusionMm: product.drawingSpec.thicknessMm,
        faceHorizontalLabel: product.drawingSpec.faceHorizontalLabel,
        extrusionLabel: product.drawingSpec.extrusionLabel
      };
    }
    return {
      kind: "cabinet",
      faceWidthMm: nominal.width,
      faceHeightMm: nominal.height,
      extrusionMm: nominal.depth,
      faceHorizontalLabel: "L",
      extrusionLabel: "P"
    };
  }

  function detailDimensionFacts(product) {
    const dimensions = product.dimensions.nominalMm;
    if (product.drawingSpec?.kind === "panel") {
      return [
        [uiCopy("configurator.moduleDetail.axisHeight", "Altura"), product.drawingSpec.faceHeightMm],
        [uiCopy("configurator.moduleDetail.axisDepth", "Profundidade"), product.drawingSpec.faceWidthMm],
        [uiCopy("configurator.moduleDetail.axisThickness", "Espessura"), product.drawingSpec.thicknessMm]
      ];
    }
    return [
      [uiCopy("configurator.moduleDetail.axisWidth", "Largura"), dimensions.width],
      [uiCopy("configurator.moduleDetail.axisHeight", "Altura"), dimensions.height],
      [uiCopy("configurator.moduleDetail.axisDepth", "Profundidade"), dimensions.depth]
    ];
  }

  function dimensionSummary(product) {
    const axes = product.dimensions.displayAxes ? ` (${product.dimensions.displayAxes})` : "";
    return formatDetailCopy(uiCopy("configurator.moduleDetail.dimensionSummary", "Medidas nominais: {measures}{axes}"), { measures: product.dimensions.display, axes });
  }

  function createProportionalView(product, type) {
    const spec = drawingSpecFor(product);
    const isSide = type === "side";
    const figure = document.createElement("figure");
    figure.className = "module-detail__view module-detail__view--technical";
    const caption = document.createElement("figcaption");
    caption.textContent = isSide ? uiCopy("configurator.moduleViews.side", "Vista lateral") : uiCopy("configurator.moduleViews.front", "Vista frontal");
    const svg = CasaTechnicalDrawings.elevation(spec, product.frontLayout, type);
    figure.append(caption, svg);
    return figure;
  }

  function createTechnicalIsometricView(product) {
    const spec = drawingSpecFor(product);
    const figure = document.createElement("figure");
    figure.className = "module-detail__view module-detail__view--isometric module-detail__view--technical";
    const caption = document.createElement("figcaption");
    caption.textContent = uiCopy("configurator.moduleViews.isometric", "Projeção isométrica");
    const svg = CasaTechnicalDrawings.isometric(spec, product.frontLayout);
    figure.append(caption, svg);
    return figure;
  }

  function frontViewNote(product) {
    if (product.frontLayout?.status === "confirmed") {
      const spans = product.frontLayout.segments.map((segment) => formatDimension(segment.spanMm)).join(" · ");
      return formatDetailCopy(uiCopy("configurator.moduleViews.frontConfirmed", "Vãos internos confirmados: {spans} mm; envelope externo: {width} mm."), { spans, width: formatDimension(product.dimensions.nominalMm.width) });
    }
    if (product.drawingSpec?.kind === "panel") {
      return uiCopy("configurator.moduleViews.panelFront", "Elevação proporcional do painel estrutural; a espessura aparece como chamada separada.");
    }
    if (product.frontLayout?.status === "count-confirmed") {
      return uiCopy("configurator.moduleViews.countFront", "Número de frentes confirmado; as proporções internas são orientativas até a ficha técnica detalhada.");
    }
    return uiCopy("configurator.moduleViews.unconfirmedFront", "Envelope frontal proporcional; detalhamento interno ainda não está confirmado nesta base.");
  }

  function sideViewNote(product) {
    return product.drawingSpec?.kind === "panel"
      ? uiCopy("configurator.moduleViews.panelSide", "Perfil A × E; a espessura é ampliada somente quando necessário para leitura.")
      : uiCopy("configurator.moduleViews.sideNote", "Leitura proporcional de profundidade e altura nominais.");
  }

  function clearDetailCarouselTimer() {
    if (detailCarouselTimer !== null) {
      global.clearInterval(detailCarouselTimer);
      detailCarouselTimer = null;
    }
  }

  function disposeDetailCarousel() {
    clearDetailCarouselTimer();
    if (detailCarouselTransitionTimer !== null) {
      global.clearTimeout(detailCarouselTransitionTimer);
      detailCarouselTransitionTimer = null;
    }
  }

  function createDetailCarousel(entity, product) {
    disposeDetailCarousel();
    const section = document.createElement("section");
    section.className = "module-detail__views module-detail__carousel";
    section.setAttribute("aria-label", uiCopy("configurator.moduleViews.region", "Visualizações do módulo"));
    const header = document.createElement("div");
    header.className = "module-detail__carousel-header";
    const heading = document.createElement("h4");
    heading.textContent = uiCopy("configurator.moduleViews.heading", "Visualizações");
    const collapse = document.createElement("button");
    collapse.type = "button";
    collapse.className = "module-detail__collapse";
    collapse.dataset.toggleDetailViews = "true";
    collapse.setAttribute("aria-controls", `detailViews-${entity.id}`);
    const note = document.createElement("p");
    note.className = "module-detail__carousel-intro";
    note.textContent = uiCopy("configurator.moduleViews.intro", "Navegue pelo foco do módulo e pelas vistas orientativas.");
    const stage = document.createElement("div");
    stage.className = "module-detail__carousel-stage";
    stage.id = `detailViews-${entity.id}`;
    const dots = document.createElement("div");
    dots.className = "module-detail__carousel-dots";
    dots.setAttribute("aria-label", uiCopy("configurator.moduleViews.pages", "Páginas de visualização"));

    const pages = [
      { label: uiCopy("configurator.moduleViews.focus", "Foco no módulo"), node: createCarouselPage(uiCopy("configurator.moduleViews.focus", "Foco no módulo"), createModuleFocus(entity, product), uiCopy("configurator.moduleViews.focusNote", "Visual isolado da peça selecionada na cena.")), shortLabel: uiCopy("configurator.moduleViews.focusShort", "Foco") },
      { label: uiCopy("configurator.moduleViews.front", "Vista frontal"), node: createCarouselPage(uiCopy("configurator.moduleViews.front", "Vista frontal"), createProportionalView(product, "front"), frontViewNote(product)), shortLabel: uiCopy("configurator.moduleViews.frontShort", "Frontal") },
      { label: uiCopy("configurator.moduleViews.side", "Vista lateral"), node: createCarouselPage(uiCopy("configurator.moduleViews.side", "Vista lateral"), createProportionalView(product, "side"), sideViewNote(product)), shortLabel: uiCopy("configurator.moduleViews.sideShort", "Lateral") },
      ...(product.technicalLayout?.internalFront
        ? [{ label: uiCopy("configurator.moduleViews.internal", "Vista interna"), node: createCarouselPage(uiCopy("configurator.moduleViews.internal", "Vista interna"), createOrientativeInternalFront(product.dimensions.nominalMm, product.technicalLayout.internalFront), uiCopy("configurator.moduleViews.internalNote", "Vãos internos confirmados; não equivalem ao envelope externo do módulo.")), shortLabel: uiCopy("configurator.moduleViews.internalShort", "Interna") }]
        : []),
      { label: uiCopy("configurator.moduleViews.isometric", "Projeção isométrica"), node: createCarouselPage(uiCopy("configurator.moduleViews.isometric", "Projeção isométrica"), createTechnicalIsometricView(product), product.drawingSpec?.kind === "panel" ? uiCopy("configurator.moduleViews.panelIso", "Painel estrutural em proporção; espessura ampliada somente para leitura.") : uiCopy("configurator.moduleViews.isoNote", "Projeção isométrica orientativa das cotas nominais.")), shortLabel: uiCopy("configurator.moduleViews.isoShort", "Isométrica") }
    ];
    let currentPage = Math.min(detailPageByEntity.get(entity.id) || 0, pages.length - 1);
    let isTransitioning = false;
    const motionPreference = shouldReduceMotion;
    const isCollapsed = detailViewsCollapsedByEntity.has(entity.id);
    const navigation = document.createElement("div");
    navigation.className = "module-detail__carousel-navigation";
    const controls = document.createElement("div");
    controls.className = "module-detail__carousel-controls";
    const previous = document.createElement("button");
    previous.type = "button";
    previous.className = "module-detail__carousel-arrow";
    previous.textContent = "←";
    const next = document.createElement("button");
    next.type = "button";
    next.className = "module-detail__carousel-arrow";
    next.textContent = "→";

    const updateNavigationLabels = () => {
      const previousPage = pages[(currentPage - 1 + pages.length) % pages.length];
      const nextPage = pages[(currentPage + 1) % pages.length];
      previous.setAttribute("aria-label", formatDetailCopy(uiCopy("configurator.moduleViews.showLabel", "Mostrar {label}"), { label: previousPage.label }));
      previous.title = formatDetailCopy(uiCopy("configurator.moduleViews.previous", "Anterior: {label}"), { label: previousPage.shortLabel });
      next.setAttribute("aria-label", formatDetailCopy(uiCopy("configurator.moduleViews.showLabel", "Mostrar {label}"), { label: nextPage.label }));
      next.title = formatDetailCopy(uiCopy("configurator.moduleViews.next", "Próxima: {label}"), { label: nextPage.shortLabel });
    };

    const stopAutoCycle = () => {
      detailInteractionByEntity.add(entity.id);
      clearDetailCarouselTimer();
    };
    const startAutoCycle = () => {
      if (motionPreference() || detailInteractionByEntity.has(entity.id) || pages.length < 2 || detailViewsCollapsedByEntity.has(entity.id)) return;
      detailCarouselTimer = global.setInterval(() => motionPreference() ? clearDetailCarouselTimer() : renderPage((currentPage + 1) % pages.length, false), 7000);
    };

    const renderPage = (nextPage, interacted) => {
      if (interacted) stopAutoCycle();
      if (isTransitioning || nextPage === currentPage) return;
      isTransitioning = true;
      stage.classList.toggle("is-fading", !motionPreference());
      detailCarouselTransitionTimer = scheduleDetailPage(() => {
        detailCarouselTransitionTimer = null;
        currentPage = nextPage;
        detailPageByEntity.set(entity.id, currentPage);
        stage.replaceChildren(pages[currentPage].node);
        dots.querySelectorAll("button").forEach((dot, index) => {
          const active = index === currentPage;
          dot.classList.toggle("is-active", active);
          dot.setAttribute("aria-current", active ? "true" : "false");
        });
        updateNavigationLabels();
        stage.classList.remove("is-fading");
        isTransitioning = false;
      });
    };

    pages.forEach((page, index) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "module-detail__carousel-dot";
      dot.setAttribute("aria-label", formatDetailCopy(uiCopy("configurator.moduleViews.showPage", "Mostrar {label}, página {index} de {count}"), { label: page.label, index: index + 1, count: pages.length }));
      dot.title = page.shortLabel;
      dot.addEventListener("click", () => renderPage(index, true));
      dots.append(dot);
    });
    previous.addEventListener("click", () => renderPage((currentPage - 1 + pages.length) % pages.length, true));
    next.addEventListener("click", () => renderPage((currentPage + 1) % pages.length, true));
    stage.replaceChildren(pages[currentPage].node);
    dots.children[currentPage]?.classList.add("is-active");
    dots.children[currentPage]?.setAttribute("aria-current", "true");
    updateNavigationLabels();

    let swipeStartX = null;
    let swipeStartY = null;
    let swipePointerId = null;
    const clearSwipe = () => {
      swipeStartX = null;
      swipeStartY = null;
      swipePointerId = null;
      stage.classList.remove("is-swiping", "is-dragging");
    };
    const finishSwipe = (event) => {
      if (swipeStartX === null || swipeStartY === null) return;
      const deltaX = event.clientX - swipeStartX;
      const deltaY = event.clientY - swipeStartY;
      const pointerId = swipePointerId;
      clearSwipe();
      try {
        if (pointerId !== null && stage.hasPointerCapture?.(pointerId)) stage.releasePointerCapture(pointerId);
      } catch (_) {}
      const horizontal = Math.abs(deltaX) >= 32 && Math.abs(deltaX) > Math.abs(deltaY) * 1.15;
      if (!horizontal) return;
      if (deltaX < 0 && currentPage < pages.length - 1) renderPage(currentPage + 1, true);
      if (deltaX > 0 && currentPage > 0) renderPage(currentPage - 1, true);
    };
    stage.addEventListener("pointerdown", (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      swipeStartX = event.clientX;
      swipeStartY = event.clientY;
      swipePointerId = event.pointerId;
      stage.classList.add("is-swiping");
      try { stage.setPointerCapture?.(event.pointerId); } catch (_) {}
      stopAutoCycle();
    });
    stage.addEventListener("pointermove", (event) => {
      if (swipePointerId === null || event.pointerId !== swipePointerId || swipeStartX === null) return;
      const deltaX = event.clientX - swipeStartX;
      const deltaY = event.clientY - swipeStartY;
      if (Math.abs(deltaX) > 8 && Math.abs(deltaX) > Math.abs(deltaY)) {
        stage.classList.add("is-dragging");
        if (event.cancelable) event.preventDefault();
      }
    });
    stage.addEventListener("pointerup", finishSwipe);
    stage.addEventListener("pointercancel", clearSwipe);
    stage.addEventListener("lostpointercapture", () => {
      if (swipeStartX !== null) clearSwipe();
    });

    collapse.setAttribute("aria-expanded", String(!isCollapsed));
    collapse.setAttribute("aria-label", isCollapsed ? uiCopy("configurator.moduleViews.expand", "Expandir visualizações") : uiCopy("configurator.moduleViews.collapse", "Recolher visualizações"));
    collapse.textContent = isCollapsed ? uiCopy("configurator.moduleViews.show", "Mostrar") : uiCopy("configurator.moduleViews.hide", "Recolher");
    header.append(heading, collapse);
    section.classList.toggle("is-collapsed", isCollapsed);
    controls.append(previous, next);
    navigation.append(dots, controls);
    section.append(header, note, stage, navigation);

    collapse.addEventListener("click", () => {
      const nextCollapsed = !detailViewsCollapsedByEntity.has(entity.id);
      if (nextCollapsed) detailViewsCollapsedByEntity.add(entity.id);
      else detailViewsCollapsedByEntity.delete(entity.id);
      stopAutoCycle();
      section.classList.toggle("is-collapsed", nextCollapsed);
      collapse.setAttribute("aria-expanded", String(!nextCollapsed));
      collapse.setAttribute("aria-label", nextCollapsed ? uiCopy("configurator.moduleViews.expand", "Expandir visualizações") : uiCopy("configurator.moduleViews.collapse", "Recolher visualizações"));
      collapse.textContent = nextCollapsed ? uiCopy("configurator.moduleViews.show", "Mostrar") : uiCopy("configurator.moduleViews.hide", "Recolher");
    });
    section.addEventListener("pointerdown", stopAutoCycle, { once: true });
    section.addEventListener("wheel", stopAutoCycle, { once: true, passive: true });
    section.addEventListener("focusin", stopAutoCycle, { once: true });
    startAutoCycle();
    return section;
  }

  function moduleEntityIds() {
    return catalog.modules.map((product) => product.entityId).filter((id) => configuredModuleIds().has(id));
  }

  function adjacentModuleId(direction) {
    const ids = moduleEntityIds();
    if (ids.length < 2) return null;
    const selectedIndex = ids.indexOf(state.selectedEntityId);
    const currentIndex = selectedIndex >= 0 ? selectedIndex : direction > 0 ? -1 : 0;
    return ids[(currentIndex + direction + ids.length) % ids.length];
  }

  function createModuleNavigationButton(direction, targetProduct) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "module-detail__navigation";
    button.dataset.navigateModule = String(direction);
    const label = direction < 0
      ? uiCopy("configurator.moduleDetail.openPrevious", "Abrir módulo anterior: {title}")
      : uiCopy("configurator.moduleDetail.openNext", "Abrir módulo próximo: {title}");
    const title = direction < 0
      ? uiCopy("configurator.moduleDetail.previousTitle", "Módulo anterior: {reference}")
      : uiCopy("configurator.moduleDetail.nextTitle", "Módulo próximo: {reference}");
    button.setAttribute("aria-label", formatDetailCopy(label, { title: targetProduct.title }));
    button.title = formatDetailCopy(title, { reference: targetProduct.referenceLabel });
    button.textContent = direction < 0 ? "‹" : "›";
    return button;
  }

  function createModuleSelectionControl(entity, isVisible) {
    const control = document.createElement("label");
    control.className = "module-detail__selection-toggle";
    control.classList.toggle("is-selected", isVisible);
    if (!isVisible && detailNavigationAttentionByEntity.has(entity.id)) {
      control.classList.add("is-navigation-attention");
      global.setTimeout(() => detailNavigationAttentionByEntity.delete(entity.id), 1000);
    }
    if (isVisible && detailSelectionPulseByEntity.has(entity.id)) {
      control.classList.add("is-just-selected");
      global.setTimeout(() => detailSelectionPulseByEntity.delete(entity.id), 460);
    }
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = isVisible;
    input.dataset.detailVisibility = entity.id;
    input.setAttribute("aria-label", formatDetailCopy(isVisible
      ? uiCopy("configurator.moduleDetail.deselectAria", "Desselecionar {label}")
      : uiCopy("configurator.moduleDetail.selectAria", "Selecionar {label}"), { label: entity.label }));
    const copy = document.createElement("span");
    copy.textContent = isVisible ? uiCopy("configurator.moduleDetail.selectedLabel", "Selecionado") : uiCopy("configurator.moduleDetail.select", "Selecionar");
    control.append(input, copy);
    return control;
  }

  function createLocalFinishControl(product) {
    const options = catalog.options.finishes.filter((finish) => {
      const settings = finishSettings.get(finish.id);
      return finish.status === "published" && settings?.enabled && settings.scope === "local" && settings.moduleIds.includes(product.entityId);
    });
    if (!options.length) return null;
    const fieldset = document.createElement("fieldset");
    fieldset.className = "module-detail__local-finish";
    const legend = document.createElement("legend");
    legend.textContent = finishCopy("localLegend", "Acabamento deste módulo");
    const choices = document.createElement("div");
    choices.className = "module-detail__local-finish-options";
    options.forEach((finish) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "swatch";
      button.dataset.localFinishId = finish.id;
      button.dataset.localFinishModule = product.entityId;
      button.style.setProperty("--swatch", finish.color);
      button.style.setProperty("--swatch-texture", materialBackground(finish));
      button.style.setProperty("--swatch-size", finish.textureSize || "cover");
      button.title = finish.publicLabel;
      button.setAttribute("aria-label", finishCopy("localAria", "Aplicar {finish} somente em {module}", {
        finish: finish.publicLabel, module: product.title
      }));
      const selected = selectedModuleFinish(product.entityId) === finish.id;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
      choices.append(button);
    });
    fieldset.append(legend, choices);
    return fieldset;
  }

  function updateSelection(resolved) {
    const entity = entitiesById.get(state.selectedEntityId);
    const catalogProduct = catalogByEntityId.get(state.selectedEntityId);
    const product = catalogProduct ? productForCurrentConfiguration(catalogProduct) : null;
    const isVisible = Boolean(entity && resolved?.[entity.id]?.visible);
    sceneComponent.renderSelectionFrame(selectionFrame, isVisible ? entity : null, scene);
    if (!product) {
      disposeDetailCarousel();
      document.body.classList.remove("has-module-detail");
      moduleDetail.replaceChildren();
      if (moduleDetailPlaceholder) moduleDetailPlaceholder.hidden = false;
      viewerHint.textContent = uiCopy("configurator.moduleDetail.emptyScene", "Selecione um módulo na cena para abrir sua ficha.");
      syncModuleViewProjection();
      return;
    }

    document.body.classList.add("has-module-detail");
    if (moduleDetailPlaceholder) moduleDetailPlaceholder.hidden = true;
    viewerHint.textContent = formatDetailCopy(uiCopy("configurator.moduleDetail.selected", "Ficha selecionada: {title}"), { title: product.title });
    moduleDetail.classList.toggle("is-unavailable", !isVisible);
    const detailHeader = document.createElement("header");
    detailHeader.className = "module-detail__header";
    const moduleNumber = document.createElement("span");
    moduleNumber.className = "module-detail__number";
    moduleNumber.textContent = entity.alias;
    const headerCopy = document.createElement("div");
    headerCopy.className = "module-detail__header-copy";
    const eyebrow = document.createElement("p");
    eyebrow.className = "module-detail__eyebrow";
    eyebrow.textContent = `${product.referenceLabel.toUpperCase()} · ${product.category.toUpperCase()}`;
    const title = document.createElement("h3");
    title.textContent = product.title;
    headerCopy.append(eyebrow, title);
    const headerActions = document.createElement("div");
    headerActions.className = "module-detail__actions";
    const previousId = adjacentModuleId(-1);
    const nextId = adjacentModuleId(1);
    const previousProduct = catalogByEntityId.get(previousId);
    const nextProduct = catalogByEntityId.get(nextId);
    if (previousProduct) headerActions.append(createModuleNavigationButton(-1, previousProduct));
    if (nextProduct) headerActions.append(createModuleNavigationButton(1, nextProduct));
    const close = document.createElement("button");
    close.type = "button";
    close.className = "module-detail__close";
    close.dataset.closeModuleDetail = "true";
    close.setAttribute("aria-label", uiCopy("configurator.moduleDetail.close", "Fechar detalhes do módulo"));
    close.textContent = "×";
    headerActions.append(close);
    detailHeader.append(moduleNumber, headerCopy, headerActions, createModuleSelectionControl(entity, isVisible));

    const compositionEstimate = getEstimate(resolved);
    const itemPricing = compositionEstimate.moduleEstimates?.find((entry) => entry.item.entityId === product.entityId)?.estimate
      || pricing.itemEstimate(product, catalog, state, pricingRules);
    const price = document.createElement("section");
    price.className = "module-detail__price";
    const priceLabel = document.createElement("span");
    priceLabel.textContent = uiCopy("configurator.moduleDetail.priceLabel", "Valor atual na simulação");
    const priceValue = document.createElement("strong");
    const priceDescription = document.createElement("p");
    if (itemPricing.status === "ready") {
      priceValue.textContent = formatCurrency(itemPricing.totalCents);
      priceDescription.textContent = product.category === "Estrutural"
        ? uiCopy("configurator.moduleDetail.panelPrice", "Valor local do painel. Pedra e serviços aparecem uma única vez no resumo.")
        : uiCopy("configurator.moduleDetail.modulePrice", "Valor local do módulo. Pedra e serviços aparecem uma única vez no resumo.");
      price.append(priceLabel, priceValue, priceDescription, createCommercialItemPriceBreakdown(product, itemPricing));
    } else {
      priceValue.textContent = uiCopy("configurator.moduleDetail.pending", "Em configuração");
      priceDescription.textContent = uiCopy("configurator.moduleDetail.pendingDescription", "O valor aparece quando a tabela de trabalho estiver completa.");
      price.append(priceLabel, priceValue, priceDescription);
    }

    const material = document.createElement("div");
    material.className = "module-detail__material";
    material.append(
      createMaterialFact(uiCopy("configurator.moduleDetail.fronts", "Frentes"), selectedFrontFinishLabel(product)),
      createMaterialFact(uiCopy("configurator.moduleDetail.cabinetry", "Caixaria"), finishLabelById(core.BASE_FINISH_ID))
    );
    const localFinishControl = createLocalFinishControl(product);

    const dimensions = document.createElement("p");
    dimensions.className = "module-detail__dimensions";
    dimensions.textContent = dimensionSummary(product);
    if (product.configurationNote) dimensions.textContent += ` · ${product.configurationNote}`;

    const technical = document.createElement("section");
    technical.className = "module-detail__technical";
    const technicalHeading = document.createElement("h4");
    technicalHeading.textContent = uiCopy("configurator.moduleDetail.nominalDimensions", "Medidas nominais");
    const technicalGrid = document.createElement("dl");
    const dimensionsByName = detailDimensionFacts(product);
    dimensionsByName.forEach(([label, value]) => {
      const group = document.createElement("div");
      const term = document.createElement("dt");
      term.textContent = label;
      const definition = document.createElement("dd");
      definition.textContent = `${formatDimension(value)} mm`;
      group.append(term, definition);
      technicalGrid.append(group);
    });
    technical.append(technicalHeading, technicalGrid);

    const orientativeViews = createDetailCarousel(entity, product);

    const benefitsSection = document.createElement("section");
    benefitsSection.className = "module-detail__section";
    const benefitsHeading = document.createElement("h4");
    benefitsHeading.textContent = uiCopy("configurator.moduleDetail.highlights", "Destaques");
    benefitsSection.append(benefitsHeading, createDetailList(product.benefits, "module-detail__benefits"));

    const componentsSection = document.createElement("section");
    componentsSection.className = "module-detail__section";
    const componentsHeading = document.createElement("h4");
    componentsHeading.textContent = uiCopy("configurator.moduleDetail.includedComponents", "Componentes inclusos");
    componentsSection.append(componentsHeading, createDetailList(product.components, "module-detail__components"));

    const requirements = document.createElement("p");
    requirements.className = "module-detail__requirements";
    const reason = resolved?.[entity.id]?.reason;
    if (reason === "requirement-hidden") {
      requirements.textContent = uiCopy("configurator.moduleDetail.requirementUnavailable", "Indisponível enquanto o módulo estrutural necessário estiver fora da composição.");
    } else if (product.requirements.length) {
      requirements.textContent = product.requirements.join("\n");
    }
    title.id = "moduleDetailTitle";
    moduleDetail.setAttribute("aria-labelledby", title.id);
    const detailContent = [detailHeader, price, material];
    if (product.description) {
      const description = document.createElement("p");
      description.className = "module-detail__dimensions";
      description.textContent = product.description;
      detailContent.push(description);
    }
    if (localFinishControl) detailContent.push(localFinishControl);
    detailContent.push(dimensions, technical, orientativeViews, benefitsSection, componentsSection);
    if (requirements.textContent) detailContent.push(requirements);
    moduleDetail.replaceChildren(...detailContent);
    syncModuleViewProjection();
  }

  function updateModuleCards(resolved) {
    document.querySelectorAll(".module-card").forEach((card) => {
      const entityId = card.dataset.entityId;
      const entity = entitiesById.get(entityId);
      const result = resolved?.[entityId];
      const input = card.querySelector("input");
      const isVisible = Boolean(result?.visible);
      const blocked = result?.reason === "requirement-hidden" || result?.reason === "requirement-missing";
      card.classList.toggle("is-selected", state.selectedEntityId === entityId);
      card.classList.toggle("is-blocked", blocked);
      card.classList.toggle("is-included", isVisible);
      card.querySelector("[data-select-entity]")?.setAttribute("aria-expanded", String(state.selectedEntityId === entityId));
      if (input && entity) {
        input.checked = Boolean(eventAdjustedState().visibilityByEntity[entity.id]);
        const override = eventOverrideForTarget(entity.id);
        input.disabled = Boolean(override);
        input.title = override ? uiCopy("configurator.selectionState.eventControlled", "Controlado por um evento da configuração.") : ""; describeDisabledControl(input);
        input.setAttribute("aria-describedby", blocked ? `blocked-${entity.id}` : ""); if (override) input.removeAttribute("aria-describedby");
      }
      const product = catalogByEntityId.get(entityId);
      const dimensionLabel = card.querySelector(".module-card__copy > small");
      if (product && dimensionLabel) dimensionLabel.textContent = productForCurrentConfiguration(product).dimensions.display;
      let status = card.querySelector(".module-card__status");
      if (!status) {
        status = document.createElement("small");
        status.className = "module-card__status";
        status.id = `blocked-${entityId}`;
        card.querySelector(".module-card__copy")?.append(status);
      }
      status.textContent = blocked ? uiCopy("configurator.selectionState.blocked", "Requer suporte incluído") : isVisible ? uiCopy("configurator.selectionState.included", "Incluído") : uiCopy("configurator.selectionState.excluded", "Não incluído");
    });
  }

  function updateSceneHotspots(resolved) {
    sceneComponent.updateHotspots(sceneHotspots, resolved, state.selectedEntityId);
  }

  function updateAccessoryControls(resolved) {
    const result = resolved?.["lighting-08"];
    if (!lightingToggle || !result) return;
    const requirementHidden = requirementsForEntity("lighting-08").some((entityId) => !selectionIsActive(entityId));
    const blocked = requirementHidden || result.reason === "requirement-hidden" || result.reason === "requirement-missing";
    lightingToggle.checked = Boolean(eventAdjustedState().visibilityByEntity["lighting-08"]);
    const override = eventOverrideForTarget("lighting-08");
    lightingToggle.disabled = blocked || Boolean(override);
    lightingToggle.title = override ? uiCopy("configurator.selectionState.eventControlled", "Controlado por um evento da configuração.") : blocked ? lightingRequirementMessage() : ""; describeDisabledControl(lightingToggle);
    lightingToggle.closest(".service-check, .accessory-toggle")?.classList.toggle(
      "is-blocked",
      blocked
    );
  }

  function updateHandleControls() {
    renderHandleControlsFromData();
  }

  function formatCurrency(cents) {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
  }

  function getEstimate(resolved) {
    const effectiveState = eventAdjustedState();
    const activeState = {
      ...effectiveState,
      globalSelections: {
        ...effectiveState.globalSelections,
        finishId: itemAvailable("fronts-all") ? effectiveState.globalSelections.finishId : "base-light",
        handleId: itemAvailable("handles-all") ? effectiveState.globalSelections.handleId : "none",
        stonePackageId: itemAvailable("stone-all") ? effectiveState.globalSelections.stonePackageId : "stone-existing",
        serviceIds: (effectiveState.globalSelections?.serviceIds || []).filter((id) =>
          id === "stone-skirting" ? itemAvailable(id) && itemAvailable("stone-all") : itemAvailable(id)
        )
      }
    };
    const configuredVisibility = { ...resolved };
    scene.entities.forEach((entity) => {
      const moduleOmitted = entity.kind === "module" && !configuredModuleIds().has(entity.id);
      const serviceOmitted = (entity.id === "tempered-glass" || entity.id === "lighting-08") && !itemAvailable(entity.id);
      if (moduleOmitted || serviceOmitted) configuredVisibility[entity.id] = { visible: false, reason: "not-configured" };
    });
    return pricing.calculatePublicEstimate(scene, activeState, catalog, configuredVisibility, pricingRules, {
      label: priceBook.label,
      disclaimer: priceBook.disclaimer
    });
  }

  function renderCurrentValue(resolved) {
    const estimate = getEstimate(resolved);
    if (!configurationValue) return;
    const label = document.createElement("span");
    const value = document.createElement("strong");
    if (estimate.status === "estimate") {
      const qualifier = document.createElement("small");
      label.textContent = estimate.label;
      value.textContent = formatCurrency(estimate.totalCents);
      qualifier.textContent = uiCopy("configurator.valueState.estimate", "Estimativa");
      configurationValue.replaceChildren(label, value, qualifier);
      configurationValue.title = estimate.disclaimer;
      return;
    }
    label.textContent = uiCopy("configurator.valueState.title", "Valor do conjunto");
    value.textContent = uiCopy("configurator.moduleDetail.pending", "Em configuração");
    configurationValue.replaceChildren(label, value);
    configurationValue.removeAttribute("title");
  }

  function globalItemLabel(id) {
    const stone = catalog.options.stonePackages.find((item) => item.id === id);
    if (stone) return stone.label;
    if (id === "lighting-08") return catalog.accessories.find((item) => item.entityId === id)?.title || "Iluminação";
    return catalog.services.find((service) => service.id === id)?.title || id;
  }

  function renderSummary(resolved) {
    const estimate = getEstimate(resolved);
    const list = document.createElement("ul");
    list.className = "summary-list";
    estimate.moduleEstimates?.forEach(({ item, estimate: itemEstimate }) => {
      const itemRow = document.createElement("li");
      const additions = [];
      if (itemEstimate.finishCents) additions.push(uiCopy("configurator.summary.finishAddition", "acabamento +") + formatCurrency(itemEstimate.finishCents));
      if (itemEstimate.handleCents) additions.push(uiCopy("configurator.summary.handleAddition", "puxador rateado +") + formatCurrency(itemEstimate.handleCents));
      if (itemEstimate.localCents) additions.push(uiCopy("configurator.summary.stoneAddition", "pedra de cooktop +") + formatCurrency(itemEstimate.localCents));
      itemRow.textContent = additions.length ? formatDetailCopy(uiCopy("configurator.summary.moduleRowWithAdditions", "{reference} · {title} — {total} ({additions})"), { reference: item.referenceLabel, title: item.title, total: formatCurrency(itemEstimate.totalCents), additions: additions.join(", ") }) : formatDetailCopy(uiCopy("configurator.summary.moduleRow", "{reference} · {title} — {total}"), { reference: item.referenceLabel, title: item.title, total: formatCurrency(itemEstimate.totalCents) });
      list.append(itemRow);
    });
    if (!estimate.moduleEstimates?.length) {
      const empty = document.createElement("li");
      empty.textContent = uiCopy("configurator.summary.empty", "Nenhum módulo incluído.");
      list.append(empty);
    }

    const finish = document.createElement("p");
    finish.className = "summary-note";
    finish.textContent = uiCopy("configurator.summary.note", "As cores podem ser globais ou escolhidas por módulo, conforme as opções publicadas. Pedra e serviços entram uma única vez no conjunto; cada ficha mostra somente o valor local do módulo.");

    const price = document.createElement("div");
    price.className = "price-state";
    if (estimate.status === "estimate") {
      const label = document.createElement("span");
      label.textContent = estimate.label;
      const total = document.createElement("strong");
      total.textContent = formatCurrency(estimate.totalCents);
      const composition = document.createElement("dl");
      composition.className = "price-state__breakdown";
      appendPriceBreakdownRow(composition, uiCopy("configurator.summary.modules", "Módulos"), formatCurrency(estimate.breakdown.modulesCents), formatDetailCopy(uiCopy("configurator.summary.includedCount", "Módulos incluídos: {count}."), { count: estimate.moduleEstimates.length }));
      if (estimate.breakdown.finishesCents) appendPriceBreakdownRow(composition, uiCopy("configurator.summary.globalColor", "Cor global"), "+" + formatCurrency(estimate.breakdown.finishesCents), formatDetailCopy(uiCopy("configurator.summary.globalColorDescription", "{label} aplicada aos módulos elegíveis."), { label: selectedFrontFinishLabel() }));
      if (estimate.breakdown.handlesCents) appendPriceBreakdownRow(composition, uiCopy("configurator.summary.globalHandle", "Puxador global"), "+" + formatCurrency(estimate.breakdown.handlesCents), formatDetailCopy(uiCopy("configurator.summary.globalHandleDescription", "{label} rateado nas frentes dos módulos incluídos."), { label: selectedHandle().label }));
      if (estimate.breakdown.localCents) appendLocalAdjustments(composition, estimate);
      estimate.global.items.filter((item) => item.cents).forEach((item) => {
        appendPriceBreakdownRow(composition, globalItemLabel(item.id), "+" + formatCurrency(item.cents), uiCopy("configurator.summary.globalImpact", "Impacto global aplicado uma única vez à composição."));
      });
      const disclaimer = document.createElement("p");
      disclaimer.textContent = estimate.disclaimer;
      price.append(label, total, composition, disclaimer);
    } else {
      const pendingLabel = document.createElement("span");
      const pendingValue = document.createElement("strong");
      pendingLabel.textContent = uiCopy("configurator.valueState.title", "Valor do conjunto");
      pendingValue.textContent = uiCopy("configurator.moduleDetail.pending", "Em configuração");
      price.append(pendingLabel, pendingValue);
    }
    summaryContent.replaceChildren(list, finish, price);
  }

  function customStageItemLabel(id) {
    return catalog.modules.find((item) => item.entityId === id)?.title
      || catalog.accessories.find((item) => item.entityId === id)?.title
      || catalog.services.find((item) => item.id === id)?.title
      || id;
  }

  function renderCustomStage(stage) {
    const panel = stagePanelFor(stage);
    panel.replaceChildren();
    const heading = document.createElement("header"); heading.className = "finish-heading";
    const title = document.createElement("h2"); title.id = `${panel.id}-heading`; title.tabIndex = -1; title.textContent = stage.label;
    const description = document.createElement("p"); description.textContent = uiCopy("configurator.customStage.description", "Escolha os itens desta etapa.");
    const copy = document.createElement("div"); copy.append(title, description); heading.append(copy);
    const list = document.createElement("div"); list.className = "custom-stage-options";
    list.dataset.keyboardSection = "items";
    list.dataset.keyboardBehavior = "toggle";
    list.dataset.renderComponent = "toggle-list";
    const itemIds = stageItemIds(stage);
    itemIds.forEach((id) => {
      const item = document.createElement("label"); item.className = "accessory-toggle custom-stage-option";
      const input = document.createElement("input"); input.type = "checkbox"; input.dataset.customStageItem = id; input.dataset.flowItemId = id;
      const effective = eventAdjustedState();
      if (Object.hasOwn(effective.visibilityByEntity, id)) input.checked = Boolean(effective.visibilityByEntity[id]);
      else input.checked = Boolean(effective.globalSelections?.serviceIds?.includes(id));
      const override = eventOverrideForTarget(id);
      input.disabled = Boolean(override);
      input.title = override ? uiCopy("configurator.selectionState.eventControlled", "Controlado por um evento da configuração.") : ""; describeDisabledControl(input);
      input.setAttribute("aria-label", customStageItemLabel(id));
      const label = document.createElement("span"); const strong = document.createElement("strong"); strong.textContent = customStageItemLabel(id); const small = document.createElement("small"); small.textContent = catalog.modules.some((module) => module.entityId === id) ? uiCopy("configurator.customStage.module", "Módulo") : uiCopy("configurator.customStage.optional", "Item opcional"); label.append(strong, small);
      item.append(input, label); list.append(item);
    });
    if (!itemIds.length) { const note = document.createElement("p"); note.className = "admin-note"; note.textContent = uiCopy("configurator.customStage.empty", "Inclua itens na administração para preencher esta etapa."); list.append(note); }
    panel.append(heading, list);
    if (!panel.dataset.eventsBound) {
      panel.addEventListener("change", (event) => {
        const input = event.target.closest("[data-custom-stage-item]"); if (!input) return;
        const id = input.dataset.customStageItem;
        if (Object.hasOwn(state.visibilityByEntity, id)) setEntityVisibility(id, input.checked);
        else { core.setGlobalService(state, id, input.checked); syncLayerVisibility(); }
      });
      panel.dataset.eventsBound = "true";
    }
    return panel;
  }

  function applyMaterialLibrary(settings) {
    const materials = new Map(settings.materials.map((item) => [item.id, item]));
    const handleProducts = new Map(settings.handleProducts.map((item) => [item.id, item]));
    const finishSettingsById = new Map(settings.finishes.map((item) => [item.id, item]));
    const previousFinishes = new Map(catalog.options.finishes.map((item) => [item.id, item]));
    const previousHandles = new Map(catalog.options.handles.map((item) => [item.id, item]));
    const previousStone = new Map(catalog.options.stonePackages.map((item) => [item.id, item]));
    const fronts = settings.materialGroups.find((item) => item.id === "fronts-all");
    const handles = settings.materialGroups.find((item) => item.id === "handles-all");
    const stone = settings.materialGroups.find((item) => item.id === "stone-all");
    catalog.options.finishes = fronts.materialIds.map((id) => {
      const material = materials.get(id); const old = previousFinishes.get(id); const available = finishSettingsById.get(id);
      return { ...old, id, publicLabel: material.label, label: material.label, color: material.color, textureAsset: material.textureAsset || null, textureSize: material.textureSize || "cover", status: available?.enabled ? "published" : "draft" };
    });
    catalog.options.handles = [{ ...(previousHandles.get("none") || { id: "none", label: "Definir depois", description: "Sem adicional na simulação.", isAbsence: true }), isAbsence: true, validMaterialIds: [], validMaterials: [] }, ...handles.materialIds.map((id) => {
      const product = handleProducts.get(id); const old = previousHandles.get(product.priceEntryId);
      // Missing published prices remain unavailable to the calculator.
      return { ...old, id: product.priceEntryId, label: product.label, description: product.description || old?.description || "Puxador selecionável.", isAbsence: false, validMaterialIds: [...product.materialIds], validMaterials: product.materialIds.map((materialId) => materials.get(materialId)).filter(Boolean).map((material) => ({ ...material })) };
    })];
    catalog.options.stonePackages = stone.materialIds.map((id) => {
      const material = materials.get(id); const old = previousStone.get(id);
      return { ...old, id, label: material.label, description: old?.description || "Acabamento compartilhado entre bancada e rodapé.", color: material.color, swatchColor: material.color ?? old?.swatchColor ?? null, textureAsset: material.textureAsset || null, textureScale: 1 };
    });
    const frontGroup = scene.finishGroups.find((item) => item.id === "fronts-all");
    if (frontGroup) {
      frontGroup.presets = catalog.options.finishes.map((item) => ({ id: item.id, label: item.publicLabel, strategy: "masked-overlay", color: item.color, overlayOpacity: item.overlayOpacity || 0.84 }));
      frontGroup.defaultPresetId = catalog.options.finishes.find((item) => item.status === "published")?.id || catalog.options.finishes[0]?.id;
    }
  }

  function renderStageNavigation() {
    const repin = mobileSceneRepin;
    flowNav.querySelectorAll("[data-step]").forEach((button) => button.remove());
    const stages = flowLayout.stageNavigation(normalizedFlow);
    flowNav.style.gridTemplateColumns = `repeat(${stages.length}, minmax(0, 1fr))`;
    stages.forEach((stage, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "flow-step";
      button.dataset.step = stage.id;
      const panel = stagePanelFor(stage);
      button.setAttribute("aria-controls", panel.id);
      const number = document.createElement("span");
      number.textContent = String(index + 1);
      const label = document.createElement("span");
      label.className = "flow-step__label";
      label.dataset.compactLabel = stageKind(stage) === "custom" ? stage.label : uiCopy(`configurator.stageNavigation.compactLabels.${stageKind(stage)}`, stage.label);
      label.textContent = stage.label;
      button.setAttribute("aria-label", stage.label);
      button.append(number, label);
      flowNav.insertBefore(button, repin);
    });
  }

  function applyConfiguratorSettings(value) {
    const prepared = validatePublishedBuyerFlow(buyerProjection.consume(value));
    // Validate the complete presentation contract before mutating local state.
    presentationCore.assertValidPolicy(prepared.presentationPolicy, layoutProfiles.PROFILES, prepared.flow);
    const normalized = prepared.displaySettings;
    configuratorSettings = normalized;
    dynamicDependencies = normalized.dependencies;
    dynamicEvents = normalized.events;
    configuredObjectAssets = normalized.objectAssets;
    Object.entries(normalized.objects).forEach(([id, data]) => {
      const object = catalog.modules.find((item) => item.entityId === id)
        || catalog.accessories.find((item) => item.entityId === id)
        || catalog.services.find((item) => item.id === id)
        || catalog.options.handles.find((item) => item.id === id)
        || catalog.options.stonePackages.find((item) => item.id === id);
      if (object) {
        Object.assign(object, data);
        if (Object.hasOwn(object, "label")) object.label = data.title;
      }
    });
    pricingRules = prepared.pricingRules;
    presentationPolicy = prepared.presentationPolicy;
    finishSettings = new Map(normalized.finishes.map((item) => [item.id, item]));
    applyMaterialLibrary(normalized);
    normalizedFlow = prepared.flow;
    global.CASA_NORMALIZED_FLOW = normalizedFlow;
    global.CASA_KEYBOARD_SHORTCUTS?.setFlow?.(normalizedFlow);
    scene.entities.forEach((entity) => {
      const original = originalSceneEntities.get(entity.id) || entity;
      const assets = normalized.objectAssets[entity.id];
      entity.asset = assets?.imageAsset || original.asset;
      entity.maskAsset = assets?.maskAsset || original.maskAsset;
    });
    if (!initialStateApplied) {
      Object.entries(normalized.initialState.entities).forEach(([id, enabled]) => { if (Object.hasOwn(state.visibilityByEntity, id)) state.visibilityByEntity[id] = enabled; });
      core.setGlobalSelection(state, { serviceIds: [...normalized.initialState.services], finishId: normalized.initialState.finishId, handleId: normalized.initialState.handleId, stonePackageId: normalized.initialState.stonePackageId });
      initialStateApplied = true;
    }
    const globalFinishIds = normalized.finishes.filter((item) => item.enabled && item.scope === "global").map((item) => item.id);
    if (!globalFinishIds.includes(core.globalFinishId(state))) core.setGlobalSelection(state, { finishId: globalFinishIds[0] });
    Object.entries(state.localSelections?.finishByEntityId || {}).forEach(([entityId, finishId]) => {
      const settings = finishSettings.get(finishId);
      if (!settings?.enabled || settings.scope !== "local" || !settings.moduleIds.includes(entityId)) delete state.localSelections.finishByEntityId[entityId];
    });
    const enabled = enabledStages();
    if (!enabled.some((stage) => stage.id === currentStep)) currentStep = enabled[0].id;
    renderSceneFromData();
    layerGroups = [...document.querySelectorAll(".layer-group")];
    finishLayers = [...document.querySelectorAll(".finish-layer")];
    entitiesById = new Map(scene.entities.map((entity) => [entity.id, entity]));
    renderModuleControlsFromData();
    renderFinishControlsFromData();
    renderSceneHotspotsFromData();
    moduleToggles = [...moduleList.querySelectorAll("[data-module-toggle]")];
    renderStageNavigation();
    enabled.filter((stage) => stageKind(stage) === "custom").forEach(renderCustomStage);
    document.querySelectorAll("[data-configurable-item]").forEach((element) => {
      const itemId = element.dataset.configurableItem;
      const visible = itemAvailable(itemId);
      element.hidden = !visible;
    });
    applyBuyerFlowLayout();
    customStagePanels.forEach((panel, id) => { if (!enabled.some((stage) => stage.id === id)) panel.hidden = true; });
    layerGroups.forEach((layer) => {
      const id = layer.dataset.entityId;
      const entity = entitiesById.get(id);
      const shouldConfigure = entity?.kind === "module"
        ? configuredModuleIds().has(id)
        : id === "tempered-glass"
          ? itemAvailable(id)
          : id === "lighting-08"
            ? itemAvailable(id)
            : true;
      layer.hidden = !shouldConfigure;
    });
    syncLayerVisibility();
    updateVisibleCount();
  }

  function syncStep(resolved) {
    const activeStage = stageConfig(currentStep);
    const activeKind = stageKind(activeStage);
    stagePanels.forEach((panel, kind) => {
      panel.hidden = kind !== activeKind || !activeStage?.enabled;
    });
    customStagePanels.forEach((panel, id) => { panel.hidden = id !== currentStep || !activeStage?.enabled; });
    document.querySelectorAll("[data-step]").forEach((button) => {
      const active = button.dataset.step === currentStep;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-current", active ? "step" : "false");
    });
    const stages = enabledStages();
    const index = stages.findIndex((stage) => stage.id === currentStep);
    const next = stages[(index + 1) % stages.length];
    nextStepButton.textContent = activeKind === "summary" ? formatDetailCopy(uiCopy("configurator.navigation.edit", "Editar {stage}"), { stage: stages[0].label.toLocaleLowerCase("pt-BR") }) : formatDetailCopy(uiCopy("configurator.navigation.continue", "Continuar para {stage} →"), { stage: next.label.toLocaleLowerCase("pt-BR") });
    renderSummary(resolved);
  }

  function announce(message) {
    const revision = announce.revision = (announce.revision || 0) + 1;
    if (configurationAnnouncement && message && configurationAnnouncement.textContent === message) {
      configurationAnnouncement.replaceChildren();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (announce.revision === revision) announce(message);
      }));
      return;
    }
    if (configurationAnnouncement) configurationAnnouncement.textContent = message;
  }

  function shouldReduceMotion() {
    return Boolean(global.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  }

  function focusCurrentStep() {
    const panel = stagePanelFor(stageConfig(currentStep));
    const heading = [...panel.querySelectorAll("h2")].find((candidate) => !candidate.closest("[hidden]"));
    if (!heading) return;
    heading.focus({ preventScroll: true });

    const scroller = global.CASA_KEYBOARD_SHORTCUTS?.scrollContainerFor?.(panel) || null;
    const panelRect = panel.getBoundingClientRect();
    const navRect = flowNav?.getBoundingClientRect();
    if (scroller) {
      const bounds = scroller.getBoundingClientRect();
      const targetTop = flowNav && scroller.contains(flowNav) && navRect
        ? Math.max(bounds.top + 12, navRect.bottom + 12)
        : bounds.top + 12;
      const delta = panelRect.top - targetTop;
      if (Math.abs(delta) >= 2) {
        scroller.scrollBy({
          top: delta,
          left: 0,
          behavior: shouldReduceMotion() ? "auto" : "smooth"
        });
      }
      return;
    }

    const targetTop = navRect ? Math.max(12, navRect.bottom + 12) : 12;
    const delta = panelRect.top - targetTop;
    if (Math.abs(delta) >= 2) {
      global.scrollBy({
        top: delta,
        left: 0,
        behavior: shouldReduceMotion() ? "auto" : "smooth"
      });
    }
  }

  function changeStep(nextStep, moveFocus) {
    if (!enabledStages().some((stage) => stage.id === nextStep)) return;
    const focusOrigin = document.activeElement;
    currentStep = nextStep;
    const focusStep = currentStep;
    global.CASA_KEYBOARD_SHORTCUTS?.resetStageNavigation?.(currentStep);
    syncLayerVisibility();
    if (moveFocus) requestAnimationFrame(() => {
      if (currentStep !== focusStep) return;
      const active = document.activeElement;
      if (active && active !== focusOrigin && !flowNav?.contains(active)) return;
      focusCurrentStep();
    });
  }

  renderSceneFromData();
  renderModuleControlsFromData();
  renderSceneHotspotsFromData();
  renderFinishControlsFromData();
  renderHandleControlsFromData();
  renderStonePackages();
  renderServiceChecklist();

  let moduleToggles = [...document.querySelectorAll("[data-module-toggle]")];
  let layerGroups = [...document.querySelectorAll(".layer-group")];
  let finishLayers = [...document.querySelectorAll(".finish-layer")];
  let entitiesById = new Map(scene.entities.map((entity) => [entity.id, entity]));

  const visibleCount = document.getElementById("visibleCount");
  const totalCount = document.getElementById("totalCount");
  const visibleCountLabel = document.getElementById("visibleCountLabel");
  const alignmentGrid = document.getElementById("alignmentGrid");
  const restoreButton = document.getElementById("restoreButton");

  const renderStone = global.CasaStone.createRenderer(
    document.getElementById("stoneCanvas"),
    document.getElementById("plinthCanvas"),
    global.CASA_STONE_DATA
  );

  function currentLayoutProfile() {
    return layoutProfiles.profileForWidth(global.innerWidth);
  }

  function syncLayoutProfileMarker() {
    const previousProfile = document.documentElement.dataset.layoutProfile || null;
    const profile = currentLayoutProfile();
    if (profile !== previousProfile) rememberModuleViewScrollPositions(previousProfile);
    document.documentElement.dataset.layoutProfile = profile;
    syncModuleViewProjection(profile);
    if (profile !== previousProfile) restoreModuleViewScrollPositions(profile);
    return profile;
  }

  function bottomDockPolicy() {
    return presentationPolicy.shell?.bottomDock || { enabled: false, slots: [] };
  }

  function bottomDockViewportRect() {
    if (!flowActions || flowActions.hidden || flowActions.dataset.bottomDockEnabled !== "true") return null;
    const rect = flowActions.getBoundingClientRect();
    if (rect.height <= 0 || rect.bottom <= 0 || rect.top >= global.innerHeight) return null;
    return rect;
  }

  function syncBottomDockClearance() {
    const rect = bottomDockViewportRect();
    const clearance = rect ? Math.ceil(rect.height) : 0;
    document.documentElement.style.setProperty("--bottom-dock-clearance", clearance + "px");
    if (rect && document.body.classList.contains("is-mobile-scene-pinned") && mobilePipPosition) {
      syncPinnedSceneUi();
    }
    return clearance;
  }

  function syncBottomDockUi() {
    if (!flowActions) return;
    const policy = bottomDockPolicy();
    const slotNodes = new Map([
      ["estimate", configurationValue],
      ["primary-action", nextStepButton]
    ]);
    const slots = policy.enabled ? policy.slots.filter((slot) => slotNodes.has(slot)) : [];
    slotNodes.forEach((node, slot) => {
      if (node) node.hidden = !slots.includes(slot);
    });
    slots.forEach((slot) => {
      const node = slotNodes.get(slot);
      if (node) flowActions.append(node);
    });
    flowActions.hidden = !policy.enabled;
    flowActions.dataset.bottomDockEnabled = String(Boolean(policy.enabled));
    flowActions.dataset.bottomDockSlots = slots.join(" ");
    document.body.classList.toggle("has-bottom-dock", Boolean(policy.enabled));
    syncBottomDockClearance();
  }

  function scenePipMode(profile = currentLayoutProfile()) {
    const pip = presentationPolicy.scene?.pip;
    const available = Boolean(pip?.availableProfiles?.includes(profile));
    return {
      profile,
      available,
      activation: available ? pip.activationByProfile?.[profile] || null : null
    };
  }

  function syncPinnedSceneUi() {
    const mode = scenePipMode();
    const shouldDock = mode.available && mobileScenePinEnabled && mobileSceneIsMini;
    const focusedPipControl = document.activeElement?.closest?.(".viewer-pip-controls");
    if (!shouldDock && viewerCard) mobileSceneAnchorHeight = Math.ceil(viewerCard.getBoundingClientRect().height);
    document.body.classList.toggle("has-mobile-scene-pin", mode.available && mobileScenePinEnabled);
    document.body.classList.toggle("is-mobile-scene-pinned", shouldDock);
    document.body.classList.toggle("is-mobile-scene-transparent", shouldDock && mobileSceneTransparent);
    document.documentElement.style.setProperty("--mobile-scene-anchor-height", shouldDock ? mobileSceneAnchorHeight + "px" : "0px");
    const navBounds = flowNav?.getBoundingClientRect();
    const navHeight = Math.ceil(navBounds?.height || 0);
    const navBottom = Math.ceil(navBounds?.bottom || 0);
    const pipWidth = Math.min(mobilePipWidth ?? [176, 208, 240][mobilePipSizeIndex], Math.max(0, global.innerWidth - 16));
    const pipHeight = Math.ceil((pipWidth * 2) / 3) + 2;
    if (shouldDock && mobilePipPosition) {
      const minTop = navBottom + 8;
      const viewportMaxTop = Math.max(minTop, global.innerHeight - pipHeight - 8);
      const dockTop = bottomDockViewportRect()?.top;
      const dockMaxTop = Number.isFinite(dockTop) ? Math.max(minTop, dockTop - pipHeight - 8) : viewportMaxTop;
      const maxTop = Math.min(viewportMaxTop, dockMaxTop);
      mobilePipPosition = {
        ...mobilePipPosition,
        top: Math.min(maxTop, Math.max(minTop, mobilePipPosition.top))
      };
    }
    const pipBottom = Math.max(navBottom, mobilePipPosition?.top || 0) + pipHeight;
    const contentClearance = shouldDock ? pipBottom + 16 : navBottom + 12;
    document.documentElement.style.setProperty("--mobile-flow-nav-height", navHeight + "px");
    document.documentElement.style.setProperty("--mobile-pip-width", pipWidth + "px");
    document.documentElement.style.setProperty("--mobile-content-clearance", contentClearance + "px");
    if (mobilePipPosition) {
      document.documentElement.style.setProperty("--mobile-pip-left", mobilePipPosition.left + "px");
      document.documentElement.style.setProperty("--mobile-pip-top", mobilePipPosition.top + "px");
    } else {
      document.documentElement.style.removeProperty("--mobile-pip-left");
      document.documentElement.style.removeProperty("--mobile-pip-top");
    }
    if (mobileScenePin) {
      mobileScenePin.setAttribute("aria-pressed", String(mobileScenePinEnabled));
      const pinLabel = uiCopy(
        mobileScenePinEnabled ? "configurator.miniScene.pin.release" : "configurator.miniScene.pin.pin",
        mobileScenePinEnabled ? "Liberar cena" : "Fixar cena"
      );
      mobileScenePin.setAttribute("aria-label", pinLabel);
      mobileScenePin.title = pinLabel;
    }
    if (mobileSceneTransparency) {
      mobileSceneTransparency.setAttribute("aria-pressed", String(mobileSceneTransparent));
    }
    if (mobileSceneRepin) {
      const manualLauncherVisible = mode.available && mode.activation === "manual" && !shouldDock;
      const autoRepinVisible = mode.available && mode.activation === "auto-after-anchor" && !mobileScenePinEnabled;
      mobileSceneRepin.hidden = !(manualLauncherVisible || autoRepinVisible);
    }
    if (!shouldDock && focusedPipControl) {
      requestAnimationFrame(() => {
        if (mobileSceneRepin && !mobileSceneRepin.hidden) mobileSceneRepin.focus();
        else flowNav?.querySelector(`[data-step="${currentStep}"]`)?.focus();
      });
    }
    if (lastResolved) updateSceneHotspots(lastResolved);
  }

  function setMobileScenePinEnabled(enabled) {
    mobileScenePinEnabled = Boolean(enabled);
    if (!mobileScenePinEnabled) { mobileSceneIsMini = false; refreshMobileSceneDock.profileTransition = null; }
    syncPinnedSceneUi();
    announce(uiCopy(
      mobileScenePinEnabled ? "configurator.miniScene.status.pinned" : "configurator.miniScene.status.released",
      mobileScenePinEnabled ? "Cena fixada para contexto durante a configuração." : "Cena liberada para o fluxo normal."
    ));
  }

  function refreshMobileSceneDock(profile = currentLayoutProfile()) {
    const mode = scenePipMode(profile);
    if (!mode.available || mode.activation !== "auto-after-anchor" || refreshMobileSceneDock.profileTransition || currentLayoutProfile() !== document.documentElement.dataset.layoutProfile) return;
    const passedAnchor = Boolean(viewerAnchor && viewerAnchor.getBoundingClientRect().bottom < 0);
    const nextMini = Boolean(mobileScenePinEnabled && passedAnchor);
    if (nextMini === mobileSceneIsMini) return;
    mobileSceneIsMini = nextMini;
    syncPinnedSceneUi();
    if (nextMini) announce(uiCopy("configurator.miniScene.status.available", "Mini-cena disponível abaixo das etapas. Selecione um módulo diretamente na cena."));
  }

  function activateScenePipFromLauncher() {
    const mode = scenePipMode();
    if (!mode.available) return;
    mobileScenePinEnabled = true;
    if (mode.activation === "manual") {
      mobileSceneIsMini = true;
      syncPinnedSceneUi();
      requestAnimationFrame(() => mobileScenePin?.focus());
      announce(uiCopy("configurator.miniScene.status.launcherPinned", "Mini-cena fixada para contexto durante a configuração."));
      return;
    }
    refreshMobileSceneDock(mode.profile);
    syncPinnedSceneUi();
  }

  if (viewerPinSentinel && global.IntersectionObserver) {
    const pinObserver = new global.IntersectionObserver((entries) => {
      const mode = scenePipMode();
      if (!mode.available || mode.activation !== "auto-after-anchor" || refreshMobileSceneDock.profileTransition || currentLayoutProfile() !== document.documentElement.dataset.layoutProfile) return;
      const entry = entries[0];
      const passedAnchor = entry && entry.boundingClientRect.top < 0 && !entry.isIntersecting;
      const nextMini = Boolean(mobileScenePinEnabled && passedAnchor);
      if (nextMini === mobileSceneIsMini) return;
      mobileSceneIsMini = nextMini;
      syncPinnedSceneUi();
      if (nextMini) announce(uiCopy("configurator.miniScene.status.available", "Mini-cena disponível abaixo das etapas. Selecione um módulo diretamente na cena."));
    }, { threshold: 0 });
    pinObserver.observe(viewerPinSentinel);
  }

  if (global.ResizeObserver && viewerCard) {
    new global.ResizeObserver(() => syncPinnedSceneUi()).observe(viewerCard);
  }
  if (global.ResizeObserver && flowActions) {
    new global.ResizeObserver(() => syncBottomDockClearance()).observe(flowActions);
  }

  global.addEventListener("resize", () => {
    const previousProfile = document.documentElement.dataset.layoutProfile || currentLayoutProfile();
    const previousMode = scenePipMode(previousProfile);
    const wasOpen = previousMode.available && mobileSceneIsMini;
    const profile = syncLayoutProfileMarker();
    const nextMode = scenePipMode(profile);
    const profileChanged = profile !== previousProfile;
    if (mobilePipPosition) mobilePipPosition = null;
    if (!nextMode.available) { mobileSceneIsMini = false; refreshMobileSceneDock.profileTransition = null; }
    else if (profileChanged && previousMode.available && wasOpen) { mobileSceneIsMini = true; preserveMobileSceneDockOnResize(); }
    else if (nextMode.activation === "auto-after-anchor") refreshMobileSceneDock(profile);
    else if (profileChanged && !previousMode.available) mobileSceneIsMini = false;
    syncPinnedSceneUi();
  });
  global.addEventListener("scroll", onMobileSceneScroll, { passive: true });

  function syncFingerprint() {
    const value = fingerprint.computeFingerprint(scene, state);
    document.body.dataset.sceneFingerprint = value;
    global.CASA_EM_MODULOS_CURRENT_FINGERPRINT = value;
  }

  function updateVisibleCount() {
    const configured = configuredModuleIds();
    const configuredControllable = scene.entities.filter((entity) => entity.controllable && configured.has(entity.id));
    const visible = visibility.getVisibleControllableEntities(scene, state).filter((entity) => configured.has(entity.id));
    visibleCount.textContent = String(visible.length);
    totalCount.textContent = String(configuredControllable.length);
    if (visibleCountLabel) {
      const singular = configuredControllable.length === 1;
      visibleCountLabel.textContent = singular
        ? uiCopy("configurator.miniScene.countSingular", "módulo visível")
        : uiCopy("configurator.miniScene.countPlural", "módulos visíveis");
    }
    syncFingerprint();
  }

  function syncFinishMasks(resolved) {
    if (sceneViewer?.dataset.sceneImageUnavailable === "true") return;
    const updates = [];
    for (const layer of finishLayers) {
      const group = layer.closest(".layer-group");
      const entity = entitiesById.get(group?.dataset.entityId);
      const maskAsset = finishes.resolveMaskAsset(entity, resolved);
      if (!maskAsset || layer.dataset.maskAsset === maskAsset) continue;
      const maskSource = inlineMasks[maskAsset];
      if (!maskSource) {
        coverSceneForUnavailableImage();
        return;
      }
      updates.push({ layer, maskAsset, maskSource });
    }
    for (const { layer, maskAsset, maskSource } of updates) {
      layer.style.setProperty("--mask-image", `url("${maskSource}")`);
      layer.dataset.maskAsset = maskAsset;
    }
  }

  function syncFinishAppearance() {
    finishLayers.forEach((layer) => {
      const group = layer.closest(".layer-group");
      const product = catalogByEntityId.get(group?.dataset.entityId);
      const entity = entitiesById.get(group?.dataset.entityId);
      if (!product?.commercial?.finishEligible && !entity?.tags?.includes("finish-matched-side")) return;
      const finishId = selectedModuleFinish(entity.id);
      const finish = catalog.options.finishes.find((item) => item.id === finishId) || catalog.options.finishes[0];
      const structure = sceneComponent.applyFinishLayerStyle(layer, group, finish, finishes, materialBackground(finish));
      group.dataset.structureLuminance = structure.luminance.toFixed(4);
    });
  }


  function materialDescriptor(material, fallbackType) {
    if (!material?.color && !material?.textureAsset) return null;
    return {
      materialType: material.materialType || fallbackType,
      color: material.color || null,
      textureAsset: material.textureAsset || null,
      textureStrength: Number.isFinite(Number(material.textureStrength)) ? Number(material.textureStrength) : 0.35
    };
  }

  function sceneMaterials() {
    const effectiveState = eventAdjustedState();
    const finish = catalog.options.finishes.find((item) => item.id === core.globalFinishId(effectiveState)) || catalog.options.finishes[0];
    const stone = selectedStonePackage();
    const hasStoneSkirting = itemAvailable("stone-skirting") && itemAvailable("stone-all") && Boolean(effectiveState.globalSelections?.serviceIds?.includes("stone-skirting"));
    const stoneMaterial = materialDescriptor(stone, "stone");
    const mdfMaterial = materialDescriptor(finish, "mdf");
    return {
      upper: stoneMaterial,
      plinth: hasStoneSkirting ? stoneMaterial : mdfMaterial
    };
  }

  function syncConfigurationState() {
    const effectiveState = eventAdjustedState(); document.querySelectorAll("[data-custom-stage-item]").forEach(input => syncCustomStageInput(input, effectiveState));
    const resolved = visibility.resolveVisibility(scene, effectiveState);
    scene.entities.forEach((entity) => {
      const missing = requirementsForEntity(entity.id).some((id) => !selectionIsActive(id));
      if (missing && resolved[entity.id]?.visible) resolved[entity.id] = { ...resolved[entity.id], visible: false, reason: "requirement-hidden" };
    });
    lastResolved = resolved;
    renderStone(effectiveState, sceneMaterials());
    syncFinishMasks(resolved);
    syncFinishAppearance();
    layerGroups.forEach((layer) => {
      const result = resolved[layer.dataset.entityId];
      const entity = entitiesById.get(layer.dataset.entityId);
      const configured = entity?.kind === "module"
        ? configuredModuleIds().has(entity.id)
        : entity?.id === "tempered-glass"
          ? itemAvailable(entity.id)
          : entity?.id === "lighting-08"
            ? itemAvailable(entity.id)
            : true;
      const isVisible = configured && Boolean(result?.visible);
      layer.classList.toggle("is-hidden", !isVisible);
      layer.hidden = !configured;
      layer.setAttribute("aria-hidden", String(!isVisible));
      layer.dataset.visibilityReason = result?.reason || "default-hidden";
    });
    updateModuleCards(resolved);
    updateSceneHotspots(resolved);
    updateAccessoryControls(resolved);
    updateHandleControls();
    updateSelection(resolved);
    renderFinishControlsFromData();
    renderStonePackages();
    renderServiceChecklist();
    renderCurrentValue(resolved);
    syncStep(resolved);
    syncPinnedSceneUi();
    const visibleImages = [
      sceneBase,
      ...Array.from(sceneLayers.querySelectorAll(".layer-group:not(.is-hidden):not([hidden]) img"))
    ].filter(Boolean);
    if (visibleImages.some((image) => (image.currentSrc || image.src) && image.complete && image.naturalWidth === 0)) {
      coverSceneForUnavailableImage();
    }
  }

  function setEntityVisibility(entityId, isVisible) {
    if (!core.setEntityVisibility(state, entityId, isVisible)) return;
    const affected = [];
    const applyRequirements = (id) => {
      requirementsForEntity(id).forEach((requirementId) => {
        if (!state.visibilityByEntity[requirementId]) {
          core.setEntityVisibility(state, requirementId, true);
          affected.push(requirementId);
        }
        applyRequirements(requirementId);
      });
    };
    const removeDependents = (id) => {
      scene.entities
        .filter((entity) => requirementsForEntity(entity.id).includes(id) && state.visibilityByEntity[entity.id])
        .forEach((entity) => {
          core.setEntityVisibility(state, entity.id, false);
          affected.push(entity.id);
          removeDependents(entity.id);
        });
    };
    if (isVisible) applyRequirements(entityId);
    else removeDependents(entityId);
    syncLayerVisibility();
    if (affected.length) {
      const names = affected.map((id) => catalogByEntityId.get(id)?.title || catalog.accessories.find((item) => item.entityId === id)?.title || id);
      announce(isVisible ? formatDetailCopy(uiCopy("configurator.feedback.supportAdded", "Inclusão de suporte necessário: {names}."), { names: names.join(", ") }) : formatDetailCopy(uiCopy("configurator.feedback.supportRemoved", "Remoção por dependência deste módulo: {names}."), { names: names.join(", ") }));
    }
  }

  function selectAdjacentModule(direction) {
    const nextEntityId = adjacentModuleId(direction);
    if (!nextEntityId) return;
    if (!lastResolved?.[nextEntityId]?.visible) detailNavigationAttentionByEntity.add(nextEntityId);
    selectEntity(nextEntityId, "detail-navigation");
  }

  function storeDetailOrigin(entityId, source) {
    const active = document.activeElement;
    const fallback = source === "scene"
      ? sceneHotspots.querySelector('[data-select-scene-entity="' + entityId + '"]')
      : moduleList.querySelector('[data-select-entity="' + entityId + '"]');
    detailOrigin = { entityId, element: active instanceof HTMLElement && active.isConnected ? active : fallback };
  }

  function focusDetailClose() {
    requestAnimationFrame(() => {
      moduleDetail.querySelector("[data-close-module-detail]")?.focus({ preventScroll: true });
    });
  }

  function restoreDetailOrigin(origin) {
    const focusAtClose = document.activeElement;
    requestAnimationFrame(() => {
      const active = document.activeElement;
      // A user may have already moved focus before the next frame.
      if (active && active !== document.body && active !== focusAtClose) return;
      const fallback = moduleList.querySelector('[data-select-entity="' + (origin?.entityId || "") + '"]');
      const target = origin?.element?.isConnected ? origin.element : fallback || document.getElementById("modulesHeading");
      target?.focus({ preventScroll: true });
    });
  }

  function selectEntity(entityId, source) {
    const product = catalogByEntityId.get(entityId);
    if (!product) return;
    const preservePinnedScene = source === "scene" && document.body.classList.contains("is-mobile-scene-pinned");
    if (source !== "detail-navigation") storeDetailOrigin(entityId, source);
    else detailOrigin = { entityId, element: moduleList.querySelector('[data-select-entity="' + entityId + '"]') };
    state.selectedEntityId = entityId;
    if (currentStep !== "modules") currentStep = "modules";
    syncLayerVisibility();
    announce(formatDetailCopy(uiCopy("configurator.feedback.detailOpened", "Ficha de {reference}, {title}, aberta."), { reference: product.referenceLabel, title: product.title }));
    if (source === "scene" && !preservePinnedScene) {
      requestAnimationFrame(() => moduleDetail.scrollIntoView({ behavior: shouldReduceMotion() ? "auto" : "smooth", block: "nearest" }));
    } else if (preservePinnedScene) {
      requestAnimationFrame(() => {
        mobileSceneIsMini = true;
        syncPinnedSceneUi();
      });
    }
    focusDetailClose();
  }

  moduleList.addEventListener("change", (event) => {
    const toggle = event.target.closest("[data-module-toggle]");
    if (!toggle) return;
    setEntityVisibility(toggle.dataset.moduleToggle, toggle.checked);
    updateVisibleCount();
  });

  finishSwatches.addEventListener("click", (event) => {
    const button = event.target.closest("[data-finish-id]");
    if (!button) return;
    core.setGlobalSelection(state, { finishId: button.dataset.finishId });
    syncLayerVisibility();
    announce(finishCopy("globalStatus", "Cor das frentes atualizada para {finish} no conjunto.", { finish: catalog.options.finishes.find((item) => item.id === button.dataset.finishId).publicLabel }));
  });

  moduleDetail.addEventListener("click", (event) => {
    const button = event.target.closest("[data-local-finish-id]");
    if (!button) return;
    const settings = finishSettings.get(button.dataset.localFinishId);
    if (!settings?.enabled || settings.scope !== "local" || !settings.moduleIds.includes(button.dataset.localFinishModule)) return;
    core.setLocalFinish(state, button.dataset.localFinishModule, button.dataset.localFinishId);
    syncLayerVisibility();
    announce(finishCopy("localStatus", "Acabamento aplicado somente ao módulo selecionado."));
  });

  moduleList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-select-entity]");
    if (!button) return;
    event.preventDefault();
    selectEntity(button.dataset.selectEntity, "list");
  });

  moduleDetail.addEventListener("click", (event) => {
    const navigation = event.target.closest("[data-navigate-module]");
    if (navigation) {
      selectAdjacentModule(Number(navigation.dataset.navigateModule));
      return;
    }
    const close = event.target.closest("[data-close-module-detail]");
    if (!close) return;
    const origin = detailOrigin;
    state.selectedEntityId = null;
    syncLayerVisibility();
    announce(uiCopy("configurator.feedback.detailClosed", "Detalhes do módulo fechados."));
    restoreDetailOrigin(origin);
  });

  moduleDetail.addEventListener("change", (event) => {
    const input = event.target.closest("[data-detail-visibility]");
    if (!input) return;
    if (input.checked) detailSelectionPulseByEntity.add(input.dataset.detailVisibility);
    setEntityVisibility(input.dataset.detailVisibility, input.checked);
    updateVisibleCount();
  });

  sceneHotspots.addEventListener("click", (event) => {
    const hotspot = event.target.closest("[data-select-scene-entity]");
    if (!hotspot || hotspot.disabled) return;
    selectEntity(hotspot.dataset.selectSceneEntity, "scene");
  });

  flowNav.addEventListener("click", (event) => {
    const button = event.target.closest("[data-step]");
    if (button) changeStep(button.dataset.step, true);
  });

  [mobileScenePin, mobileSceneTransparency, mobileSceneResize, mobileSceneResizeHandle].filter(Boolean).forEach((control) => {
    ["pointerdown", "pointerup", "click"].forEach((eventName) => {
      control.addEventListener(eventName, (event) => event.stopPropagation());
    });
  });

  mobileScenePin?.addEventListener("click", () => setMobileScenePinEnabled(!mobileScenePinEnabled));
  mobileSceneRepin?.addEventListener("click", activateScenePipFromLauncher);
  mobileSceneTransparency?.addEventListener("click", () => {
    mobileSceneTransparent = !mobileSceneTransparent;
    syncPinnedSceneUi();
    announce(uiCopy(
      mobileSceneTransparent ? "configurator.miniScene.status.transparencyEnabled" : "configurator.miniScene.status.opaque",
      mobileSceneTransparent ? "Mini-cena com transparência ativada." : "Mini-cena opaca."
    ));
  });
  mobileSceneResize?.addEventListener("click", () => {
    mobilePipSizeIndex = (mobilePipSizeIndex + 1) % 3;
    mobilePipPosition = null;
    mobilePipWidth = null;
    syncPinnedSceneUi();
    const sizeStatusKeys = ["small", "medium", "large"];
    const sizeStatusFallbacks = ["Mini-cena pequena.", "Mini-cena média.", "Mini-cena grande."];
    announce(uiCopy(`configurator.miniScene.status.size.${sizeStatusKeys[mobilePipSizeIndex]}`, sizeStatusFallbacks[mobilePipSizeIndex]));
  });

  mobileSceneResizeHandle?.addEventListener("pointerdown", (event) => {
    if (!document.body.classList.contains("is-mobile-scene-pinned") || !event.isPrimary) return;
    const pointerId = event.pointerId;
    const startRect = viewerCard.getBoundingClientRect();
    const startWidth = startRect.width;
    const startX = event.clientX;
    const startRight = startRect.right;
    const startTop = startRect.top;
    mobileSceneResizeHandle.setPointerCapture?.(event.pointerId);
    event.preventDefault();
    event.stopPropagation();

    const move = (moveEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      const maxWidth = Math.max(150, Math.min(global.innerWidth - 16, 360));
      mobilePipWidth = Math.min(maxWidth, Math.max(140, startWidth - (moveEvent.clientX - startX)));
      if (mobilePipPosition) {
        mobilePipPosition = {
          left: Math.min(Math.max(8, global.innerWidth - mobilePipWidth - 8), Math.max(8, startRight - mobilePipWidth)),
          top: mobilePipPosition.top ?? startTop
        };
      }
      syncPinnedSceneUi();
    };
    const endResize = (endEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      global.removeEventListener("pointermove", move);
      global.removeEventListener("pointerup", endResize);
      global.removeEventListener("pointercancel", endResize);
      syncPinnedSceneUi();
    };
    global.addEventListener("pointermove", move);
    global.addEventListener("pointerup", endResize);
    global.addEventListener("pointercancel", endResize);
  });

  let pipDrag = null;
  viewerCard?.addEventListener("pointerdown", (event) => {
    if (!document.body.classList.contains("is-mobile-scene-pinned")) return;
    if (event.target.closest("button, .scene-hotspot")) return;
    const rect = viewerCard.getBoundingClientRect();
    pipDrag = { pointerId: event.pointerId, originX: event.clientX, originY: event.clientY, left: rect.left, top: rect.top, width: rect.width };
    viewerCard.setPointerCapture?.(event.pointerId);
  });
  viewerCard?.addEventListener("pointermove", (event) => {
    if (!pipDrag || event.pointerId !== pipDrag.pointerId) return;
    const minTop = Math.ceil(flowNav?.getBoundingClientRect().bottom || 0) + 8;
    const maxLeft = Math.max(8, global.innerWidth - pipDrag.width - 8);
    const pipHeight = viewerCard.getBoundingClientRect().height;
    const viewportMaxTop = Math.max(minTop, global.innerHeight - pipHeight - 8);
    const dockTop = bottomDockViewportRect()?.top;
    const dockMaxTop = Number.isFinite(dockTop) ? Math.max(minTop, dockTop - pipHeight - 8) : viewportMaxTop;
    const maxTop = Math.min(viewportMaxTop, dockMaxTop);
    mobilePipPosition = {
      left: Math.min(maxLeft, Math.max(8, Math.round(pipDrag.left + event.clientX - pipDrag.originX))),
      top: Math.min(maxTop, Math.max(minTop, Math.round(pipDrag.top + event.clientY - pipDrag.originY)))
    };
    syncPinnedSceneUi();
  });
  viewerCard?.addEventListener("pointerup", (event) => {
    if (pipDrag?.pointerId === event.pointerId) pipDrag = null;
  });
  viewerCard?.addEventListener("pointercancel", (event) => {
    if (pipDrag?.pointerId === event.pointerId) pipDrag = null;
  });
  viewerCard?.addEventListener("lostpointercapture", (event) => {
    if (pipDrag?.pointerId === event.pointerId) pipDrag = null;
  });

  nextStepButton.addEventListener("click", () => {
    const stages = enabledStages();
    const index = stages.findIndex((stage) => stage.id === currentStep);
    changeStep(stages[(index + 1) % stages.length].id, true);
  });

  handleOptions?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-handle-id]");
    if (!button) return;
    const restoreHandleFocus = document.activeElement === button;
    const handleId = button.dataset.handleId;
    const handleIndex = Math.max(0, catalog.options.handles.findIndex((handle) => handle.id === handleId));
    core.setGlobalSelection(state, { handleId });
    syncLayerVisibility();
    if (restoreHandleFocus) {
      // The controls have already been rebuilt by syncLayerVisibility.
      const shortcuts = global.CASA_KEYBOARD_SHORTCUTS;
      shortcuts?.activateSection?.("section:handles", handleIndex, true);
    }
    const handle = selectedHandle();
    announce(handle.id === "none" ? uiCopy("configurator.feedback.handlePending", "Puxador será definido depois.") : formatDetailCopy(uiCopy("configurator.feedback.applied", "{label} aplicado ao conjunto."), { label: handle.label }));
  });

  lightingToggle.addEventListener("change", () => {
    setEntityVisibility("lighting-08", lightingToggle.checked);
    updateVisibleCount();
  });

  function setStonePackage(stonePackageId) {
    const stone = catalog.options.stonePackages.find((item) => item.id === stonePackageId);
    if (!stone) return;
    core.setGlobalSelection(state, { stonePackageId });
    syncLayerVisibility();
    announce(formatDetailCopy(uiCopy("configurator.feedback.applied", "{label} aplicado ao conjunto."), { label: stone.label }));
  }

  stonePackageOptions?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-stone-package-id]");
    if (button) setStonePackage(button.dataset.stonePackageId);
  });

  stoneSkirtingToggle?.addEventListener("change", () => {
    core.setGlobalService(state, "stone-skirting", stoneSkirtingToggle.checked);
    syncLayerVisibility();
  });

  servicesChecklist?.addEventListener("change", (event) => {
    const input = event.target.closest("[data-global-service-id]");
    if (!input) return;
    core.setGlobalService(state, input.dataset.globalServiceId, input.checked);
    syncLayerVisibility();
  });

  restoreButton.addEventListener("click", () => {
    if (!global.confirm(uiCopy("configurator.feedback.reset", "Recomeçar a configuração? Suas escolhas atuais serão removidas."))) return;
    state = core.createInitialState(scene);
    alignmentGrid.classList.remove("is-visible");
    detailOrigin = null;
    syncLayerVisibility();
  });

  function failClosedPublishedConfiguration(error, retry = null) {
    console.error("Configuração publicada inválida:", error);
    document.documentElement.dataset.publishedConfigurationStatus = "invalid";
    const previous = document.querySelector(".published-config-error");
    const restoreFocus = Boolean(previous?.contains(document.activeElement));
    previous?.remove();
    const feedback = document.createElement("div");
    feedback.className = "published-config-error";
    const message = document.createElement("p");
    message.setAttribute("role", "alert");
    message.tabIndex = -1;
    message.textContent = uiCopy("configurator.feedback.configurationUnavailable", "Não foi possível validar a configuração publicada. O configurador está temporariamente indisponível.");
    feedback.append(message);
    if (retry) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button--secondary";
      button.textContent = uiCopy("configurator.feedback.retryConfiguration", "Tentar novamente");
      button.addEventListener("click", () => {
        if (button.getAttribute("aria-disabled") === "true") return;
        button.setAttribute("aria-disabled", "true");
        retry(button);
      });
      feedback.append(button);
    }
    const header = document.querySelector(".topbar");
    if (header) header.after(feedback);
    else document.body.prepend(feedback);
    if (restoreFocus) (feedback.querySelector("button") || message).focus({ preventScroll: true });
    const workspace = document.querySelector(".workspace");
    if (workspace) {
      workspace.inert = true;
      workspace.hidden = true;
      workspace.style.display = "none";
    }
  }

  if (global.location?.protocol === "https:" || global.location?.protocol === "http:") {
    let generation = 0;
    let request = null;
    let suspendedWorkspace = null;
    const workspace = document.querySelector(".workspace");

    function suspendWorkspace() {
      if (!workspace) return;
      if (!suspendedWorkspace) {
        suspendedWorkspace = { hidden: workspace.hidden, inert: workspace.inert, display: workspace.style.display };
      }
      workspace.hidden = true;
      workspace.inert = true;
      workspace.style.display = "none";
    }

    async function refreshPublishedConfiguration() {
      const current = ++generation;
      request?.abort();
      request = new AbortController();
      let retryable = true;
      setPublishedConfigurationLoading();
      try {
        const response = await fetch("/api/buyer-configuration", {
          credentials: "same-origin", cache: "no-store", signal: request.signal
        });
        retryable = response.status === 429 || response.status >= 500 && (response.status !== 503 || (await response.clone().json().catch(() => null))?.error !== "published_configuration_invalid");
        if (!response.ok) {
          if (response.status === 422) throw new TypeError("invalid published configuration returned by the server");
          throw new Error("published configuration unavailable or unauthorized");
        }
        retryable = false;
        const settings = await response.json();
        if (current !== generation) return;
        applyConfiguratorSettings(settings);
        syncBottomDockUi();
        const feedback = document.querySelector(".published-config-error");
        const restoreFocus = feedback?.contains(document.activeElement);
        feedback?.remove();
        if (suspendedWorkspace && workspace) {
          workspace.hidden = suspendedWorkspace.hidden;
          workspace.inert = suspendedWorkspace.inert;
          workspace.style.display = suspendedWorkspace.display;
          suspendedWorkspace = null;
          syncLayoutProfileMarker();
          syncBottomDockUi();
          syncPinnedSceneUi();
        }
        document.documentElement.dataset.publishedConfigurationStatus = "validated";
        if (restoreFocus && workspace) {
          workspace.tabIndex = -1;
          workspace.focus({ preventScroll: true });
        }
      } catch (error) {
        if (current === generation) failClosedPublishedConfiguration(error, retryable ? refreshPublishedConfiguration : null);
      } finally {
        if (current === generation) { request = null; clearPublishedConfigurationLoading(); }
      }
    }

    global.addEventListener("pagehide", (event) => {
      ++generation;
      cancelPublishedConfigurationRequest(request);
      request = null;
      disposeDetailCarousel();
      if (!event.persisted) return;
      suspendWorkspace();
      document.documentElement.dataset.publishedConfigurationStatus = "suspended";
    });
    global.addEventListener("pageshow", (event) => {
      if (event.persisted) refreshPublishedConfiguration();
    });
    suspendWorkspace();
    refreshPublishedConfiguration();
  }

  renderStageNavigation();
  applyBuyerFlowLayout();
  syncLayerVisibility();
  updateVisibleCount();
  syncLayoutProfileMarker();
  syncBottomDockUi();
  syncPinnedSceneUi();
  global.CASA_EM_MODULOS_DEBUG = Object.freeze({
    getState: () => state,
    getVisibility: () => visibility.resolveVisibility(scene, eventAdjustedState()),
    getFlowLayoutErrors: () => flowLayoutErrors.map((error) => ({ ...error })),
    getNormalizedFlow: () => normalizedFlow,
    getLayoutProfile: () => currentLayoutProfile(),
    getPresentationPolicy: () => presentationPolicy,
    getBottomDock: () => ({
      enabled: flowActions?.dataset.bottomDockEnabled === "true",
      slots: flowActions?.dataset.bottomDockSlots?.split(/\s+/).filter(Boolean) || [],
      clearance: Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--bottom-dock-clearance")) || 0
    }),
    itemAvailable: (itemId) => itemAvailable(itemId),
    stageOwns: (stageId, itemId) => stageOwns(stageId, itemId),
    scene
  });
  function validatePublishedBuyerFlow(prepared) {
    const errors = flowCore.validateFlow(prepared.flow, configurationCore.itemRegistry(catalog));
    if (errors.length
      || prepared.flow.stages.length !== prepared.displaySettings.stages.length
      || flowCore.validateSourceCoverage(prepared.flow, prepared.displaySettings).length) {
      throw new TypeError();
    }
    return prepared;
  }

  function preserveMobileSceneDockOnResize() {
    const transition = { ready: false };
    refreshMobileSceneDock.profileTransition = transition;
    // Resize and scroll anchoring may emit scroll events while layout settles.
    requestAnimationFrame(() => requestAnimationFrame(() => { transition.ready = true; }));
  }

  function onMobileSceneScroll() {
    const transition = refreshMobileSceneDock.profileTransition;
    if (transition && !transition.ready) return;
    refreshMobileSceneDock.profileTransition = null;
    refreshMobileSceneDock();
  }

  function duplicateGroupBindingErrors(shells, stageId) {
    const seen = new Set();
    const duplicates = new Set();
    shells.forEach((shell) => {
      const id = shell.dataset.flowGroupShell;
      if (seen.has(id)) duplicates.add(id);
      seen.add(id);
    });
    return [...duplicates].map((groupId) => ({
      code: "duplicate-group-binding", stageId, groupId,
      message: `multiple renderer groups: ${stageId}/${groupId}`
    }));
  }

  function dimensionConfigurationChanges(applied) {
    const labels = {
      width: uiCopy("configurator.moduleDetail.dimensionWidth", "largura"),
      height: uiCopy("configurator.moduleDetail.dimensionHeight", "altura"),
      depth: uiCopy("configurator.moduleDetail.dimensionDepth", "profundidade")
    };
    return applied.map(({ dimension, valueMm }) => formatDetailCopy(
      uiCopy("configurator.moduleDetail.dimensionChange", "{dimension} ajustada para {value} mm"),
      { dimension: labels[dimension], value: formatDimension(valueMm) }
    )).join("; ");
  }

  function formatDimensionRule(changes) {
    return formatDetailCopy(
      uiCopy("configurator.moduleDetail.dimensionRule", "{changes} pela regra de configuração."),
      { changes: changes[0].toLocaleUpperCase("pt-BR") + changes.slice(1) }
    );
  }

  function syncLayerVisibility() {
    const focus = captureRebuiltControlFocus();
    syncConfigurationState();
    restoreRebuiltControlFocus(focus);
  }

  function captureRebuiltControlFocus() {
    const element = document.activeElement;
    const controls = [
      ["#finishSwatches [data-finish-id]", ["data-finish-id"]],
      ["#moduleDetail :is([data-local-finish-id], [data-detail-visibility])", ["data-local-finish-id", "data-local-finish-module", "data-detail-visibility"]],
      ["#stonePackageOptions [data-stone-package-id]", ["data-stone-package-id"]],
      ["#servicesChecklist [data-global-service-id]", ["data-global-service-id"]]
    ];
    const match = controls.find(([selector]) => element?.matches(selector));
    if (!match) return null;
    const [selector, attributes] = match;
    return { element, selector, attributes: attributes.map(name => [name, element.getAttribute(name)]) };
  }

  function restoreRebuiltControlFocus(focus) {
    if (!focus || focus.element.isConnected || document.activeElement !== document.body) return;
    const replacement = [...document.querySelectorAll(focus.selector)].find(element =>
      focus.attributes.every(([name, value]) => element.getAttribute(name) === value)
    );
    if (replacement && !replacement.disabled && replacement.getClientRects().length) {
      replacement.focus({ preventScroll: true });
    }
  }

  function ensureRuntimeAvailable() {
    const requiredRuntime = [
      "structuredClone", "CASA_EM_MODULOS_SCENE", "CASA_EM_MODULOS_MASK_DATA",
      "CASA_EM_MODULOS_CATALOG", "CASA_EM_MODULOS_PRICE_BOOK",
      "CASA_EM_MODULOS_CONFIGURATOR_DEFAULTS", "CASA_EM_MODULOS_PRESENTATION_POLICY",
      "CASA_EM_MODULOS_HIERARCHY_DEFAULTS", "CasaModulesCore", "CasaModulesVisibility",
      "CasaModulesValidation", "CasaModulesFingerprint", "CasaModulesFinishes",
      "CasaModulesSceneComponent", "CasaModulesConfiguration", "CasaModulesFlow",
      "CasaModulesLayoutProfiles", "CasaModulesPresentation", "CasaModulesAdministrationV5",
      "CasaModulesPublishedBuyerProjection", "CasaModulesFlowLayout", "CasaModulesPricingContract",
      "CasaModulesPricing"
    ];
    if (requiredRuntime.some((key) => !global[key])
      || typeof global.structuredClone !== "function"
      || !Array.isArray(global.CASA_EM_MODULOS_CATALOG?.options?.finishes)
      || !Array.isArray(global.CASA_EM_MODULOS_CATALOG?.modules)
      || typeof global.CasaModulesValidation?.assertValidScene !== "function") {
      failClosedPublishedConfiguration(new Error("configurator_runtime_unavailable"));
      return false;
    }
    return true;
  }

  function finishLabelById(id) {
    return catalog.options.finishes.find((finish) => finish.id === id)?.publicLabel
      || uiCopy("configurator.moduleDetail.finishUnavailable", "Acabamento não informado");
  }

  function lightingRequirementMessage() {
    const names = requirementsForEntity("lighting-08").filter((id) => !selectionIsActive(id))
      .map((id) => catalogByEntityId.get(id)?.title || catalog.accessories.find((item) => item.entityId === id)?.title || id);
    return names.length
      ? formatDetailCopy(uiCopy("configurator.controls.lightingBlocked", "Inclua os itens necessários para habilitar a iluminação: {names}."), { names: names.join(", ") })
      : uiCopy("configurator.controls.lightingUnavailable", "Iluminação indisponível nesta configuração.");
  }

  function appendLocalAdjustments(composition, estimate) {
    const names = estimate.moduleEstimates.filter(({ estimate: item }) => item.localCents).map(({ item }) => item.title);
    appendPriceBreakdownRow(composition, uiCopy("configurator.summary.localAdjustments", "Adicionais locais"), "+" + formatCurrency(estimate.breakdown.localCents),
      formatDetailCopy(uiCopy("configurator.summary.localAdjustmentDetail", "Incluídos em: {names}."), { names: names.join(", ") }));
  }

  function scheduleDetailPage(finishPage) {
    if (shouldReduceMotion()) {
      finishPage();
      return null;
    }
    return global.setTimeout(finishPage, 180);
  }

  function setPublishedConfigurationLoading() {
    document.documentElement.dataset.publishedConfigurationStatus = "loading";
    showPublishedConfigurationLoading();
  }

  function cancelPublishedConfigurationRequest(request) {
    clearPublishedConfigurationLoading();
    request?.abort();
  }

  function showPublishedConfigurationLoading() {
    if (document.querySelector(".published-config-status")) return;
    const status = document.createElement("p");
    status.className = "published-config-status";
    status.setAttribute("role", "status");

    const anchor = document.querySelector(".published-config-error") || document.querySelector(".topbar");
    if (anchor) anchor.after(status);
    else document.body.prepend(status);
    // Let assistive technology observe the empty live region before updating it.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (status.isConnected) status.textContent = uiCopy("configurator.feedback.loadingConfiguration", "Verificando a configuração publicada…");
    }));
  }

  function clearPublishedConfigurationLoading() {
    document.querySelector(".published-config-status")?.remove();
  }

  function describeDisabledControl(input) {
    if (input.title) input.setAttribute("aria-description", input.title);
    else input.removeAttribute("aria-description");
  }

  function syncCustomStageInput(input, effective) {
    const id = input.dataset.customStageItem;
    input.checked = Object.hasOwn(effective.visibilityByEntity, id)
      ? Boolean(effective.visibilityByEntity[id])
      : Boolean(effective.globalSelections?.serviceIds?.includes(id));
    const override = eventOverrideForTarget(id);
    input.disabled = Boolean(override);
    input.title = override ? uiCopy("configurator.selectionState.eventControlled", "Controlado por um evento da configuração.") : "";
    describeDisabledControl(input);
  }

})(window);
