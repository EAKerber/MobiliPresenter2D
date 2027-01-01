import {
  acceptInvite,
  getUser,
  handleAuthCallback,
  login,
  onAuthChange,
  requestPasswordRecovery,
  recoverPassword,
  updateUser
} from "@netlify/identity";
import { AdminBootstrapRequestError, fetchAdminBootstrap, createAdminBootstrapSession } from "../core/admin-bootstrap-retry.mjs";
import { hasAdminDraft, markAdminDraftBaseline } from "./admin-navigation.mjs";
import { recoverConfigurationDraft } from "./configuration-draft-recovery.mjs";
import { draftEventAction } from "./event-draft.mjs";
import { resetCampaignEditor } from "./campaign-admin.mjs";
import { resetCommercialResources } from "./commercial-resources-admin.mjs";
const catalog = window.CASA_EM_MODULOS_CATALOG;
let priceBook = null;
const pricingContract = window.CasaModulesPricingContract;
const scene = window.CASA_EM_MODULOS_SCENE;
const configurationCore = window.CasaModulesConfiguration;
const capabilityCore = window.CasaModulesItemCapabilities;
const presentationCore = window.CasaModulesPresentation;
const flowCore = window.CasaModulesFlow;
const hierarchyV4Core = window.CasaModulesHierarchyAdministration;
const hierarchyCore = window.CasaModulesAdministrationV5;
const hierarchyEditor = window.CasaModulesHierarchyEditor;
const legacyStageRepair = window.CasaModulesLegacyStageRepair;
const hierarchyDefaults = window.CASA_EM_MODULOS_HIERARCHY_DEFAULTS;
const uiCopy = window.CASA_UI_COPY;
const initialStateCopy = uiCopy.admin.initialState;
const finishAvailabilityCopy = uiCopy.admin.finishes;
const stageAvailabilityCopy = uiCopy.admin.stages;
const objectAssetsCopy = uiCopy.admin.objectAssets;
const objectContentFieldCopy = uiCopy.admin.objectContentFields;
const materialAvailabilityCopy = uiCopy.admin.materials;
const paginationCopy = uiCopy.admin.pagination;
const hierarchyEditorCopy = uiCopy.admin.hierarchyEditor;
const rulesCopy = uiCopy.admin.rules, nominalDimensionsCopy = uiCopy.admin.nominalDimensions;
const authenticationCopy = uiCopy.admin.authentication;
const publicationCopy = uiCopy.admin.publication;
const adminShellCopy = uiCopy.admin.shell;
const adminLoadCopy = uiCopy.admin.loadState;
const viewerBasePricePublicationCopy = uiCopy.admin.pricing.viewerBasePricePublication;
const pricingEditorCopy = uiCopy.admin.pricing.editor;
let catalogPricing = null;
const adminBootstrapSession = createAdminBootstrapSession();
let adminViewRun = 0;
const byId = (id) => document.getElementById(id);
// Replace placeholders in one pass so authored names remain literal, including
// dollar sequences and text that resembles another placeholder.
function formatAdminCopy(template, values) {
  return template.replace(/\{([A-Za-z]+)\}/g, (match, key) =>
    Object.hasOwn(values, key) ? String(values[key]) : match);
}
byId("revisionLabel").textContent = adminLoadCopy.revisionPending;

function setAdminRevisionLabel(revision) {
  byId("revisionLabel").textContent = adminLoadCopy.revisionLabel.replace("{revision}", String(revision || 1));
}
const loginPanel = byId("loginPanel");
const deniedPanel = byId("deniedPanel");
const adminServiceError = byId("adminServiceError");
const editorPanel = byId("editorPanel");
const loginForm = byId("loginForm");
const loginMessage = byId("loginMessage");
const passwordActionForm = byId("passwordActionForm");
const stagesList = byId("stagesList");
const objectsList = byId("objectsList");
const finishesList = byId("finishesList");
const pricingList = byId("pricingList");
const objectAssetsList = byId("objectAssetsList");
const materialsList = byId("materialsList");
const materialGroupsList = byId("materialGroupsList");
const dependenciesList = byId("dependenciesList");
const eventsList = byId("eventsList");
const saveButton = byId("saveButton");
const persistHandlesButton = byId("persistHandlesButton");
const saveMessage = byId("saveMessage");

let configurationRecoveryPanel = null;
function clearConfigurationRecovery() {
  configurationRecoveryPanel?.remove();
  configurationRecoveryPanel = null;
}

// A comparison only prepares a local draft. Publishing still requires the
// ordinary validation, revision check and explicit Publish action.
function offerConfigurationRecovery() {
  clearConfigurationRecovery();
  if (publishedSource?.schemaVersion !== hierarchyCore.SCHEMA) return;
  const panel = document.createElement("div");
  panel.className = "editor-card";
  configurationRecoveryPanel = panel;
  saveMessage.after(panel);
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const button = (label, action) => {
    const element = document.createElement("button");
    element.type = "button";
    element.className = "button button--secondary";
    element.textContent = label;
    element.addEventListener("click", action);
    return element;
  };
  const compare = button("Comparar com a publicação atual", async () => {
    if (!configurationRecoveryPanel || editorPublicationState || !model || !publishedSource) return;
    if (!validatePricingInputs()) return;
    if (!lockEditorForPublication()) return;
    const lock = editorPublicationState;
    const localSnapshot = JSON.stringify(model);
    status.textContent = "Comparando a publicação…";
    apply.hidden = true;
    let proposal = null;
    try {
      const response = await fetch("/api/configuration", { credentials: "same-origin", cache: "no-store" });
      if (!isCurrentPublication(lock)) return;
      if (!response.ok) throw new Error("read_failed");
      const source = await response.json();
      if (!isCurrentPublication(lock)) return;
      if (source?.schemaVersion !== hierarchyCore.SCHEMA || hierarchyErrors(source).length) throw new Error("invalid_schema");
      const base = baselineHierarchyFor(publishedSource);
      const remote = baselineHierarchyFor(source);
      const result = recoverConfigurationDraft(base, model, remote);
      if (!result.ok) {
        status.textContent = "Há alterações sobrepostas ou uma revisão incompatível. O rascunho foi preservado. Revise manualmente antes de recarregar.";
        return;
      }
      if (hierarchyErrors(result.candidate).length) {
        status.textContent = "A combinação não passou na validação. O rascunho foi preservado.";
        return;
      }
      proposal = { source, remote, candidate: result.candidate };
      status.textContent = "A combinação é válida. Aplicá-la ao rascunho não publica alterações. Revise a configuração antes de publicar.";
      apply.hidden = false;
      apply.onclick = () => {
        if (editorPublicationState || !proposal || !configurationRecoveryPanel) return;
        if (!validatePricingInputs() || JSON.stringify(model) !== localSnapshot) {
          status.textContent = "O rascunho mudou. Compare novamente antes de aplicar.";
          apply.hidden = true;
          compare.focus();
          return;
        }
        publishedSource = structuredClone(proposal.source);
        model = structuredClone(proposal.candidate);
        pricingList.replaceChildren();
        renderAdminTabs();
        markAdminDraftBaseline(proposal.remote, () => model);
        setAdminRevisionLabel(model.revision);
        refreshHandlesRepairState();
        clearConfigurationRecovery();
        setMessage(saveMessage, "Rascunho recuperado. Revise antes de publicar.", "success");
        saveButton.focus();
      };
    } catch {
      if (isCurrentPublication(lock)) status.textContent = "Não foi possível comparar. O rascunho foi preservado.";
    } finally {
      unlockEditorAfterPublication(lock);
    }
  });
  const apply = button("Aplicar ao rascunho", () => {});
  apply.hidden = true;
  panel.append(status, compare, apply);
  status.textContent = "A publicação mudou. Você pode comparar sem descartar o rascunho.";
  compare.focus();
}
let model = null;
let publishedSource = null;
let inviteToken = null;
let recoveryToken = null;
let selectedObjectIndex = 0;
let selectedObjectTab = "content";
let materialPageIndex = 0;
let materialTargetPageIndex = 0;
let finishAvailabilityPage = 0;
let materialAvailabilityPage = 0;
let selectedMaterialTarget = "fronts-all";
const MATERIALS_PER_PAGE = 4;

document.querySelectorAll("[data-admin-auth-copy]").forEach((element) => {
  const key = element.dataset.adminAuthCopy;
  if (typeof authenticationCopy[key] === "string") element.textContent = authenticationCopy[key];
});

function adminShellCopyValue(path) {
  const root = path.startsWith("brand.") || path.startsWith("navigation.") ? uiCopy : adminShellCopy;
  return path.split(".").reduce((value, key) => value?.[key], root);
}

document.querySelectorAll("[data-admin-shell-copy]").forEach((element) => {
  const value = adminShellCopyValue(element.dataset.adminShellCopy);
  if (typeof value === "string") element.textContent = value;
});

document.querySelectorAll("[data-admin-shell-aria-label]").forEach((element) => {
  const value = adminShellCopyValue(element.dataset.adminShellAriaLabel);
  if (typeof value === "string") element.setAttribute("aria-label", value);
});

document.querySelectorAll("[data-admin-shell-alt]").forEach((element) => {
  const value = adminShellCopyValue(element.dataset.adminShellAlt);
  if (typeof value === "string") element.setAttribute("alt", value);
});

document.querySelectorAll("[data-admin-materials-copy]").forEach((element) => {
  const value = element.dataset.adminMaterialsCopy.split(".").reduce((current, key) => current?.[key], materialAvailabilityCopy.librarySection);
  if (typeof value === "string") element.textContent = value;
});

document.querySelectorAll("[data-admin-publication-copy]").forEach((element) => {
  const value = element.dataset.adminPublicationCopy.split(".").reduce((current, key) => current?.[key], publicationCopy);
  if (typeof value === "string") element.textContent = value;
});


function configuredHierarchyItemLabel(itemId) {
  for (const stage of Object.values(hierarchyDefaults?.stages || {})) {
    for (const group of stage.groups || []) {
      for (const section of group.sections || []) {
        if ((section.itemIds || []).includes(itemId)) return section.label || itemId;
      }
    }
  }
  if (hierarchyDefaults?.customStage?.section?.itemIds?.includes?.(itemId)) {
    return hierarchyDefaults.customStage.section.label || itemId;
  }
  return null;
}

const pricingRoles = [
  "itemBase",
  "handleChoiceTotal",
  "frontFinishAdjustment",
  "localAdjustment",
  "globalAdjustment"
];

const pricingTypeLabels = pricingEditorCopy.typeLabels;
const pricingBasisLabels = pricingEditorCopy.basisLabels;

function setMessage(element, message, kind = "", blocking = false) {
  syncAdminFeedbackPriority(element, blocking);
  element.textContent = message;
  repeatAdminMessage(element, message, kind, blocking);
}
function syncPasswordReveal(button) {
  const input = byId(button.dataset.passwordReveal);
  if (!input) return;
  const revealed = input.type === "text";
  const label = revealed ? authenticationCopy.hidePassword : authenticationCopy.showPassword;
  button.setAttribute("aria-pressed", String(revealed));
  button.setAttribute("aria-label", label);
  button.title = label;
  button.textContent = revealed ? authenticationCopy.hidePasswordAction : authenticationCopy.showPasswordAction;
}

document.querySelectorAll("[data-password-reveal]").forEach((button) => {
  syncPasswordReveal(button);
  button.addEventListener("click", () => {
    const input = byId(button.dataset.passwordReveal);
    if (!input) return;
    input.type = input.type === "password" ? "text" : "password";
    syncPasswordReveal(button);
  });
});

function isAdmin(user) {
  const roles = [...(user?.roles || []), ...(user?.app_metadata?.roles || [])];
  return roles.includes("admin");
}

function canManageAccess(user) {
  const roles = [...(user?.roles || []), ...(user?.app_metadata?.roles || [])];
  return Boolean(user?.id && roles.some((role) => role === "admin" || role === "staff"));
}

function getItemOptions(stageId) {
  const stage = model.stages.find((item) => item.id === stageId);
  const kind = stage?.kind || stage?.id;
  const registry = configurationCore.itemRegistry(catalog);
  return [...registry].filter(([id, type]) =>
    capabilityCore.stageAllowsItem(kind, id, type, catalog)
  ).map(([id]) => {
    const module = catalog.modules.find((item) => item.entityId === id);
    const entry = [...catalog.accessories, ...catalog.services].find((item) => item.entityId === id || item.id === id);
    return {
      id,
      label: module
        ? `${module.referenceLabel} · ${model.objects[id]?.title || module.title}`
        : model.objects[id]?.title || entry?.title || configuredHierarchyItemLabel(id) || id
    };
  });
}

function stageItemIds(stage) {
  return hierarchyEditor.itemIds(stage);
}

function itemBehavior(itemId) {
  const kind = configurationCore.itemRegistry(catalog).get(itemId);
  return capabilityCore.behaviorForKind(kind);
}

function sectionBehavior(section) {
  return section?.behavior || itemBehavior(section?.itemIds?.[0]);
}

function itemLabel(stageId, itemId) {
  return getItemOptions(stageId).find((item) => item.id === itemId)?.label
    || model.objects[itemId]?.title
    || configuredHierarchyItemLabel(itemId)
    || itemId;
}

function hierarchyErrors(candidate) {
  return hierarchyCore.validate(candidate, configurationCore, catalog, priceBook, scene);
}

function commitHierarchy(candidate, successMessage = "") {
  if (candidate === model) return false;
  const errors = hierarchyErrors(hierarchyStructureValidationCandidate(candidate));
  if (errors.length) {
    setMessage(saveMessage, publicationCopy.compatiblePayloadRejected, "error", true);
    return false;
  }
  const restoreControl = rememberHierarchyControl(); model = candidate;
  if (successMessage) setMessage(saveMessage, successMessage, "success");
  renderStages(); restoreControl();
  return true;
}

function defaultEmptyPlacement(stage, itemId) {
  const behavior = hierarchyCore.defaultSectionBehavior(stage, itemId, configurationCore, catalog, hierarchyDefaults) || itemBehavior(itemId);
  const sectionLabel = itemLabel(stage.id, itemId);
  return {
    groupId: hierarchyEditor.uniqueId(new Set(), `${stage.id}-group`, "group"),
    groupLabel: stage.label || "Grupo",
    sectionId: hierarchyEditor.uniqueId(new Set(), `${stage.id}-items`, "items"),
    sectionLabel,
    behavior,
    component: presentationCore.componentForBehavior(behavior),
    columnSpan: 2
  };
}

function compatibleDestinationOptions(itemId) {
  const options = [];
  model.stages.forEach((stage) => {
    if (!getItemOptions(stage.id).some((item) => item.id === itemId)) return;
    const behavior = hierarchyCore.defaultSectionBehavior(stage, itemId, configurationCore, catalog, hierarchyDefaults) || itemBehavior(itemId);
    if (!stage.groups.length) {
      options.push({
        value: `${stage.id}||`,
        label: `${stage.label} · ${hierarchyEditorCopy.emptyStageDestination}`
      });
      return;
    }
    stage.groups.forEach((group) => group.sections.forEach((section) => {
      if (sectionBehavior(section) !== behavior) return;
      options.push({
        value: `${stage.id}|${group.id}|${section.id}`,
        label: `${stage.label} › ${group.label} › ${section.label}`
      });
    }));
  });
  return options;
}

function placeItemAtTarget(itemId, targetValue) {
  const [stageId, groupId, sectionId] = targetValue.split("|");
  const stage = model.stages.find((entry) => entry.id === stageId);
  if (!stage) return;
  let candidate;
  if (!groupId || !sectionId) {
    candidate = hierarchyEditor.placeItemInEmptyStage(model, itemId, stageId, defaultEmptyPlacement(stage, itemId));
  } else {
    candidate = hierarchyEditor.moveItem(model, itemId, { stageId, groupId, sectionId });
  }
  commitHierarchy(candidate);
}

function appendInitialStateControl(option, itemId, item) {
  const kind = configurationCore.itemRegistry(catalog).get(itemId);
  if (["module", "object"].includes(kind)) {
    const initial = document.createElement("input");
    initial.type = "checkbox";
    initial.checked = Boolean(model.initialState.entities[itemId]);
    initial.dataset.initialConfiguratorEntity = itemId;
    initial.setAttribute("aria-label", formatAdminCopy(initialStateCopy.entityVisibilityAriaLabel, { item: item.label }));
    const label = document.createElement("label");
    label.className = "initial-state-option";
    label.append(initial, document.createTextNode(initialStateCopy.entityVisibility));
    option.append(label);
    if (kind === "module") {
      const viewer = document.createElement("input");
      viewer.type = "checkbox";
      viewer.checked = Boolean(model.initialState.viewerEntities[itemId]);
      viewer.dataset.initialViewerEntity = itemId;
      viewer.setAttribute("aria-label", formatAdminCopy(initialStateCopy.viewerVisibilityAriaLabel, { item: item.label }));
      const viewerLabel = document.createElement("label");
      viewerLabel.className = "initial-state-option";
      viewerLabel.append(viewer, document.createTextNode(initialStateCopy.viewerVisibility));
      option.append(viewerLabel);
      appendNominalDimensionControls(option, itemId, item.label);
    }
  } else if (kind === "service") {
    const initial = document.createElement("input");
    initial.type = "checkbox";
    initial.checked = model.initialState.services.includes(itemId);
    initial.dataset.initialService = itemId;
    initial.setAttribute("aria-label", formatAdminCopy(initialStateCopy.serviceActiveAriaLabel, { item: item.label }));
    const label = document.createElement("label");
    label.className = "initial-state-option";
    label.append(initial, document.createTextNode(initialStateCopy.serviceActive));
    option.append(label);
  }
}

function appendNominalDimensionControls(option, itemId, label) {
  const dimensions = model.moduleDimensions[itemId];
  if (!dimensions) return;
  const fieldset = document.createElement("fieldset");
  fieldset.className = "module-nominal-dimensions";
  const legend = document.createElement("legend");
  legend.textContent = nominalDimensionsCopy.legend;
  fieldset.append(legend);
  const note = document.createElement("small");
  note.className = "module-nominal-dimensions__note";
  note.textContent = nominalDimensionsCopy.note;
  fieldset.append(note);
  const axes = Object.entries(nominalDimensionsCopy.axisLabels);
  axes.forEach(([axis, axisLabel]) => {
    const fieldLabel = document.createElement("label");
    fieldLabel.className = "module-nominal-dimensions__field";
    fieldLabel.append(document.createTextNode(axisLabel));
    const input = document.createElement("input");
    input.type = "number";
    input.min = "1";
    input.max = "5000";
    input.step = "0.1";
    input.value = String(dimensions[axis]);
    input.dataset.moduleDimension = itemId;
    input.dataset.dimensionAxis = axis;
    input.setAttribute("aria-label", formatAdminCopy(nominalDimensionsCopy.axisAriaLabel, { module: label, axis: axisLabel }));
    fieldLabel.append(input);
    fieldset.append(fieldLabel);
  });
  option.append(fieldset);
}

function makeOrderButtons(upData, downData, index, length, label) {
  const controls = document.createElement("div");
  controls.className = "hierarchy-order";
  const up = document.createElement("button");
  up.type = "button";
  up.textContent = "↑";
  up.title = hierarchyEditorCopy.moveUpAriaLabel.replace("{item}", () => label);
  up.setAttribute("aria-label", up.title);
  up.disabled = index === 0;
  Object.entries(upData).forEach(([key, value]) => { up.dataset[key] = value; });
  const down = document.createElement("button");
  down.type = "button";
  down.textContent = "↓";
  down.title = hierarchyEditorCopy.moveDownAriaLabel.replace("{item}", () => label);
  down.setAttribute("aria-label", down.title);
  down.disabled = index === length - 1;
  Object.entries(downData).forEach(([key, value]) => { down.dataset[key] = value; });
  controls.append(up, down);
  return controls;
}

function hierarchyChoiceOptions(itemId) {
  const kind = configurationCore.itemRegistry(catalog).get(itemId);
  const source = capabilityCore.itemCapabilities(itemId, kind, catalog).optionSource;
  if (!source) return [];

  if (source === "handles") {
    const available = new Set(model.materialGroups.find((entry) => entry.id === itemId)?.materialIds || []);
    return catalog.options.handles.map((handle) => {
      const product = model.handleProducts.find((entry) => entry.priceEntryId === handle.id || entry.id === handle.id);
      const alwaysAvailable = handle.id === "none" || handle.isAbsence;
      return {
        id: handle.id,
        label: handle.label,
        available: alwaysAvailable || Boolean(product && available.has(product.id))
      };
    });
  }

  if (source === "finishes") {
    const group = model.materialGroups.find((entry) => entry.id === itemId);
    const allowed = new Set(group?.materialIds || []);
    return catalog.options.finishes.map((finish) => {
      const settings = model.finishes.find((entry) => entry.id === finish.id);
      return {
        id: finish.id,
        label: finish.publicLabel || finish.label || finish.id,
        available: allowed.has(finish.id) && Boolean(settings?.enabled) && settings?.scope === "global"
      };
    });
  }

  if (source === "stonePackages") {
    const group = model.materialGroups.find((entry) => entry.id === itemId);
    const allowed = new Set(group?.materialIds || []);
    return catalog.options.stonePackages.map((stone) => ({
      id: stone.id,
      label: stone.label,
      available: !group || allowed.has(stone.id)
    }));
  }

  return [];
}

function appendHierarchyChoiceOptions(container, itemId) {
  const choices = hierarchyChoiceOptions(itemId);
  if (!choices.length) return;

  const details = document.createElement("details");
  details.className = "hierarchy-choice-options";
  details.dataset.hierarchyChoiceList = itemId;
  const kind = configurationCore.itemRegistry(catalog).get(itemId);
  details.open = capabilityCore.itemCapabilities(itemId, kind, catalog).optionsOpenByDefault;

  const summary = document.createElement("summary");
  const availableCount = choices.filter((choice) => choice.available).length;
  summary.textContent = hierarchyEditorCopy.choiceOptionsSummary.replace("{count}", String(availableCount));

  const note = document.createElement("p");
  note.className = "admin-note hierarchy-choice-options__note";
  note.textContent = hierarchyEditorCopy.choiceOptionsNote;

  const list = document.createElement("div");
  list.className = "hierarchy-choice-options__list";
  choices.forEach((choice) => {
    const row = document.createElement("div");
    row.className = "hierarchy-choice-option";
    row.dataset.hierarchyChoiceOption = choice.id;
    row.dataset.available = String(choice.available);

    const label = document.createElement("span");
    label.textContent = choice.label;

    const status = document.createElement("small");
    status.textContent = choice.available ? hierarchyEditorCopy.choiceAvailable : hierarchyEditorCopy.choiceUnavailable;
    row.append(label, status);
    list.append(row);
  });

  details.append(summary, note, list);
  container.append(details);
}

function renderItem(stage, group, section, itemId, itemIndex) {
  const item = { id: itemId, label: itemLabel(stage.id, itemId) };
  const option = document.createElement("article");
  option.className = "hierarchy-item";
  option.dataset.hierarchyItem = itemId;

  const heading = document.createElement("div");
  heading.className = "hierarchy-item__heading";
  const label = document.createElement("strong");
  label.textContent = item.label;
  const order = makeOrderButtons(
    { moveHierarchyItem: `${itemId}:-1` },
    { moveHierarchyItem: `${itemId}:1` },
    itemIndex,
    section.itemIds.length,
    item.label
  );
  heading.append(label, order);
  option.append(heading);

  appendInitialStateControl(option, itemId, item);
  appendHierarchyChoiceOptions(option, itemId);

  const moveLabel = document.createElement("label");
  moveLabel.className = "hierarchy-move";
  moveLabel.append(document.createTextNode(hierarchyEditorCopy.moveItemLabel));
  const move = document.createElement("select");
  move.dataset.moveHierarchyItemTarget = itemId;
  const current = `${stage.id}|${group.id}|${section.id}`;
  compatibleDestinationOptions(itemId).forEach((destination) => {
    const choice = document.createElement("option");
    choice.value = destination.value;
    choice.textContent = destination.label;
    choice.selected = destination.value === current;
    move.append(choice);
  });
  moveLabel.append(move);
  option.append(moveLabel);

  const actions = document.createElement("div");
  actions.className = "hierarchy-item__actions";
  if (section.itemIds.length > 1) {
    const split = document.createElement("button");
    split.type = "button";
    split.className = "button button--secondary button--compact";
    split.textContent = hierarchyEditorCopy.newSection;
    split.dataset.splitHierarchyItem = itemId;
    split.dataset.stageId = stage.id;
    split.dataset.groupId = group.id;
    split.dataset.sectionId = section.id;
    actions.append(split);
  }
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "button button--secondary button--compact";
  remove.textContent = hierarchyEditorCopy.removeItem;
  remove.dataset.removeHierarchyItem = itemId;
  actions.append(remove);
  option.append(actions);
  return option;
}

function renderSection(stage, group, section, sectionIndex) {
  const card = document.createElement("section");
  card.className = "hierarchy-section";
  card.dataset.hierarchySection = section.id;

  const header = document.createElement("div");
  header.className = "hierarchy-section__header";
  const name = document.createElement("label");
  name.className = "hierarchy-name";
  name.append(document.createTextNode(hierarchyEditorCopy.sectionName));
  const input = document.createElement("input");
  input.type = "text";
  input.value = section.label;
  input.maxLength = 40;
  input.dataset.sectionLabel = `${stage.id}|${group.id}|${section.id}`;
  name.append(input);

  const presentation = document.createElement("label");
  presentation.className = "hierarchy-field";
  presentation.append(document.createTextNode(hierarchyEditorCopy.componentLabel));
  const select = document.createElement("select");
  select.dataset.sectionComponent = `${stage.id}|${group.id}|${section.id}`;
  hierarchyCore.COMPONENTS.filter((value) => presentationCore.componentSupportsBehavior(value, section.behavior)).forEach((value) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    option.selected = value === section.component;
    select.append(option);
  });
  presentation.append(select);

  const order = makeOrderButtons(
    { moveHierarchySection: `${stage.id}|${group.id}|${section.id}|-1` },
    { moveHierarchySection: `${stage.id}|${group.id}|${section.id}|1` },
    sectionIndex,
    group.sections.length,
    section.label
  );
  header.append(name, presentation, order);
  card.append(header);

  if (stage.groups.length > 1) {
    const moveGroupLabel = document.createElement("label");
    moveGroupLabel.className = "hierarchy-move";
    moveGroupLabel.append(document.createTextNode(hierarchyEditorCopy.moveSectionToGroup));
    const moveGroup = document.createElement("select");
    moveGroup.dataset.moveSectionGroup = `${stage.id}|${group.id}|${section.id}`;
    stage.groups.forEach((candidate) => {
      const option = document.createElement("option");
      option.value = candidate.id;
      option.textContent = candidate.label;
      option.selected = candidate.id === group.id;
      moveGroup.append(option);
    });
    moveGroupLabel.append(moveGroup);
    card.append(moveGroupLabel);
  }

  const items = document.createElement("div");
  items.className = "hierarchy-items";
  section.itemIds.forEach((itemId, index) => items.append(renderItem(stage, group, section, itemId, index)));
  card.append(items);

  const actions = document.createElement("div");
  actions.className = "hierarchy-section__actions";
  if (group.sections.length > 1) {
    const split = document.createElement("button");
    split.type = "button";
    split.className = "button button--secondary button--compact";
    split.textContent = hierarchyEditorCopy.moveSectionToNewGroup;
    split.dataset.splitHierarchySection = `${stage.id}|${group.id}|${section.id}`;
    actions.append(split);

    const merge = document.createElement("button");
    merge.type = "button";
    merge.className = "button button--secondary button--compact";
    merge.textContent = hierarchyEditorCopy.mergeSection;
    merge.dataset.mergeHierarchySection = `${stage.id}|${group.id}|${section.id}|${sectionIndex === 0 ? "next" : "previous"}`;
    actions.append(merge);
  }
  card.append(actions);
  return card;
}

function renderGroup(stage, group, groupIndex) {
  const card = document.createElement("section");
  card.className = "hierarchy-group";
  card.dataset.hierarchyGroup = group.id;

  const header = document.createElement("div");
  header.className = "hierarchy-group__header";
  const name = document.createElement("label");
  name.className = "hierarchy-name";
  name.append(document.createTextNode(hierarchyEditorCopy.groupName));
  const input = document.createElement("input");
  input.type = "text";
  input.value = group.label;
  input.maxLength = 40;
  input.dataset.groupLabel = `${stage.id}|${group.id}`;
  name.append(input);

  const span = document.createElement("label");
  span.className = "hierarchy-field";
  span.append(document.createTextNode(hierarchyEditorCopy.groupWidth));
  const select = document.createElement("select");
  select.dataset.groupSpan = `${stage.id}|${group.id}`;
  hierarchyCore.COLUMN_SPANS.forEach((value) => {
    const option = document.createElement("option");
    option.value = String(value);
    option.textContent = value === 2 ? hierarchyEditorCopy.groupColumnOptions.two : hierarchyEditorCopy.groupColumnOptions.one;
    option.selected = value === group.columnSpan;
    select.append(option);
  });
  span.append(select);

  const order = makeOrderButtons(
    { moveHierarchyGroup: `${stage.id}|${group.id}|-1` },
    { moveHierarchyGroup: `${stage.id}|${group.id}|1` },
    groupIndex,
    stage.groups.length,
    group.label
  );
  header.append(name, span, order);
  card.append(header);

  const sections = document.createElement("div");
  sections.className = "hierarchy-sections";
  group.sections.forEach((section, index) => sections.append(renderSection(stage, group, section, index)));
  card.append(sections);

  if (stage.groups.length > 1) {
    const merge = document.createElement("button");
    merge.type = "button";
    merge.className = "button button--secondary button--compact hierarchy-group__merge";
    merge.textContent = hierarchyEditorCopy.mergeGroup;
    merge.dataset.mergeHierarchyGroup = `${stage.id}|${group.id}|${groupIndex === 0 ? "next" : "previous"}`;
    card.append(merge);
  }
  return card;
}

function renderStages() {
  byId("stagePanelNote").textContent = hierarchyEditorCopy.stagePanelNote;
  stagesList.replaceChildren();
  const assigned = new Set(model.stages.flatMap(stageItemIds));
  const availableById = new Map();
  model.stages.forEach((stage) => getItemOptions(stage.id).forEach((item) => {
    if (!assigned.has(item.id)) {
      const entry = availableById.get(item.id) || { ...item, stageIds: [] };
      entry.stageIds.push(stage.id);
      availableById.set(item.id, entry);
    }
  }));

  const availableItems = document.createElement("section");
  availableItems.className = "stage-unassigned";
  availableItems.setAttribute("aria-label", hierarchyEditorCopy.availableItemsAriaLabel);
  const availableHeading = document.createElement("h2");
  availableHeading.textContent = hierarchyEditorCopy.availableItemsHeading;
  const availableHint = document.createElement("p");
  availableHint.className = "admin-note";
  availableHint.textContent = hierarchyEditorCopy.availableItemsHint;
  const availableGrid = document.createElement("div");
  availableGrid.className = "stage-unassigned__items";

  availableById.forEach((item) => {
    const chip = document.createElement("article");
    chip.className = "stage-pool-item hierarchy-pool-item";
    const title = document.createElement("strong");
    title.textContent = item.label;
    const select = document.createElement("select");
    select.dataset.placeHierarchyItemTarget = item.id;
    compatibleDestinationOptions(item.id).forEach((destination) => {
      const option = document.createElement("option");
      option.value = destination.value;
      option.textContent = destination.label;
      select.append(option);
    });
    const add = document.createElement("button");
    add.type = "button";
    add.className = "button button--secondary button--compact";
    add.textContent = hierarchyEditorCopy.addItem;
    add.dataset.placeHierarchyItem = item.id;
    add.disabled = !select.options.length;
    chip.append(title, select, add);
    availableGrid.append(chip);
  });
  if (!availableById.size) {
    const empty = document.createElement("span");
    empty.className = "admin-note";
    empty.textContent = hierarchyEditorCopy.allItemsPlaced;
    availableGrid.append(empty);
  }
  availableItems.append(availableHeading, availableHint, availableGrid);
  stagesList.append(availableItems);

  model.stages.forEach((stage, index) => {
    const card = document.createElement("article");
    card.className = "stage-card";
    card.dataset.hierarchyStage = stage.id;

    const top = document.createElement("div");
    top.className = "stage-card__top";
    const number = document.createElement("span");
    number.className = "stage-card__number";
    number.textContent = String(index + 1).padStart(2, "0");

    const nameLabel = document.createElement("label");
    nameLabel.className = "stage-name";
    nameLabel.append(document.createTextNode(hierarchyEditorCopy.stageNameLabel));
    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.maxLength = 40;
    nameInput.value = stage.label;
    nameInput.dataset.stageLabel = stage.id;
    nameInput.setAttribute("aria-label", hierarchyEditorCopy.stageNameAriaLabel.replace("{stage}", () => stage.label));
    nameLabel.append(nameInput);

    const order = makeOrderButtons(
      { moveStage: `${stage.id}:-1` },
      { moveStage: `${stage.id}:1` },
      index,
      model.stages.length,
      stage.label
    );

    const actions = document.createElement("div");
    actions.className = "stage-card__actions";
    const isRequiredStage = ["modules", "summary"].includes(stage.kind || stage.id);
    const hasStageItems = stageItemIds(stage).length > 0;
    const disabledReason = isRequiredStage
      ? stageAvailabilityCopy.requiredAvailabilityPolicy
      : !hasStageItems
        ? stageAvailabilityCopy.emptyAvailabilityPolicy
        : "";
    const disabledReasonId = `stage-policy-${stage.id}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "button button--secondary";
    remove.textContent = hierarchyEditorCopy.removeStage;
    remove.dataset.removeStage = stage.id;
    remove.disabled = isRequiredStage;
    if (remove.disabled && disabledReason) remove.setAttribute("aria-describedby", disabledReasonId);
    actions.append(remove);

    const enabledLabel = document.createElement("label");
    enabledLabel.className = "switch";
    const enabledInput = document.createElement("input");
    enabledInput.type = "checkbox";
    enabledInput.checked = stage.enabled;
    enabledInput.dataset.stageEnabled = stage.id;
    enabledInput.disabled = isRequiredStage || !hasStageItems;
    enabledInput.setAttribute("aria-label", formatAdminCopy(stageAvailabilityCopy.availabilityAriaLabel, { stage: stage.label }));
    if (enabledInput.disabled && disabledReason) enabledInput.setAttribute("aria-describedby", disabledReasonId);
    enabledLabel.append(enabledInput, document.createTextNode(
      stage.enabled ? stageAvailabilityCopy.availabilityActive : stageAvailabilityCopy.availabilityInactive
    ));
    top.append(number, nameLabel, order, actions, enabledLabel);
    card.append(top);
    if (disabledReason) {
      const policyNote = document.createElement("p");
      policyNote.className = "admin-note stage-card__policy-note";
      policyNote.id = disabledReasonId;
      policyNote.textContent = disabledReason;
      card.append(policyNote);
    }

    const hierarchy = document.createElement("div");
    hierarchy.className = "stage-hierarchy";
    if (stage.groups.length) {
      stage.groups.forEach((group, groupIndex) => hierarchy.append(renderGroup(stage, group, groupIndex)));
    } else {
      const empty = document.createElement("p");
      empty.className = "stage-drop-hint";
      empty.textContent = hierarchyEditorCopy.emptyStageHint;
      hierarchy.append(empty);
    }
    card.append(hierarchy);
    stagesList.append(card);
  });

  const stageKindInput = byId("stageKindInput");
  stageKindInput.setAttribute("aria-label", hierarchyEditorCopy.newStageTypeLabel);
  [...stageKindInput.options].forEach((option) => {
    option.textContent = hierarchyEditorCopy.newStageTypes[option.value] || option.textContent;
    option.disabled = option.value !== "custom" && model.stages.some((stage) => (stage.kind || stage.id) === option.value);
  });
  byId("addStageButton").textContent = hierarchyEditorCopy.addStage;
}

function makeField(labelText, value, name, multiline = false) {
  const label = document.createElement("label");
  label.className = "data-field";
  label.append(document.createTextNode(labelText));
  const input = document.createElement(multiline ? "textarea" : "input");
  if (!multiline) input.type = "text";
  input.value = multiline ? (value || []).join("\n") : value || "";
  input.dataset[name] = "true";
  if (multiline) input.rows = 3;
  label.append(input);
  return label;
}

function catalogObjects() {
  return [
    ...catalog.modules.map((item) => ({ id: item.entityId, label: `${item.referenceLabel} · ${item.title}` })),
    ...catalog.accessories.map((item) => ({ id: item.entityId, label: item.title })),
    ...catalog.services.map((item) => ({ id: item.id, label: item.title })),
    ...catalog.options.handles.map((item) => ({ id: item.id, label: `${adminShellCopy.objectSelectorPrefixes.handle} · ${item.label}` })),
    ...catalog.options.stonePackages.map((item) => ({ id: item.id, label: `${adminShellCopy.objectSelectorPrefixes.stone} · ${item.label}` }))
  ];
}

function assetChoices(field) {
  const values = new Set();
  scene.entities.forEach((entity) => {
    if (field === "imageAsset" && entity.asset) values.add(entity.asset);
    if (field === "maskAsset") {
      if (entity.maskAsset) values.add(entity.maskAsset);
      (entity.finishMaskVariants || []).forEach((variant) => { if (variant.maskAsset) values.add(variant.maskAsset); });
    }
  });
  return [...values].sort();
}

function renderObjectSelector() {
  const options = catalogObjects();
  const selector = byId("objectSelector");
  selector.replaceChildren();
  options.forEach((item, index) => {
    const option = document.createElement("option"); option.value = String(index); option.textContent = item.label; selector.append(option);
  });
  selectedObjectIndex = Math.max(0, Math.min(selectedObjectIndex, options.length - 1));
  selector.value = String(selectedObjectIndex);
  byId("objectPrevious").disabled = selectedObjectIndex === 0;
  byId("objectNext").disabled = selectedObjectIndex >= options.length - 1;
}

function renderObjects() {
  objectsList.replaceChildren();
  renderObjectSelector();
  const { id, label } = catalogObjects()[selectedObjectIndex];
  const data = model.objects[id];
  const card = document.createElement("article");
  card.className = "editor-card object-editor-card";
  const heading = document.createElement("h2"); heading.textContent = label;
  card.append(heading,
    makeField(objectContentFieldCopy.publicName, data.title, "objectTitle"),
    makeField(objectContentFieldCopy.description, data.description, "objectDescription"),
    makeField(objectContentFieldCopy.benefitsPerLine, data.benefits, "objectBenefits", true),
    makeField(objectContentFieldCopy.componentsPerLine, data.components, "objectComponents", true),
    makeField(objectContentFieldCopy.requirementsPerLine, data.requirements, "objectRequirements", true));
  const handleProduct = model.handleProducts.find((item) => item.priceEntryId === id);
  if (handleProduct) {
    const section = document.createElement("section"); section.className = "handle-colors";
    const title = document.createElement("h3"); title.textContent = materialAvailabilityCopy.handleMaterialsHeading;
    const note = document.createElement("p"); note.className = "admin-note";
    note.textContent = handleProduct.materialIds.map((materialId) => model.materials.find((item) => item.id === materialId)?.label).filter(Boolean).join(" · ") || materialAvailabilityCopy.handleMaterialsEmptyState;
    section.append(title, note); card.append(section);
  }
  card.dataset.objectId = id;
  objectsList.append(card);
  renderObjectAssets(id, label);
}

function renderObjectAssets(id, label) {
  objectAssetsList.replaceChildren();
  const assets = model.objectAssets[id] || { imageAsset: "", detailImageAsset: "", maskAsset: "" };
  const card = document.createElement("article"); card.className = "editor-card"; card.dataset.assetObjectId = id;
  const heading = document.createElement("h2"); heading.textContent = formatAdminCopy(objectAssetsCopy.heading, { item: label });
  card.append(heading);
  const hasSceneEntity = scene.entities.some((entity) => entity.id === id);
  const noteId = `object-asset-policy-${id}`;
  [["imageAsset", "sceneImage", assetChoices("imageAsset")], ["detailImageAsset", "detailImage", assetChoices("imageAsset")], ["maskAsset", "finishMask", assetChoices("maskAsset")]].forEach(([field, copyKey, choices]) => {
    const title = objectAssetsCopy.fields[copyKey]; const fieldNode = document.createElement("div"); fieldNode.className = "data-field";
    const controlId = `object-asset-${id}-${field}`; const labelNode = document.createElement("label"); labelNode.htmlFor = controlId; labelNode.textContent = title; fieldNode.append(labelNode);
    const select = document.createElement("select"); select.id = controlId; select.dataset.objectAsset = field;
    const empty = document.createElement("option"); empty.value = ""; empty.textContent = objectAssetsCopy.defaultSelection; select.append(empty);
    choices.forEach((path) => { const option = document.createElement("option"); option.value = path; option.textContent = path; select.append(option); });
    select.value = assets[field] || ""; select.disabled = !hasSceneEntity;
    if (select.disabled) select.setAttribute("aria-describedby", noteId);
    fieldNode.append(select);
    const previewPath = assets[field] || (field !== "maskAsset" ? scene.entities.find((entity) => entity.id === id)?.asset || "" : "");
    const preview = document.createElement("div"); preview.className = `asset-preview${field === "maskAsset" ? " asset-preview--mask" : ""}`;
    if (previewPath) {
      const image = document.createElement("img"); image.src = previewPath; image.alt = formatAdminCopy(objectAssetsCopy.previewAlt, { asset: title, item: label }); image.loading = "lazy"; image.decoding = "async";
      image.addEventListener("error", () => { preview.textContent = objectAssetsCopy.previewUnavailable; }, { once: true }); preview.append(image);
    } else { const empty = document.createElement("span"); empty.textContent = objectAssetsCopy.emptyPreview; preview.append(empty); }
    fieldNode.append(preview); card.append(fieldNode);
  });
  const note = document.createElement("p"); note.className = "admin-note"; note.id = noteId;
  note.textContent = hasSceneEntity ? objectAssetsCopy.sceneEntityPolicy : objectAssetsCopy.nonSceneEntityPolicy;
  card.append(note); objectAssetsList.append(card);
}

function renderFinishes() {
  finishesList.replaceChildren();
  const globalOptions = model.finishes.filter((item) => item.scope === "global" && item.enabled).length;
  const pages = Math.max(1, Math.ceil(model.finishes.length / MATERIALS_PER_PAGE));
  finishAvailabilityPage = Math.min(finishAvailabilityPage, pages - 1);
  const page = model.finishes.slice(finishAvailabilityPage * MATERIALS_PER_PAGE, (finishAvailabilityPage + 1) * MATERIALS_PER_PAGE);
  page.forEach((finish) => {
    const source = model.materials.find((item) => item.id === finish.id);
    if (!source || !model.materialGroups.find((group) => group.id === "fronts-all")?.materialIds.includes(finish.id)) return;
    const card = document.createElement("article");
    card.className = "editor-card finish-admin-card";
    const heading = document.createElement("h2");
    heading.textContent = source.label;
    const swatch = document.createElement("span");
    swatch.className = "admin-color-swatch";
    swatch.style.backgroundColor = source.color;
    if (source.textureAsset) swatch.style.backgroundImage = `url("${source.textureAsset}")`;
    const active = document.createElement("label");
    active.className = "switch";
    const enabled = document.createElement("input");
    enabled.type = "checkbox";
    enabled.checked = finish.enabled;
    const onlyGlobalFinish = finish.scope === "global" && finish.enabled && globalOptions === 1;
    const globalPolicyId = `finish-policy-${finish.id}`;
    enabled.disabled = onlyGlobalFinish;
    enabled.dataset.finishEnabled = finish.id;
    enabled.setAttribute("aria-label", formatAdminCopy(finishAvailabilityCopy.customerAvailabilityAriaLabel, { finish: source.label }));
    if (onlyGlobalFinish) enabled.setAttribute("aria-describedby", globalPolicyId);
    active.append(enabled, document.createTextNode(finishAvailabilityCopy.customerAvailability));
    const scopeLabel = document.createElement("label");
    scopeLabel.className = "data-field";
    scopeLabel.append(document.createTextNode(finishAvailabilityCopy.scopeLabel));
    const scope = document.createElement("select");
    scope.dataset.finishScope = finish.id;
    scope.setAttribute("aria-label", formatAdminCopy(finishAvailabilityCopy.scopeAriaLabel, { finish: source.label }));
    scope.disabled = onlyGlobalFinish;
    Object.entries(finishAvailabilityCopy.scopeOptions).forEach(([value, label]) => {
      const option = document.createElement("option"); option.value = value; option.textContent = label;
      scope.append(option);
    });
    if (scope.disabled) scope.setAttribute("aria-describedby", globalPolicyId);
    scope.value = finish.scope;
    scopeLabel.append(scope);
    card.append(swatch, heading, active, scopeLabel);
    if (onlyGlobalFinish) {
      const policyNote = document.createElement("p");
      policyNote.className = "admin-note finish-admin-card__policy-note";
      policyNote.id = globalPolicyId;
      policyNote.textContent = finishAvailabilityCopy.globalAvailabilityPolicy;
      card.append(policyNote);
    }
    if (finish.scope === "local") {
      const modules = document.createElement("div");
      modules.className = "finish-module-options";
      modules.setAttribute("aria-label", formatAdminCopy(finishAvailabilityCopy.moduleOptionsAriaLabel, { finish: source.label }));
      const onlyModuleId = finish.moduleIds.length === 1 ? finish.moduleIds[0] : null;
      const modulePolicyId = `finish-module-policy-${finish.id}`;
      catalog.modules.forEach((module) => {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = finish.moduleIds.includes(module.entityId);
        input.disabled = input.checked && module.entityId === onlyModuleId;
        input.dataset.finishModule = `${finish.id}:${module.entityId}`;
        input.setAttribute("aria-label", formatAdminCopy(finishAvailabilityCopy.moduleAvailabilityAriaLabel,
          { finish: source.label, module: module.referenceLabel }));
        if (input.disabled) input.setAttribute("aria-describedby", modulePolicyId);
        label.append(input, document.createTextNode(module.referenceLabel));
        modules.append(label);
      });
      card.append(modules);
      if (onlyModuleId) {
        const policyNote = document.createElement("p");
        policyNote.className = "admin-note finish-admin-card__policy-note";
        policyNote.id = modulePolicyId;
        policyNote.textContent = finishAvailabilityCopy.localAssociationPolicy;
        card.append(policyNote);
      }
    }
    finishesList.append(card);
  });
  renderPager(byId("finishAvailabilityPager"), finishAvailabilityPage, pages, (index) => { finishAvailabilityPage = index; renderFinishes(); });
}

function renderPager(container, index, pages, onPage) {
  if (!container) return;
  let previous = container.querySelector('[data-pager-action="previous"]');
  let status = container.querySelector("[data-pager-status]");
  let next = container.querySelector('[data-pager-action="next"]');
  if (!previous || !status || !next) {
    previous = document.createElement("button");
    previous.type = "button"; previous.className = "button button--secondary";
    previous.dataset.pagerAction = "previous"; previous.textContent = paginationCopy.previous;
    status = document.createElement("span"); status.dataset.pagerStatus = "";
    status.setAttribute("aria-live", "polite"); status.setAttribute("aria-atomic", "true");
    if (container.id) {
      status.id = container.id + "-status";
      previous.setAttribute("aria-describedby", status.id);
    }
    next = document.createElement("button");
    next.type = "button"; next.className = "button button--secondary";
    next.dataset.pagerAction = "next"; next.textContent = paginationCopy.next;
    if (status.id) next.setAttribute("aria-describedby", status.id);
    container.replaceChildren(previous, status, next);
  }
  previous.disabled = index <= 0;
  next.disabled = index >= pages - 1;
  const pageText = (index + 1) + " / " + pages;
  if (status.textContent !== pageText) status.textContent = pageText;
  const navigate = (button, target, direction) => {
    const hadFocus = document.activeElement === button;
    const pagerId = container.id;
    onPage(target);
    if (!hadFocus) return;
    // Some pagers live inside a card that is rebuilt when the page changes.
    const current = pagerId ? document.getElementById(pagerId) : container;
    if (!current) return;
    const preferred = current.querySelector('[data-pager-action="' + direction + '"]');
    const alternate = current.querySelector('[data-pager-action="' + (direction === "next" ? "previous" : "next") + '"]');
    const focusTarget = preferred && !preferred.disabled ? preferred : alternate;
    if (focusTarget && !focusTarget.disabled && document.activeElement !== focusTarget) focusTarget.focus();
  };
  previous.onclick = () => navigate(previous, index - 1, "previous");
  next.onclick = () => navigate(next, index + 1, "next");
}

function materialTargetOptions() {
  return [
    ["fronts-all", materialAvailabilityCopy.frontTarget], ["stone-all", materialAvailabilityCopy.stoneTarget],
    ...model.handleProducts.map((item) => [`handle:${item.id}`, `${materialAvailabilityCopy.handleTargetPrefix} · ${item.label}`])
  ];
}

function setMaterialTarget(materialId, targetId, enabled) {
  const material = model.materials.find((item) => item.id === materialId); if (!material) return;
  if (targetId.startsWith("handle:")) {
    const product = model.handleProducts.find((item) => item.id === targetId.slice(7)); if (!product) return;
    product.materialIds = enabled ? [...new Set([...product.materialIds, materialId])] : product.materialIds.filter((id) => id !== materialId);
    return;
  }
  const group = model.materialGroups.find((item) => item.id === targetId); if (!group) return;
  if (!enabled && group.materialIds.length === 1) return setMessage(saveMessage, materialAvailabilityCopy.lastMaterialValidation, "error", true);
  group.materialIds = enabled ? [...new Set([...group.materialIds, materialId])] : group.materialIds.filter((id) => id !== materialId);
  material.groupIds = model.materialGroups.filter((item) => ["fronts-all", "stone-all"].includes(item.id) && item.materialIds.includes(materialId)).map((item) => item.id);
  if (targetId === "fronts-all") {
    if (enabled && !model.finishes.some((item) => item.id === materialId)) model.finishes.push({ id: materialId, enabled: false, scope: "global", moduleIds: catalog.modules.map((item) => item.entityId) });
    if (!enabled) model.finishes = model.finishes.filter((item) => item.id !== materialId);
  }
  if (targetId === "stone-all") {
    const rules = model.pricing.roles.globalAdjustment;
    if (enabled) rules[materialId] ??= { type: "amount", cents: 0 };
    else if (!Object.hasOwn(catalogPricing.roles.globalAdjustment, materialId)) delete rules[materialId];
  }
  if (targetId === "fronts-all") {
    const rules = model.pricing.roles.frontFinishAdjustment;
    if (enabled) rules[materialId] ??= { type: "percentage", bps: 0, basis: "eligible-module-base" };
    else if (!Object.hasOwn(catalogPricing.roles.frontFinishAdjustment, materialId)) delete rules[materialId];
  }
  reconcileInitialMaterials();
}

function makeRuleSelect(labelText, value, name, options, multiple = false) {
  const label = document.createElement("label"); label.className = "rule-field"; label.append(document.createTextNode(labelText));
  const select = document.createElement("select"); select.dataset[name] = "true"; select.multiple = multiple;
  options.forEach(([id, text]) => { const option = document.createElement("option"); option.value = id; option.textContent = text; option.selected = multiple ? value.includes(id) : id === value; select.append(option); });
  if (multiple) select.size = Math.min(5, Math.max(2, options.length));
  label.append(select); return label;
}

function renderMaterials() {
  materialsList.replaceChildren();
  const pages = Math.max(1, Math.ceil(model.materials.length / MATERIALS_PER_PAGE));
  materialPageIndex = Math.min(materialPageIndex, pages - 1);
  model.materials.slice(materialPageIndex * MATERIALS_PER_PAGE, (materialPageIndex + 1) * MATERIALS_PER_PAGE).forEach((material) => {
    const card = document.createElement("article"); card.className = "editor-card material-editor-card"; card.dataset.materialId = material.id;
    const chip = document.createElement("span"); chip.className = "material-chip"; chip.style.backgroundColor = material.color || "transparent"; if (material.textureAsset) chip.style.backgroundImage = `url("${material.textureAsset}")`;
    const title = document.createElement("h2"); title.textContent = material.label;
    card.append(chip, title, makeField(materialAvailabilityCopy.name, material.label, "materialLabel"));
    const colorLabel = document.createElement("label"); colorLabel.className = "data-field"; colorLabel.append(document.createTextNode(materialAvailabilityCopy.baseColor));
    const color = document.createElement("input"); color.type = "color"; color.value = material.color || "#b7b0a7"; color.disabled = material.color === null; color.dataset.materialColor = "true"; colorLabel.append(color); card.append(colorLabel);
    if (color.disabled) {
      const colorReason = document.createElement("p"); colorReason.className = "admin-note"; colorReason.id = `material-color-disabled-reason-${material.id}`;
      colorReason.textContent = materialAvailabilityCopy.colorDisabledReason;
      color.setAttribute("aria-describedby", colorReason.id); card.append(colorReason);
    }
    const noColorLabel = document.createElement("label"); noColorLabel.className = "data-field";
    const noColor = document.createElement("input"); noColor.type = "checkbox"; noColor.checked = material.color === null; noColor.disabled = material.kind !== "texture"; noColor.dataset.materialNoColor = "true";
    noColorLabel.append(noColor, document.createTextNode(` ${materialAvailabilityCopy.noColor}`)); card.append(noColorLabel);
    const kindLabel = document.createElement("label"); kindLabel.className = "data-field"; kindLabel.append(document.createTextNode(materialAvailabilityCopy.kindLabel));
    const kind = document.createElement("select"); kind.dataset.materialKind = "true";
    [["color", materialAvailabilityCopy.kindOptions.solidColor], ["texture", materialAvailabilityCopy.kindOptions.texture]].forEach(([value, text]) => { const option = document.createElement("option"); option.value = value; option.textContent = text; kind.append(option); });
    kind.value = material.kind; kindLabel.append(kind); card.append(kindLabel);
    if (noColor.disabled) {
      const noColorReason = document.createElement("p"); noColorReason.className = "admin-note"; noColorReason.id = `material-no-color-disabled-reason-${material.id}`;
      noColorReason.textContent = materialAvailabilityCopy.noColorDisabledReason;
      noColor.setAttribute("aria-describedby", noColorReason.id); card.append(noColorReason);
    }
    const assetLabel = document.createElement("label"); assetLabel.className = "data-field"; assetLabel.append(document.createTextNode(materialAvailabilityCopy.textureAssetLabel));
    const assetSelect = document.createElement("select"); assetSelect.dataset.materialTexture = "true";
    const noTexture = document.createElement("option"); noTexture.value = ""; noTexture.textContent = materialAvailabilityCopy.onlyColor; assetSelect.append(noTexture);
    materialAssetChoices().forEach((path) => { const option = document.createElement("option"); option.value = path; option.textContent = path; assetSelect.append(option); });
    assetSelect.value = material.textureAsset || ""; assetLabel.append(assetSelect); card.append(assetLabel);
    if (material.textureAsset) { const thumb = document.createElement("img"); thumb.className = "material-texture-preview"; thumb.src = material.textureAsset; thumb.alt = materialAvailabilityCopy.texturePreviewAlt.replace("{material}", () => material.label); thumb.loading = "lazy"; card.append(thumb); }
    const targetSelect = document.createElement("details"); targetSelect.className = "material-targets";
    const summary = document.createElement("summary"); summary.textContent = materialAvailabilityCopy.validForSummary; targetSelect.append(summary);
    const targetList = document.createElement("div"); targetList.className = "material-targets__list";
    materialTargetOptions().forEach(([id, label]) => {
      const selected = id.startsWith("handle:")
        ? Boolean(model.handleProducts.find((item) => item.id === id.slice(7))?.materialIds.includes(material.id))
        : Boolean(model.materialGroups.find((item) => item.id === id)?.materialIds.includes(material.id));
      const optionLabel = document.createElement("label"); const input = document.createElement("input"); input.type = "checkbox"; input.checked = selected; input.dataset.materialTarget = id; input.dataset.materialTargetId = material.id;
      optionLabel.append(input, document.createTextNode(label)); targetList.append(optionLabel);
    });
    targetSelect.append(targetList); card.append(targetSelect);
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "button button--secondary rule-remove"; remove.textContent = materialAvailabilityCopy.removeMaterial; remove.dataset.removeMaterial = material.id;
    const lockedRemoval = material.locked && ["base-light", "stone-existing", "none"].includes(material.id);
    const lastMaterialRemoval = material.groupIds.some((id) => model.materialGroups.find((group) => group.id === id)?.materialIds.length <= 1);
    remove.disabled = lockedRemoval || lastMaterialRemoval;
    if (remove.disabled) {
      const reason = document.createElement("p"); reason.className = "admin-note"; reason.id = `material-remove-reason-${material.id}`;
      reason.textContent = lockedRemoval ? materialAvailabilityCopy.lockedRemovalReason : materialAvailabilityCopy.lastMaterialRemovalReason;
      remove.setAttribute("aria-describedby", reason.id); card.append(reason);
    }
    card.append(remove); materialsList.append(card);
  });
  renderPager(byId("materialPager"), materialPageIndex, pages, (index) => { materialPageIndex = index; renderMaterials(); });
}

function renderMaterialGroups() {
  materialGroupsList.replaceChildren();
  const pages = materialTargetOptions();
  materialTargetPageIndex = Math.min(materialTargetPageIndex, pages.length - 1);
  const [targetId, title] = pages[materialTargetPageIndex] || pages[0];
  if (targetId !== selectedMaterialTarget) materialAvailabilityPage = 0;
  selectedMaterialTarget = targetId;
  const card = document.createElement("article"); card.className = "editor-card material-target-page";
  if (!targetId.startsWith("handle:")) card.dataset.materialGroupId = targetId;
  const heading = document.createElement("h2"); heading.textContent = `${title} · ${materialAvailabilityCopy.validOptionsSuffix}`; card.append(heading);
  if (targetId.startsWith("handle:")) {
    const product = model.handleProducts.find((item) => item.id === targetId.slice(7));
    const handles = model.materialGroups.find((item) => item.id === "handles-all");
    const available = document.createElement("label"); available.className = "switch material-availability";
    const toggle = document.createElement("input"); toggle.type = "checkbox"; toggle.checked = handles.materialIds.includes(product.id); toggle.dataset.handleAvailability = product.id;
    available.append(toggle, document.createTextNode(finishAvailabilityCopy.customerAvailability)); card.append(available);
    const note = document.createElement("p"); note.className = "admin-note"; note.textContent = materialAvailabilityCopy.handleAvailabilityNote; card.append(note);
    appendMaterialAvailabilityList(card, materialAvailabilityCopy.handleMaterialsHeading, model.materials, product.materialIds, `handle:${product.id}`);
    card.append(makeRuleSelect(materialAvailabilityCopy.initialHandleLabel, model.initialState.handleId, "initialHandle", [["none", materialAvailabilityCopy.defineLater], ...handles.materialIds.map((id) => { const item = model.handleProducts.find((entry) => entry.id === id); return [item?.priceEntryId || "", item?.label || id]; })]));
  } else {
    const group = model.materialGroups.find((item) => item.id === targetId);
    card.append(makeField(materialAvailabilityCopy.groupName, group.label, "materialGroupLabel"));
    if (targetId === "stone-all") appendMaterialAvailabilityList(card, materialAvailabilityCopy.stoneAvailabilityHeading, model.materials, group.materialIds, targetId);
    else card.append(makeMaterialCheckboxDropdown(materialAvailabilityCopy.frontMaterialsLabel, model.materials.map((item) => [item.id, item.label, item.color, item.textureAsset]), group.materialIds, targetId));
    if (targetId === "fronts-all") {
      const available = model.finishes.filter((finish) => finish.enabled && finish.scope === "global" && group.materialIds.includes(finish.id));
      card.append(makeRuleSelect(materialAvailabilityCopy.initialColorLabel, model.initialState.finishId, "initialFinish", available.map((finish) => [finish.id, model.materials.find((item) => item.id === finish.id)?.label || finish.id])));
    } else {
      card.append(makeRuleSelect(materialAvailabilityCopy.initialStoneLabel, model.initialState.stonePackageId, "initialStone", group.materialIds.map((id) => [id, model.materials.find((item) => item.id === id)?.label || id])));
      const note = document.createElement("p"); note.className = "admin-note"; note.textContent = materialAvailabilityCopy.baseboardAvailabilityNote; card.append(note);
    }
  }
  materialGroupsList.append(card);
  renderPager(byId("materialTargetPager"), materialTargetPageIndex, pages.length, (index) => { materialTargetPageIndex = index; renderMaterialGroups(); });
}

function appendMaterialAvailabilityList(container, label, materials, selectedIds, targetId) {
  const section = document.createElement("section"); section.className = "material-availability-list";
  const heading = document.createElement("h3"); heading.textContent = `${label} · ${materialCountLabel(selectedIds.length, materialAvailabilityCopy.availableCount)}`;
  const options = materials.slice().sort((left, right) => left.label.localeCompare(right.label, "pt-BR"));
  const pages = Math.max(1, Math.ceil(options.length / MATERIALS_PER_PAGE));
  materialAvailabilityPage = Math.min(materialAvailabilityPage, pages - 1);
  const start = materialAvailabilityPage * MATERIALS_PER_PAGE;
  const list = document.createElement("div"); list.className = "material-availability-list__items";
  options.slice(start, start + MATERIALS_PER_PAGE).forEach((material) => {
    const option = document.createElement("label"); option.className = "material-availability-option";
    const input = document.createElement("input"); input.type = "checkbox"; input.checked = selectedIds.includes(material.id); input.dataset.targetMaterial = targetId; input.dataset.materialId = material.id;
    const swatch = document.createElement("span"); swatch.className = "material-mini-swatch"; swatch.style.backgroundColor = material.color; if (material.textureAsset) swatch.style.backgroundImage = `url("${material.textureAsset}")`;
    const copy = document.createElement("span"); copy.textContent = material.label;
    option.append(input, swatch, copy); list.append(option);
  });
  const pager = document.createElement("div"); pager.id = "materialAvailabilityPager"; pager.className = "library-pager";
  renderPager(pager, materialAvailabilityPage, pages, (index) => { materialAvailabilityPage = index; renderMaterialGroups(); });
  section.append(heading, pager, list); container.append(section);
}

function makeMaterialCheckboxDropdown(label, options, selectedIds, targetId) {
  const details = document.createElement("details"); details.className = "multi-picker";
  const summary = document.createElement("summary"); summary.textContent = `${label} · ${materialCountLabel(selectedIds.length, materialAvailabilityCopy.selectedCount)}`; details.append(summary);
  const list = document.createElement("div"); list.className = "multi-picker__list";
  options.forEach(([id, name, color, texture]) => {
    const option = document.createElement("label"); option.className = "multi-picker__option";
    const input = document.createElement("input"); input.type = "checkbox"; input.checked = selectedIds.includes(id); input.dataset.targetMaterial = targetId; input.dataset.materialId = id;
    const swatch = document.createElement("span"); swatch.className = "material-mini-swatch"; swatch.style.backgroundColor = color; if (texture) swatch.style.backgroundImage = `url("${texture}")`;
    option.append(input, swatch, document.createTextNode(name)); list.append(option);
  });
  details.append(list); return details;
}

function reconcileInitialMaterials() {
  const fronts = model.materialGroups.find((group) => group.id === "fronts-all");
  const globalFinishes = new Set(model.finishes.filter((finish) => finish.enabled && finish.scope === "global" && fronts?.materialIds.includes(finish.id)).map((finish) => finish.id));
  if (!globalFinishes.has(model.initialState.finishId)) model.initialState.finishId = [...globalFinishes][0] || "";

  const handles = model.materialGroups.find((group) => group.id === "handles-all");
  if (model.initialState.handleId !== "none" && !model.handleProducts.some((item) => item.priceEntryId === model.initialState.handleId && handles?.materialIds.includes(item.id))) model.initialState.handleId = "none";

  const stones = model.materialGroups.find((group) => group.id === "stone-all");
  if (!stones?.materialIds.includes(model.initialState.stonePackageId)) model.initialState.stonePackageId = stones?.materialIds[0] || "";
}

function entityOptions() {
  const editable = new Set([...catalog.modules.map((item) => item.entityId), ...catalog.accessories.map((item) => item.entityId), "tempered-glass", "lighting-08"]);
  return scene.entities.filter((item) => editable.has(item.id)).map((item) => [item.id, item.label || catalog.modules.find((m) => m.entityId === item.id)?.title || catalog.accessories.find((m) => m.entityId === item.id)?.title || item.id]);
}

function eventTriggerOptions() {
  const options = [...entityOptions(), ...catalog.services.map((item) => [item.id, item.title])];
  const unique = new Map();
  options.forEach(([id, label]) => { if (!unique.has(id)) unique.set(id, [id, label]); });
  return [...unique.values()];
}

function renderDependencies() {
  byId("dependenciesHeading").textContent = rulesCopy.dependenciesHeading;
  byId("dependenciesHint").textContent = rulesCopy.dependenciesHint;
  byId("addDependencyButton").textContent = rulesCopy.addDependency;
  dependenciesList.replaceChildren();
  const entities = entityOptions();
  model.dependencies.forEach((rule) => {
    const card = document.createElement("article"); card.className = "editor-card material-rule-card"; card.dataset.dependencyId = rule.id;
    const heading = document.createElement("h2"); heading.textContent = rulesCopy.dependencyItemHeading;
    card.append(heading, makeRuleSelect(rulesCopy.dependencyEntityLabel, rule.dependentId, "dependencyDependent", entities), makeRuleSelect(rulesCopy.dependencyRequirementsLabel, rule.requires, "dependencyRequires", entities, true));
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "button button--secondary rule-remove rule-wide"; remove.textContent = rulesCopy.removeDependency; remove.dataset.removeDependency = rule.id; card.append(remove);
    dependenciesList.append(card);
  });
}

function renderEvents() {
  byId("eventsHeading").textContent = rulesCopy.eventsHeading;
  byId("eventsHint").textContent = rulesCopy.eventsHint;
  byId("addEventButton").textContent = rulesCopy.addEvent;
  eventsList.replaceChildren();
  const entities = eventTriggerOptions();
  model.events.forEach((rule) => {
    const card = document.createElement("article"); card.className = "editor-card material-rule-card"; card.dataset.eventId = rule.id;
    const legacyDepth = rule.action === "set-depth";
    const stateChange = rule.action === "set-enabled";
    const heading = document.createElement("h2"); heading.textContent = legacyDepth ? rulesCopy.eventHeadings.legacyDepth : stateChange ? rulesCopy.eventHeadings.stateChange : rulesCopy.eventHeadings.dimension;
    card.append(heading,
      makeRuleSelect(rulesCopy.eventActionLabel, rule.action || "set-dimension", "eventAction", [["set-dimension", rulesCopy.eventActions.setDimension], ["set-enabled", rulesCopy.eventActions.setEnabled], ["set-depth", rulesCopy.eventActions.setDepth]]),
      makeRuleSelect(rulesCopy.eventTriggerLabel, rule.triggerId, "eventTrigger", entities),
      makeRuleSelect(rulesCopy.eventConditionLabel, rule.when, "eventWhen", [["enabled", rulesCopy.eventConditions.enabled], ["disabled", rulesCopy.eventConditions.disabled]]));
    if (legacyDepth) {
      const target = document.createElement("label"); target.className = "rule-field";
      const targetLabel = entities.find(([id]) => id === (rule.targetId || "module-07"))?.[1] || "";
      target.append(document.createTextNode(rulesCopy.legacyDepthTargetLabel.replace("{target}", () => targetLabel)));
      const value = document.createElement("input"); value.type = "number"; value.min = "300"; value.max = "700"; value.step = "1"; value.value = String(rule.valueMm); value.dataset.eventDepth = "true"; target.append(value); card.append(target);
    } else if (stateChange) {
      card.append(makeRuleSelect(rulesCopy.eventTargetLabel, rule.targetId || "module-07", "eventTarget", entities));
      card.append(makeRuleSelect(rulesCopy.eventStateLabel, String(Boolean(rule.enabled)), "eventEnabled", [["true", rulesCopy.eventStates.enabled], ["false", rulesCopy.eventStates.disabled]]));
    } else {
      const modules = catalog.modules.map((item) => [item.entityId, `${item.referenceLabel} · ${model.objects[item.entityId]?.title || item.title}`]);
      card.append(makeRuleSelect(rulesCopy.eventModuleLabel, rule.targetId || "module-07", "eventTarget", modules));
      card.append(makeRuleSelect(rulesCopy.eventDimensionLabel, rule.dimension || "depth", "eventDimension", [["width", rulesCopy.eventDimensions.width], ["height", rulesCopy.eventDimensions.height], ["depth", rulesCopy.eventDimensions.depth]]));
      const target = document.createElement("label"); target.className = "rule-field"; target.append(document.createTextNode(rulesCopy.eventValueMmLabel));
      const value = document.createElement("input"); value.type = "number"; value.min = "1"; value.max = "5000"; value.step = "1"; value.value = String(rule.valueMm); value.dataset.eventValue = "true"; target.append(value); card.append(target);
    }
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "button button--secondary rule-remove"; remove.textContent = rulesCopy.removeEvent; remove.dataset.removeEvent = rule.id; card.append(remove);
    eventsList.append(card);
  });
}

function priceLabel(section, id) {
  const material = model.materials.find((item) => item.id === id);
  if (material) return material.label;
  const module = catalog.modules.find((item) => item.entityId === id);
  if (module) return `${module.referenceLabel} · ${module.title}`;
  const accessory = catalog.accessories.find((item) => item.entityId === id);
  if (accessory) return accessory.title;
  const handle = catalog.options.handles.find((item) => item.id === id);
  if (handle) return handle.label;
  const finish = catalog.options.finishes.find((item) => item.id === id);
  if (finish) return finish.publicLabel;
  const stone = catalog.options.stonePackages.find((item) => item.id === id);
  if (stone) return stone.label;
  const service = catalog.services.find((item) => item.id === id);
  if (service) return service.title;
  if (section === "localAdjustment") return `${catalog.modules.find((item) => item.entityId === id.split(":")[0])?.referenceLabel || id} · ${id.split(":").slice(1).join(":")}`;
  return id;
}

function pricingInputError(input) {
  if (!input.value || !input.validity.valid) {
    return input.dataset.priceType === "percentage"
      ? pricingEditorCopy.invalidPercentageValue
      : pricingEditorCopy.invalidAmountValue;
  }
  return "";
}

function setPricingInputError(input, message) {
  const id = input.dataset.priceErrorId;
  const note = input.ownerDocument.getElementById(id);
  const descriptions = new Set((input.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean));
  if (message) {
    input.setAttribute("aria-invalid", "true");
    descriptions.add(id);
  } else {
    input.removeAttribute("aria-invalid");
    descriptions.delete(id);
  }
  if (descriptions.size) input.setAttribute("aria-describedby", [...descriptions].join(" "));
  else input.removeAttribute("aria-describedby");
  note.textContent = message;
  note.hidden = !message;
}

function applyPricingInput(input) {
  const rule = model.pricing.roles[input.dataset.priceRole]?.[input.dataset.priceId];
  const error = pricingInputError(input) || (!rule
    ? (input.dataset.priceType === "percentage" ? pricingEditorCopy.invalidPercentageValue : pricingEditorCopy.invalidAmountValue)
    : "");
  setPricingInputError(input, error);
  if (error) return error;
  const storedValue = Math.round(input.valueAsNumber * 100);
  if (rule.type === "percentage") rule.bps = storedValue;
  else rule.cents = storedValue;
  return "";
}

function validatePricingInputs() {
  for (const input of pricingList.querySelectorAll("input[data-price-role]")) {
    const error = applyPricingInput(input);
    if (!error) continue; const key = pricingDraftKey(input);
    setMessage(saveMessage, error, "error", true);
    if (pricingList.closest("[data-admin-panel]")?.hidden) document.querySelector('[data-admin-tab="pricing"]')?.click();
    [...pricingList.querySelectorAll("input[data-price-role]")].find((field) => pricingDraftKey(field) === key)?.focus(); return false;
  }
  return true;
}

function renderPricing() {
  const drafts = captureInvalidPricingDrafts(pricingList); pricingList.replaceChildren();
  // The switch changes a draft only; publication requires the existing
  // authenticated V5 PUT, ETag check and server-side readback.
  const publicationCard = document.createElement("article");
  publicationCard.className = "editor-card pricing-publication-card";
  const publicationTitle = document.createElement("h2");
  publicationTitle.textContent = viewerBasePricePublicationCopy.title;
  const publicationLabel = document.createElement("label");
  publicationLabel.className = "pricing-publication-switch";
  const publicationInput = document.createElement("input");
  publicationInput.type = "checkbox";
  publicationInput.dataset.viewerBasePricePublication = "true";
  publicationInput.checked = model.viewerPricePublication?.enabled === true;
  publicationInput.disabled = publishedSource?.schemaVersion !== hierarchyCore.SCHEMA;
  publicationLabel.append(publicationInput, document.createTextNode(viewerBasePricePublicationCopy.label));
  const publicationNote = document.createElement("p");
  publicationNote.id = "viewer-base-price-publication-note";
  publicationInput.setAttribute("aria-describedby", publicationNote.id);
  publicationNote.className = "admin-note";
  publicationNote.textContent = publicationInput.disabled
    ? viewerBasePricePublicationCopy.requiresV5
    : viewerBasePricePublicationCopy.explanation;
  publicationCard.append(publicationTitle, publicationLabel, publicationNote);
  pricingList.append(publicationCard);
  pricingRoles.forEach((role) => {
    const card = document.createElement("article");
    card.className = "editor-card pricing-card";
    const heading = document.createElement("h2"); heading.textContent = pricingEditorCopy.roleLabels[role]; card.append(heading);
    const capabilities = pricingContract.ROLE_CAPABILITIES[role];
    Object.entries(model.pricing.roles[role]).forEach(([id, rule]) => {
      const percentage = rule.type === "percentage";
      const storedValue = percentage ? rule.bps : rule.cents;
      const publicLabel = priceLabel(role, id);
      const row = document.createElement("div");
      row.className = "data-field pricing-field";
      const copy = document.createElement("span");
      copy.className = "pricing-field__label";
      copy.textContent = publicLabel;

      if ((capabilities?.types || []).length > 1) {
        row.classList.add("pricing-field--typed");
        const select = document.createElement("select");
        select.dataset.priceRuleType = "true";
        select.dataset.priceRole = role;
        select.dataset.priceId = id;
        select.setAttribute("aria-label", formatAdminCopy(pricingEditorCopy.typeAriaLabel, { label: publicLabel }));
        capabilities.types.forEach((type) => {
          const option = document.createElement("option");
          option.value = type;
          option.textContent = Object.hasOwn(pricingTypeLabels, type) ? pricingTypeLabels[type] : type;
          option.selected = type === rule.type;
          select.append(option);
        });
        row.append(copy, select);
      } else {
        row.append(copy);
      }

      const input = document.createElement("input");
      input.type = "number";
      input.min = "0";
      input.max = String((percentage ? pricingContract.PERCENTAGE_MAX_BPS : pricingContract.AMOUNT_MAX_CENTS) / 100);
      input.step = "0.01";
      input.required = true;
      input.value = (storedValue / 100).toFixed(2);
      input.dataset.priceRole = role;
      input.dataset.priceId = id;
      input.dataset.priceType = rule.type;
      input.setAttribute("aria-label", formatAdminCopy(pricingEditorCopy.valueAriaLabel, { label: publicLabel }));
      const errorNote = document.createElement("small");
      errorNote.id = `pricing-error-${encodeURIComponent(role)}:${encodeURIComponent(id)}`;
      errorNote.className = "pricing-field-error";
      errorNote.hidden = true;
      input.dataset.priceErrorId = errorNote.id;

      const unit = document.createElement("small");
      unit.className = "pricing-unit";
      unit.textContent = percentage ? "%" : "R$";
      row.append(input, unit, errorNote);

      if (percentage && rule.basis) {
        const basis = document.createElement("small");
        basis.className = "pricing-basis";
        basis.textContent = Object.hasOwn(pricingBasisLabels, rule.basis) ? pricingBasisLabels[rule.basis] : formatAdminCopy(pricingEditorCopy.basisFallback, { basis: rule.basis });
        row.append(basis);
      }
      card.append(row);
    });
    pricingList.append(card);
  });
  const note = document.createElement("p");
  note.className = "admin-note";
  note.textContent = pricingEditorCopy.publishedValuesNotice;
  pricingList.append(note); restoreInvalidPricingDrafts(pricingList, drafts);
}

function renderAdminTabs() {
  renderStages(); renderObjects(); renderFinishes(); renderMaterials(); renderMaterialGroups(); renderDependencies(); renderEvents(); renderPricing();
}

function materialAssetChoices() {
  return [...new Set([
    ...catalog.options.finishes.map((item) => item.textureAsset),
    ...catalog.options.stonePackages.map((item) => item.textureAsset),
    ...model.materials.map((item) => item.textureAsset)
  ].filter(Boolean))].sort();
}

function baselineHierarchyFor(source) {
  const candidate = hierarchyCore.upgrade(source, configurationCore, flowCore, catalog, priceBook, scene, hierarchyDefaults);
  const defaultEntities = Object.fromEntries([
    ...catalog.modules.map((item) => item.entityId),
    ...catalog.accessories.map((item) => item.entityId)
  ].map((id) => [id, true]));
  const defaultViewerEntities = Object.fromEntries(catalog.modules.map((item) => [item.entityId, true]));
  const previousInitialState = candidate.initialState || {};
  candidate.initialState = {
    entities: { ...defaultEntities, ...(previousInitialState.entities || {}) },
    viewerEntities: previousInitialState.viewerEntities || null,
    services: previousInitialState.services || [],
    finishId: previousInitialState.finishId || catalog.options.finishes[0]?.id || "base-light",
    handleId: previousInitialState.handleId || "none",
    stonePackageId: previousInitialState.stonePackageId || catalog.options.stonePackages[0]?.id || "stone-existing"
  };
  candidate.initialState.viewerEntities = Object.fromEntries(catalog.modules.map((item) => [
    item.entityId,
    previousInitialState.viewerEntities?.[item.entityId]
      ?? previousInitialState.entities?.[item.entityId]
      ?? defaultViewerEntities[item.entityId]
  ]));
  candidate.moduleDimensions = Object.fromEntries(catalog.modules.map((item) => [
    item.entityId,
    { ...item.dimensions.nominalMm, ...(candidate.moduleDimensions?.[item.entityId] || {}) }
  ]));
  return candidate;
}

function handlesRepairPlan(source = publishedSource) {
  if (!source || source.schemaVersion !== configurationCore.SCHEMA || !legacyStageRepair) return null;
  return legacyStageRepair.planHandlesAssignment(source, configurationCore.SCHEMA);
}

function refreshHandlesRepairState() {
  const plan = handlesRepairPlan();
  const needed = Boolean(plan?.ok && plan.needed);
  persistHandlesButton.hidden = !needed;
  persistHandlesButton.disabled = false;
  return plan;
}

async function loadSettings(runId) {
  const response = await fetch("/api/configuration", { credentials: "same-origin", cache: "no-store" }).catch(() => {
    throw new Error(adminLoadCopy.configurationLoadFailure);
  });
  if (!response.ok) throw new Error(response.status === 404 ? adminLoadCopy.configurationNotPublished : adminLoadCopy.configurationLoadFailure);

  const published = await response.json();
  if (runId !== adminViewRun) return;

  publishedSource = structuredClone(published);
  model = baselineHierarchyFor(published); markAdminDraftBaseline(model, () => model);
  setAdminRevisionLabel(model.revision);
  const repair = refreshHandlesRepairState();
  setMessage(
    saveMessage,
    repair?.ok && repair.needed
      ? adminLoadCopy.handlesRepairNeeded
      : published.schemaVersion === hierarchyCore.SCHEMA
        ? adminLoadCopy.version5Loaded
        : adminLoadCopy.hierarchyDraftLoaded
  );
  pricingList.replaceChildren(); renderAdminTabs();
}

document.querySelector(".admin-tabs").addEventListener("click", (event) => {
  const button = event.target.closest("[data-admin-tab]");
  if (!button) return; refreshMaterialPresentation();
  document.querySelector(".editor-actions").hidden = ["campaigns", "commercial-resources"].includes(button.dataset.adminTab);
  document.querySelectorAll("[data-admin-tab]").forEach((tab) => {
    const active = tab === button;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll("[data-admin-panel]").forEach((panel) => { panel.hidden = panel.dataset.adminPanel !== button.dataset.adminTab; });
});

objectsList.addEventListener("input", (event) => {
  const input = event.target;
  const card = input.closest("[data-object-id]");
  if (!card) return;
  const data = model.objects[card.dataset.objectId];
  if (input.matches("[data-object-title]")) data.title = input.value;
  else if (input.matches("[data-object-description]")) data.description = input.value;
  else if (input.matches("[data-object-benefits]")) data.benefits = input.value.split("\n");
  else if (input.matches("[data-object-components]")) data.components = input.value.split("\n");
  else if (input.matches("[data-object-requirements]")) data.requirements = input.value.split("\n");
});

objectsList.addEventListener("change", (event) => {
});

objectAssetsList.addEventListener("change", (event) => {
  const select = event.target.closest("[data-object-asset]");
  const card = select?.closest("[data-asset-object-id]");
  if (!select || !card) return;
  model.objectAssets[card.dataset.assetObjectId][select.dataset.objectAsset] = select.value;
  const object = catalogObjects().find((item) => item.id === card.dataset.assetObjectId);
  renderObjectAssets(card.dataset.assetObjectId, object?.label || card.dataset.assetObjectId);
});

byId("objectSelector").addEventListener("change", (event) => { selectedObjectIndex = Number(event.target.value) || 0; renderObjects(); });
byId("objectPrevious").addEventListener("click", () => { selectedObjectIndex = Math.max(0, selectedObjectIndex - 1); renderObjects(); });
byId("objectNext").addEventListener("click", () => { selectedObjectIndex = Math.min(catalogObjects().length - 1, selectedObjectIndex + 1); renderObjects(); });
document.querySelectorAll("[data-object-tab]").forEach((button) => button.addEventListener("click", () => {
  selectedObjectTab = button.dataset.objectTab;
  document.querySelectorAll("[data-object-tab]").forEach((tab) => { const active = tab === button; tab.classList.toggle("is-active", active); tab.setAttribute("aria-selected", String(active)); });
  document.querySelectorAll("[data-object-panel]").forEach((panel) => { panel.hidden = panel.dataset.objectPanel !== selectedObjectTab; });
}));

finishesList.addEventListener("change", (event) => {
  const input = event.target;
  const field = ["data-finish-enabled", "data-finish-scope", "data-finish-module"]
    .find((attribute) => input.hasAttribute(attribute));
  if (!field || input.disabled) return;
  const value = input.getAttribute(field);
  const restoreFocus = document.activeElement === input;
  if (field === "data-finish-enabled") {
    const finish = model.finishes.find((item) => item.id === value);
    if (!finish) return;
    finish.enabled = input.checked;
  } else if (field === "data-finish-scope") {
    const finish = model.finishes.find((item) => item.id === value);
    if (!finish) return;
    finish.scope = input.value;
  } else {
    const [finishId, moduleId] = value.split(":");
    const finish = model.finishes.find((item) => item.id === finishId);
    if (!finish) return;
    finish.moduleIds = input.checked ? [...new Set([...finish.moduleIds, moduleId])] : finish.moduleIds.filter((id) => id !== moduleId);
  }
  const previousFinish = model.initialState.finishId;
  reconcileInitialMaterials();
  // All availability edits may change which controls are protected. Reuse
  // the renderer's policy rather than maintaining a second set of guards.
  renderFinishes();
  if (restoreFocus) {
    const replacement = [...finishesList.querySelectorAll(`[${field}]`)]
      .find((control) => control.getAttribute(field) === value);
    if (replacement && !replacement.disabled) replacement.focus({ preventScroll: true });
  }
  // The eligible options can change without changing the selected default.
  if (previousFinish !== model.initialState.finishId ||
      (selectedMaterialTarget === "fronts-all" && field !== "data-finish-module")) {
    renderMaterialGroups();
  }
});

materialsList.addEventListener("input", (event) => {
  const card = event.target.closest("[data-material-id]"); if (!card) return;
  const material = model.materials.find((item) => item.id === card.dataset.materialId); if (!material) return;
  if (event.target.matches("[data-material-color]")) { material.color = event.target.value; updateMaterialPresentation(card, material); }
  if (event.target.matches("[data-material-label]")) { material.label = event.target.value; updateMaterialPresentation(card, material); }
});
materialsList.addEventListener("change", (event) => { const restoreControl = rememberMaterialControl(materialsList, event.target);
  const card = event.target.closest("[data-material-id]"); if (!card || event.target.matches("[data-material-label],[data-material-color]")) return;
  const material = model.materials.find((item) => item.id === card.dataset.materialId); if (!material) return;
  if (event.target.matches("[data-material-texture]")) material.textureAsset = event.target.value;
  if (event.target.matches("[data-material-no-color]")) {
    const colorInput = card.querySelector("[data-material-color]");
    material.color = event.target.checked ? null : (colorInput?.value || "#b7b0a7");
  }
  if (event.target.matches("[data-material-kind]")) {
    material.kind = event.target.value;
    if (material.kind === "color" && material.color === null) material.color = "#b7b0a7";
  }
  if (event.target.matches("[data-material-target]")) setMaterialTarget(event.target.dataset.materialTargetId, event.target.dataset.materialTarget, event.target.checked);
  renderFinishes(); renderMaterials(); renderMaterialGroups(); renderPricing(); restoreControl();
});

materialGroupsList.addEventListener("input", (event) => {
  const card = event.target.closest("[data-material-group-id]"); if (!card) return;
  const group = model.materialGroups.find((item) => item.id === card.dataset.materialGroupId); if (!group) return;
  if (event.target.matches("[data-material-group-label]")) { group.label = event.target.value; materialPresentationDirty = true; }
});
materialGroupsList.addEventListener("change", (event) => { const restoreControl = rememberMaterialControl(materialGroupsList, event.target);
  const card = event.target.closest("[data-material-group-id]"); if (event.target.matches("[data-material-group-label]")) return;
  const group = model.materialGroups.find((item) => item.id === card?.dataset.materialGroupId);
  if (event.target.matches("[data-target-material]")) setMaterialTarget(event.target.dataset.materialId, event.target.dataset.targetMaterial, event.target.checked);
  if (event.target.matches("[data-handle-availability]")) {
    const handles = model.materialGroups.find((item) => item.id === "handles-all"); const id = event.target.dataset.handleAvailability;
    if (!event.target.checked && handles.materialIds.length === 1) { event.target.checked = true; return setMessage(saveMessage, materialAvailabilityCopy.lastHandleAvailabilityValidation, "error", true); }
    handles.materialIds = event.target.checked ? [...new Set([...handles.materialIds, id])] : handles.materialIds.filter((item) => item !== id);
    reconcileInitialMaterials();
  }
  if (!card && !event.target.matches("[data-target-material],[data-handle-availability],[data-initial-finish],[data-initial-handle],[data-initial-stone]")) return;
  if (event.target.matches("[data-initial-finish]")) model.initialState.finishId = event.target.value;
  if (event.target.matches("[data-initial-handle]")) model.initialState.handleId = event.target.value;
  if (event.target.matches("[data-initial-stone]")) model.initialState.stonePackageId = event.target.value;
  renderFinishes(); renderMaterials(); renderMaterialGroups(); renderPricing(); restoreControl();
});

dependenciesList.addEventListener("change", (event) => {
  const card = event.target.closest("[data-dependency-id]"); if (!card) return;
  const rule = model.dependencies.find((item) => item.id === card.dataset.dependencyId); if (!rule) return;
  if (event.target.matches("[data-dependency-dependent]")) rule.dependentId = event.target.value;
  if (event.target.matches("[data-dependency-requires]")) rule.requires = [...event.target.selectedOptions].map((option) => option.value);
});
eventsList.addEventListener("change", (event) => {
  const card = event.target.closest("[data-event-id]"); if (!card) return;
  const rule = model.events.find((item) => item.id === card.dataset.eventId); if (!rule) return;
  if (event.target.matches("[data-event-action]")) { const restoreControl = rememberAdminControl(eventsList, event.target, "data-event-id");
    const next = draftEventAction(rule, event.target.value, model.events, catalog.modules, eventTriggerOptions().map(([id]) => id));
    if (!next) {
      setMessage(saveMessage, "Não há alvo disponível para esta ação. Revise os eventos existentes.", "error", true);
      renderEvents(); restoreControl(); return;
    }
    for (const key of Object.keys(rule)) delete rule[key];
    Object.assign(rule, next);
    renderEvents(); restoreControl(); return;
  }
  if (event.target.matches("[data-event-trigger]")) rule.triggerId = event.target.value;
  if (event.target.matches("[data-event-when]")) rule.when = event.target.value;
  if (event.target.matches("[data-event-depth]")) rule.valueMm = Number(event.target.value);
  if (event.target.matches("[data-event-target]")) rule.targetId = event.target.value;
  if (event.target.matches("[data-event-enabled]")) rule.enabled = event.target.value === "true";
  if (event.target.matches("[data-event-dimension]")) rule.dimension = event.target.value;
  if (event.target.matches("[data-event-value]")) rule.valueMm = Number(event.target.value);
});

function newRuleId(prefix, records) {
  let index = 1; while (records.some((item) => item.id === `${prefix}-${index}`)) index += 1; return `${prefix}-${index}`;
}
byId("addStageButton").addEventListener("click", () => {
  if (model.stages.length >= 12) return setMessage(saveMessage, hierarchyEditorCopy.stageLimitValidation.replace("{limit}", "12"), "error", true);
  const kind = byId("stageKindInput").value;
  if (kind !== "custom" && model.stages.some((stage) => (stage.kind || stage.id) === kind)) return;
  const defaultLabel = hierarchyEditorCopy.newStageDefaults[kind === "finishes" || kind === "services" ? kind : "custom"];
  const label = window.prompt(hierarchyEditorCopy.newStagePrompt, defaultLabel);
  if (!label?.trim()) return;
  let id = `stage-${label.trim().toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "extra"}`;
  const base = id; let suffix = 2; while (model.stages.some((stage) => stage.id === id)) id = `${base}-${suffix++}`;
  model.stages.splice(Math.max(1, model.stages.length - 1), 0, { id, kind, label: label.trim().slice(0, 40), enabled: false, groups: [] });
  renderStages();
});
byId("addMaterialButton").addEventListener("click", () => {
  const label = window.prompt(materialAvailabilityCopy.createPrompt, materialAvailabilityCopy.createDefault); if (!label?.trim()) return;
  let id = label.trim().toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "material";
  const base = id; let suffix = 2; while (model.materials.some((item) => item.id === id)) id = `${base}-${suffix++}`;
  const material = { id, label: label.trim().slice(0, 60), kind: "color", color: "#cbbcaa", textureAsset: "", textureSize: "cover", groupIds: ["fronts-all"], locked: false };
  model.materials.push(material);
  model.materialGroups.find((group) => group.id === "fronts-all").materialIds.push(id);
  model.finishes.push({ id, enabled: false, scope: "global", moduleIds: catalog.modules.map((item) => item.entityId) });
  model.pricing.roles.frontFinishAdjustment[id] = { type: "percentage", bps: 0, basis: "eligible-module-base" };
  materialPageIndex = Math.floor((model.materials.length - 1) / MATERIALS_PER_PAGE);
  renderFinishes(); renderMaterials(); renderMaterialGroups(); renderPricing();
});

materialsList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-material]"); if (!button || button.disabled) return;
  const id = button.dataset.removeMaterial; const restoreFocus = rememberRemovedMaterialFocus(button);
  model.materials = model.materials.filter((item) => item.id !== id);
  model.materialGroups.forEach((group) => { group.materialIds = group.materialIds.filter((itemId) => itemId !== id); });
  model.handleProducts.forEach((product) => { product.materialIds = product.materialIds.filter((itemId) => itemId !== id); });
  model.materials.forEach((material) => { material.groupIds = model.materialGroups.filter((group) => group.materialIds.includes(material.id)).map((group) => group.id); });
  model.finishes = model.finishes.filter((finish) => finish.id !== id);
  if (!Object.hasOwn(catalogPricing.roles.frontFinishAdjustment, id)) delete model.pricing.roles.frontFinishAdjustment[id];
  if (!Object.hasOwn(catalogPricing.roles.handleChoiceTotal, id)) delete model.pricing.roles.handleChoiceTotal[id];
  if (!Object.hasOwn(catalogPricing.roles.globalAdjustment, id) && !catalog.services.some((service) => service.id === id)) delete model.pricing.roles.globalAdjustment[id];
  reconcileInitialMaterials();
  renderFinishes(); renderMaterials(); renderMaterialGroups(); renderPricing(); restoreFocus();
});

byId("addDependencyButton").addEventListener("click", () => {
  model.dependencies.push({ id: newRuleId("dependency", model.dependencies), dependentId: "lighting-08", requires: ["module-04"] }); renderDependencies();
});
byId("addEventButton").addEventListener("click", () => {
  const rule = draftEventAction({ id: newRuleId("event", model.events), triggerId: "module-04", when: "disabled" },
    "set-dimension", model.events, catalog.modules, eventTriggerOptions().map(([id]) => id));
  if (!rule) return setMessage(saveMessage, "Não há dimensão disponível para um novo evento.", "error", true);
  model.events.push(rule); renderEvents();
});
document.querySelector("[data-admin-panel=rules]").addEventListener("click", (event) => {
  const dependency = event.target.closest("[data-remove-dependency]");
  if (dependency) {
    const restoreFocus = rememberRemovedRuleFocus(dependency, dependenciesList, "[data-dependency-id]", "addDependencyButton");
    model.dependencies = model.dependencies.filter((item) => item.id !== dependency.dataset.removeDependency);
    renderDependencies(); restoreFocus();
  }
  const rule = event.target.closest("[data-remove-event]");
  if (rule) {
    const restoreFocus = rememberRemovedRuleFocus(rule, eventsList, "[data-event-id]", "addEventButton");
    model.events = model.events.filter((item) => item.id !== rule.dataset.removeEvent);
    renderEvents(); restoreFocus();
  }
});

pricingList.addEventListener("change", (event) => {
  const publicationSwitch = event.target.closest("[data-viewer-base-price-publication]");
  if (publicationSwitch) {
    if (publishedSource?.schemaVersion !== hierarchyCore.SCHEMA) {
      publicationSwitch.checked = false;
      return;
    }
    model.viewerPricePublication = { enabled: publicationSwitch.checked };
    setMessage(saveMessage, publicationSwitch.checked
      ? viewerBasePricePublicationCopy.enabledDraft
      : viewerBasePricePublicationCopy.disabledDraft, "info");
    return;
  }
  const typeSelect = event.target.closest("[data-price-rule-type]");
  if (typeSelect) { const restoreControl = rememberAdminControl(pricingList, typeSelect);
    const role = typeSelect.dataset.priceRole;
    const id = typeSelect.dataset.priceId;
    const capabilities = pricingContract.ROLE_CAPABILITIES[role];
    const nextType = typeSelect.value;
    const rules = model.pricing.roles[role];
    if (!rules?.[id] || !capabilities?.types?.includes(nextType)) return;
    if (nextType === "percentage") {
      const basis = capabilities.percentageBases?.[0];
      if (!basis) return;
      rules[id] = { type: "percentage", bps: 0, basis };
    } else {
      rules[id] = { type: "amount", cents: 0 };
    }
    setMessage(saveMessage, pricingEditorCopy.typeChangedResetNotice, "info");
    renderPricing(); restoreControl();
    return;
  }

  const input = event.target.closest("input[data-price-role]");
  if (!input) return;
  const error = applyPricingInput(input);
  if (error) {
    setMessage(saveMessage, error, "error", true);
    return;
  }
  if (
    !pricingList.querySelector('input[data-price-role][aria-invalid="true"]') &&
    [pricingEditorCopy.invalidAmountValue, pricingEditorCopy.invalidPercentageValue].includes(saveMessage.textContent)
  ) {
    setMessage(saveMessage, "");
  }
});

async function showUser(user) {
  const runId = beginAdminView(user);
  unlockEditorAfterPublication(editorPublicationState, false);
  loginPanel.hidden = Boolean(user);
  deniedPanel.hidden = true;
  adminServiceError.hidden = true;
  editorPanel.hidden = true;
  if (!user) return;
  const returnTo = new URLSearchParams(window.location.search).get("returnTo");
  if (returnTo === "/access/manage.html" && canManageAccess(user)) {
    window.location.replace(returnTo);
    return;
  }
  if (!isAdmin(user)) {
    deniedPanel.hidden = false;
    return;
  }
  byId("userLabel").textContent = user.email || adminShellCopy.header.userFallback;
  try {
    await ensureAdminData();
    if (runId !== adminViewRun) return;
    await loadSettings(runId);
    if (runId !== adminViewRun) return;
    editorPanel.hidden = false;
  } catch (error) {
    if (runId !== adminViewRun) return;
    adminServiceError.hidden = false;
    setMessage(adminServiceError, adminLoadErrorMessage(error), "error");
    if (error instanceof AdminBootstrapRequestError && error.code === "forbidden") return;
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "button button--secondary";
    retry.textContent = adminLoadCopy.retryLoad;
    retry.addEventListener("click", async () => {
      const restoreFocus = document.activeElement === retry; retry.disabled = true;
      let currentUser = null;
      try { currentUser = await getUser(); } catch { /* Session requires a fresh check. */ }
      if (runId !== adminViewRun) return;
      await showUser(currentUser);
      if (runId + 1 === adminViewRun) {
        restoreAdminRetryFocus(restoreFocus, runId + 1);
      }
    }, { once: true });
    adminServiceError.append(document.createTextNode(" "), retry);
  }
}

async function ensureAdminData() {
  const generation = adminBootstrapSession.generation;
  const load = () => fetchAdminBootstrap({
    fetchImpl: fetch,
    getUserImpl: getUser,
    failureMessages: adminLoadCopy.bootstrapFailures,
  });
  const payload =
    await adminBootstrapSession.load(load);
  if (!adminBootstrapSession.isCurrent(generation)) return;
  const nextPriceBook = payload.priceBook;
  const nextPricing = pricingContract.normalize(
    nextPriceBook.pricing
  );
  priceBook = nextPriceBook;
  catalogPricing = nextPricing;
}

function showPasswordAction(type, token) {
  inviteToken = type === "invite" ? token || null : null;
  recoveryToken = type === "recovery" ? token || null : null;
  loginForm.hidden = true;
  passwordActionForm.hidden = false;
  byId("passwordActionTitle").textContent = type === "invite"
    ? authenticationCopy.inviteTitle
    : authenticationCopy.recoveryTitle;
  byId("passwordActionButton").textContent = type === "invite" ? authenticationCopy.acceptInvite : authenticationCopy.updatePassword;
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = loginForm.querySelector("button[type=submit]");
  submit.disabled = true;
  setMessage(loginMessage, authenticationCopy.loginProgress, "progress");
  try {
    await login(byId("emailInput").value.trim(), byId("passwordInput").value);
    setMessage(loginMessage, "");
  } catch (error) {
    setMessage(loginMessage, authenticationCopy.loginFallback, "error", true);
  } finally {
    submit.disabled = false;
  }
});

byId("recoveryButton").addEventListener("click", async () => {
  const email = byId("emailInput").value.trim();
  if (!email) return setMessage(loginMessage, authenticationCopy.missingEmail, "error", true);
  try {
    await requestPasswordRecovery(email);
    setMessage(loginMessage, authenticationCopy.recoverySuccess, "success");
  } catch (error) {
    setMessage(loginMessage, authenticationCopy.recoveryFallback, "error", true);
  }
});

passwordActionForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const password = byId("newPasswordInput").value;
  try {
    if (inviteToken) await acceptInvite(inviteToken, password);
    else if (recoveryToken) await recoverPassword(recoveryToken, password);
    else await updateUser({ password });
    window.location.hash = "";
    window.location.reload();
  } catch (error) {
    setMessage(loginMessage, authenticationCopy.updatePasswordFallback, "error", true);
  }
});

stagesList.addEventListener("input", (event) => {
  const stageInput = event.target.closest("[data-stage-label]");
  if (stageInput) {
    const stage = model.stages.find((item) => item.id === stageInput.dataset.stageLabel);
    if (stage) stage.label = stageInput.value;
    return;
  }
  const groupInput = event.target.closest("[data-group-label]");
  if (groupInput) {
    const [stageId, groupId] = groupInput.dataset.groupLabel.split("|");
    const group = model.stages.find((stage) => stage.id === stageId)?.groups.find((entry) => entry.id === groupId);
    if (group) group.label = groupInput.value;
    return;
  }
  const sectionInput = event.target.closest("[data-section-label]");
  if (sectionInput) {
    const [stageId, groupId, sectionId] = sectionInput.dataset.sectionLabel.split("|");
    const group = model.stages.find((stage) => stage.id === stageId)?.groups.find((entry) => entry.id === groupId);
    const section = group?.sections.find((entry) => entry.id === sectionId);
    if (section) section.label = sectionInput.value;
  }
});

stagesList.addEventListener("change", (event) => {
  const enabled = event.target.closest("[data-stage-enabled]");
  if (enabled) { const restoreControl = rememberAdminControl(stagesList, enabled);
    const stage = model.stages.find((item) => item.id === enabled.dataset.stageEnabled);
    const required = stage && ["modules", "summary"].includes(stage.kind || stage.id);
    if (!stage || (required && !enabled.checked) || (enabled.checked && !stageItemIds(stage).length)) {
      if (stage) enabled.checked = stage.enabled;
      return;
    }
    stage.enabled = enabled.checked;
    renderAdminTabs(); restoreControl();
    return;
  }

  // Keep scalar selections in the draft even while another label is being
  // edited. The complete hierarchy is validated before publication.
  const groupSpan = event.target.closest("[data-group-span]");
  if (groupSpan) {
    const [stageId, groupId] = groupSpan.dataset.groupSpan.split("|");
    const group = model.stages.find((stage) => stage.id === stageId)?.groups.find((entry) => entry.id === groupId);
    const span = Number(groupSpan.value);
    if (group && hierarchyCore.COLUMN_SPANS.includes(span)) group.columnSpan = span;
    else if (group) groupSpan.value = String(group.columnSpan);
    return;
  }

  const sectionComponent = event.target.closest("[data-section-component]");
  if (sectionComponent) {
    const [stageId, groupId, sectionId] = sectionComponent.dataset.sectionComponent.split("|");
    const group = model.stages.find((stage) => stage.id === stageId)?.groups.find((entry) => entry.id === groupId);
    const section = group?.sections.find((entry) => entry.id === sectionId);
    const component = sectionComponent.value;
    if (section && hierarchyCore.COMPONENTS.includes(component)
      && presentationCore.componentSupportsBehavior(component, sectionBehavior(section))) section.component = component;
    else if (section) sectionComponent.value = section.component;
    return;
  }

  const sectionGroup = event.target.closest("[data-move-section-group]");
  if (sectionGroup) {
    const [stageId, sourceGroupId, sectionId] = sectionGroup.dataset.moveSectionGroup.split("|");
    const candidate = hierarchyEditor.moveSectionToGroup(model, stageId, sourceGroupId, sectionId, sectionGroup.value);
    commitHierarchy(candidate);
    return;
  }

  const itemTarget = event.target.closest("[data-move-hierarchy-item-target]");
  if (itemTarget) {
    placeItemAtTarget(itemTarget.dataset.moveHierarchyItemTarget, itemTarget.value);
    return;
  }

  const initialConfiguratorEntity = event.target.closest("[data-initial-configurator-entity]");
  if (initialConfiguratorEntity) {
    model.initialState.entities[initialConfiguratorEntity.dataset.initialConfiguratorEntity] = initialConfiguratorEntity.checked;
    return;
  }
  const initialViewerEntity = event.target.closest("[data-initial-viewer-entity]");
  if (initialViewerEntity) {
    model.initialState.viewerEntities[initialViewerEntity.dataset.initialViewerEntity] = initialViewerEntity.checked;
    return;
  }
  const nominalDimension = event.target.closest("[data-module-dimension]");
  if (nominalDimension) {
    const itemId = nominalDimension.dataset.moduleDimension;
    const axis = nominalDimension.dataset.dimensionAxis;
    const value = Number(nominalDimension.value);
    if (!Number.isFinite(value) || Math.abs(value * 10 - Math.round(value * 10)) > 1e-6 || value < 1 || value > 5000) {
      nominalDimension.value = String(model.moduleDimensions[itemId]?.[axis] || "");
      setMessage(saveMessage, nominalDimensionsCopy.invalidValueMessage, "error", true);
      return;
    }
    if (model.moduleDimensions[itemId] && ["width", "height", "depth"].includes(axis)) {
      model.moduleDimensions[itemId][axis] = value;
    }
    return;
  }
  const initialService = event.target.closest("[data-initial-service]");
  if (initialService) {
    const services = new Set(model.initialState.services);
    if (initialService.checked) services.add(initialService.dataset.initialService);
    else services.delete(initialService.dataset.initialService);
    model.initialState.services = [...services];
  }
});

stagesList.addEventListener("click", (event) => {
  const removeStage = event.target.closest("[data-remove-stage]");
  if (removeStage && !removeStage.disabled) {
    const candidate = structuredClone(model);
    const target = candidate.stages.find((stage) => stage.id === removeStage.dataset.removeStage);
    if (!target) return;
    candidate.stages = candidate.stages.filter((stage) => stage !== target);
    commitHierarchy(candidate);
    return;
  }

  const moveStage = event.target.closest("[data-move-stage]");
  if (moveStage) {
    const [stageId, direction] = moveStage.dataset.moveStage.split(":");
    commitHierarchy(hierarchyEditor.moveStage(model, stageId, Number(direction)));
    return;
  }

  const moveGroup = event.target.closest("[data-move-hierarchy-group]");
  if (moveGroup) {
    const [stageId, groupId, direction] = moveGroup.dataset.moveHierarchyGroup.split("|");
    commitHierarchy(hierarchyEditor.moveGroup(model, stageId, groupId, Number(direction)));
    return;
  }

  const moveSection = event.target.closest("[data-move-hierarchy-section]");
  if (moveSection) {
    const [stageId, groupId, sectionId, direction] = moveSection.dataset.moveHierarchySection.split("|");
    commitHierarchy(hierarchyEditor.moveSection(model, stageId, groupId, sectionId, Number(direction)));
    return;
  }

  const moveItem = event.target.closest("[data-move-hierarchy-item]");
  if (moveItem) {
    const [itemId, direction] = moveItem.dataset.moveHierarchyItem.split(":");
    commitHierarchy(hierarchyEditor.reorderItem(model, itemId, Number(direction)));
    return;
  }

  const placeItem = event.target.closest("[data-place-hierarchy-item]");
  if (placeItem) {
    const itemId = placeItem.dataset.placeHierarchyItem;
    const select = placeItem.closest(".hierarchy-pool-item")?.querySelector("[data-place-hierarchy-item-target]");
    if (select?.value) placeItemAtTarget(itemId, select.value);
    return;
  }

  const splitItem = event.target.closest("[data-split-hierarchy-item]");
  if (splitItem) {
    const label = window.prompt(hierarchyEditorCopy.newSectionPrompt, itemLabel(splitItem.dataset.stageId, splitItem.dataset.splitHierarchyItem));
    if (!label?.trim()) return;
    const stage = model.stages.find((entry) => entry.id === splitItem.dataset.stageId);
    const sectionIds = new Set((stage?.groups || []).flatMap((group) => group.sections.map((section) => section.id)));
    const sectionId = hierarchyEditor.uniqueId(sectionIds, label, "secao");
    const itemId = splitItem.dataset.splitHierarchyItem;
    const behavior = hierarchyCore.defaultSectionBehavior(stage, itemId, configurationCore, catalog, hierarchyDefaults) || itemBehavior(itemId);
    const candidate = hierarchyEditor.splitItemToSection(model, itemId, {
      sectionId,
      label: label.trim().slice(0, 40),
      behavior,
      component: presentationCore.componentForBehavior(behavior)
    });
    commitHierarchy(candidate);
    return;
  }

  const splitSection = event.target.closest("[data-split-hierarchy-section]");
  if (splitSection) {
    const [stageId, groupId, sectionId] = splitSection.dataset.splitHierarchySection.split("|");
    const stage = model.stages.find((entry) => entry.id === stageId);
    const section = stage?.groups.find((group) => group.id === groupId)?.sections.find((entry) => entry.id === sectionId);
    const label = window.prompt(hierarchyEditorCopy.newGroupPrompt, section?.label || hierarchyEditorCopy.newGroupDefault);
    if (!label?.trim()) return;
    const groupIds = new Set((stage?.groups || []).map((group) => group.id));
    const nextGroupId = hierarchyEditor.uniqueId(groupIds, label, "grupo");
    const candidate = hierarchyEditor.splitSectionToGroup(model, stageId, groupId, sectionId, {
      groupId: nextGroupId,
      label: label.trim().slice(0, 40),
      columnSpan: 1
    });
    commitHierarchy(candidate);
    return;
  }

  const mergeSection = event.target.closest("[data-merge-hierarchy-section]");
  if (mergeSection) {
    const [stageId, groupId, sectionId, direction] = mergeSection.dataset.mergeHierarchySection.split("|");
    const candidate = direction === "next"
      ? hierarchyEditor.mergeSectionIntoNext(model, stageId, groupId, sectionId)
      : hierarchyEditor.mergeSectionIntoPrevious(model, stageId, groupId, sectionId);
    commitHierarchy(candidate);
    return;
  }

  const mergeGroup = event.target.closest("[data-merge-hierarchy-group]");
  if (mergeGroup) {
    const [stageId, groupId, direction] = mergeGroup.dataset.mergeHierarchyGroup.split("|");
    const candidate = direction === "next"
      ? hierarchyEditor.mergeGroupIntoNext(model, stageId, groupId)
      : hierarchyEditor.mergeGroupIntoPrevious(model, stageId, groupId);
    commitHierarchy(candidate);
    return;
  }

  const removeItem = event.target.closest("[data-remove-hierarchy-item]");
  if (removeItem) {
    commitHierarchy(hierarchyEditor.removeItem(model, removeItem.dataset.removeHierarchyItem));
  }
});

persistHandlesButton.addEventListener("click", async () => {
  if (!lockEditorForPublication()) return;
  const publicationLock = editorPublicationState;
  let writeStarted = false;

  try {
    if (!publishedSource) throw new AdminPublicationError(publicationCopy.publishedSettingsNotLoaded);
    if (publishedSource.schemaVersion !== configurationCore.SCHEMA) throw new AdminPublicationError(publicationCopy.handlesRequireV3);
    const baseline = baselineHierarchyFor(publishedSource);
    const hasLocalDraft = JSON.stringify(model) !== JSON.stringify(baseline);
    if (hasLocalDraft) {
      const confirmed = window.confirm(
        publicationCopy.handlesConfirmation
      );
      if (!confirmed) {
        setMessage(saveMessage, publicationCopy.handlesCancelled);
        return;
      }
    }

    setMessage(saveMessage, publicationCopy.handlesRechecking, "progress");
    const freshResponse = await fetch("/api/configuration", { credentials: "same-origin", cache: "no-store" });
    if (!isCurrentPublication(publicationLock)) return;
    if (!freshResponse.ok) throw new AdminPublicationError(publicationCopy.configurationReadFailed);
    const fresh = await freshResponse.json();
    if (!isCurrentPublication(publicationLock)) return;

    if (JSON.stringify(fresh) !== JSON.stringify(publishedSource)) {
      publishedSource = structuredClone(fresh);
      model = baselineHierarchyFor(fresh); markAdminDraftBaseline(model, () => model);
      refreshHandlesRepairState();
      renderAdminTabs();
      throw new AdminPublicationError(publicationCopy.handlesReloadBeforeRetry);
    }

    const plan = handlesRepairPlan(fresh);
    if (!plan?.ok) throw new AdminPublicationError(plan?.code === "unsupported_source" ? publicationCopy.handlesRequireV3 : publicationCopy.handlesPlanFallback);
    if (!plan.needed) {
      publishedSource = structuredClone(fresh);
      model = baselineHierarchyFor(fresh); markAdminDraftBaseline(model, () => model);
      refreshHandlesRepairState();
      renderAdminTabs();
      setMessage(saveMessage, publicationCopy.handlesAlreadyPersisted, "success");
      return;
    }

    const delta = legacyStageRepair.verifyHandlesOnlyDelta(fresh, plan.candidate, configurationCore.SCHEMA);
    if (!delta.ok) throw new AdminPublicationError(publicationCopy.handlesDeltaFallback);

    const validationErrors = configurationCore.validateConfiguratorSettings(plan.candidate, catalog, priceBook, scene);
    if (validationErrors.length) throw new AdminPublicationError(publicationCopy.compatiblePayloadRejected);

    setMessage(saveMessage, publicationCopy.handlesPersisting, "progress");
    writeStarted = true;
    const response = await requestPublication({
      method: "PUT",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-Configuration-Operation": "persist-handles-all"
      },
      body: JSON.stringify(plan.candidate)
    });
    if (!isCurrentPublication(publicationLock)) return;
    const payload = await publicationPayload(response);
    if (!isCurrentPublication(publicationLock)) return;
    if (response.status === 401 || response.status === 403) throw new AdminPublicationError(publicationCopy.handlesForbidden);
    if (response.status === 409) throw new AdminPublicationError(publicationCopy.handlesConflict);
    if (!response.ok) throw new AdminPublicationError(publicationResponseFailure(response, payload, publicationCopy.handlesWriteFallback));

    const expected = configurationCore.normalizeConfiguratorSettings(plan.candidate, catalog, priceBook, scene);
    expected.revision = fresh.revision + 1;
    if (JSON.stringify(payload) !== JSON.stringify(expected)) {
      throw new AdminPublicationError(publicationCopy.handlesWriteMismatch);
    }

    const readbackResponse = await requestPublication({ credentials: "same-origin", cache: "no-store" });
    if (!isCurrentPublication(publicationLock)) return;
    if (!readbackResponse.ok) throw new AdminPublicationError(publicationCopy.handlesReadbackFailed);
    const readback = await readbackResponse.json().catch(() => { throw new AdminPublicationError(publicationCopy.publicationOutcomeUnknown); });
    if (!isCurrentPublication(publicationLock)) return;
    if (JSON.stringify(readback) !== JSON.stringify(expected)) {
      throw new AdminPublicationError(publicationCopy.handlesReadbackMismatch);
    }

    publishedSource = structuredClone(readback);
    model = baselineHierarchyFor(readback); markAdminDraftBaseline(model, () => model);
    setAdminRevisionLabel(model.revision);
    refreshHandlesRepairState();
    renderAdminTabs();
    setMessage(
      saveMessage,
      hasLocalDraft ? publicationCopy.handlesPersistedWithDraft : publicationCopy.handlesPersisted,
      "success"
    );
  } catch (error) {
    if (isCurrentPublication(publicationLock)) setMessage(saveMessage, publicationFeedback(error, writeStarted ? publicationCopy.publicationOutcomeUnknown : publicationCopy.handlesFailureFallback), "error", true);
  } finally {
    unlockEditorAfterPublication(publicationLock);

  }
});

// A failed or superseded read must never replace the current draft.
byId("reloadPublishedButton").addEventListener("click", async () => {
  if (editorPublicationState || !publishedSource || !model) return;
  if (hasAdminDraft() && !window.confirm("Descartar o rascunho da configuração e carregar a publicação atual? As alterações de campanhas e recursos comerciais não serão descartadas.")) return;
  if (!lockEditorForPublication()) return;
  const lock = editorPublicationState;
  setMessage(saveMessage, "Carregando a publicação atual…", "progress");
  try {
    const response = await fetch("/api/configuration", { credentials: "same-origin", cache: "no-store" });
    if (!isCurrentPublication(lock)) return;
    if (!response.ok) throw new Error("read_failed");
    const source = await response.json();
    if (!isCurrentPublication(lock)) return;
    if (![hierarchyCore.SCHEMA, configurationCore.SCHEMA].includes(source?.schemaVersion)) throw new Error("invalid_schema");
    const candidate = baselineHierarchyFor(source);
    if (hierarchyErrors(candidate).length) throw new Error("invalid_configuration");
    clearConfigurationRecovery();
    publishedSource = structuredClone(source);
    model = candidate;
    // Drop invalid input text as well as model edits only after a successful read.
    pricingList.replaceChildren();
    renderAdminTabs();
    markAdminDraftBaseline(model, () => model);
    setAdminRevisionLabel(model.revision);
    refreshHandlesRepairState();
    setMessage(saveMessage, "Publicação recarregada. Nenhuma alteração foi publicada.", "success");
  } catch {
    if (isCurrentPublication(lock)) setMessage(saveMessage, "Não foi possível recarregar a publicação. O rascunho foi preservado.", "error", true);
  } finally {
    unlockEditorAfterPublication(lock);
  }
});

saveButton.addEventListener("click", async () => {
  if (editorPublicationState) return;
  let publicationLock = null;
  let writeStarted = false;
  try {
    if (!validatePricingInputs()) return;
    const hierarchyValidation = hierarchyErrors(model);
    if (hierarchyValidation.length) throw new AdminPublicationError(publicationCopy.compatiblePayloadRejected);
    if (!publishedSource) throw new AdminPublicationError(publicationCopy.publishedSettingsNotLoaded);
    if (!lockEditorForPublication()) return;
    publicationLock = editorPublicationState;
    if (publishedSource.schemaVersion === hierarchyCore.SCHEMA) {
      if (model.revision !== publishedSource.revision) {
        throw new AdminPublicationError(publicationCopy.hierarchyRevisionMismatch);
      }
      const candidate = hierarchyCore.normalize(model);
      const expected = hierarchyCore.normalize({
        ...structuredClone(candidate), revision: publishedSource.revision + 1
      });
      setMessage(saveMessage, publicationCopy.hierarchyPublishing, "progress");
      writeStarted = true;
      const response = await requestPublication({
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(candidate)
      });
      if (!isCurrentPublication(publicationLock)) return;
      const payload = await publicationPayload(response);
      if (!isCurrentPublication(publicationLock)) return;
      if (response.status === 401 || response.status === 403) {
        throw new AdminPublicationError(publicationCopy.publishForbidden);
      }
      if (response.status === 409 && payload?.error !== "readback_etag_mismatch") {
        offerConfigurationRecovery();
        throw new AdminPublicationError(publicationCopy.publishConflict);
      }
      if (!response.ok) throw new AdminPublicationError(publicationResponseFailure(response, payload, publicationCopy.hierarchyPublishFallback));
      if (JSON.stringify(payload) !== JSON.stringify(expected)) {
        throw new AdminPublicationError(publicationCopy.hierarchyWriteMismatch);
      }

      const readbackResponse = await requestPublication({
        credentials: "same-origin", cache: "no-store"
      });
      if (!isCurrentPublication(publicationLock)) return;
      if (!readbackResponse.ok) {
        throw new AdminPublicationError(publicationCopy.hierarchyReadbackFailed);
      }
      const readback = await readbackResponse.json().catch(() => { throw new AdminPublicationError(publicationCopy.publicationOutcomeUnknown); });
      if (!isCurrentPublication(publicationLock)) return;
      if (JSON.stringify(readback) !== JSON.stringify(expected)) {
        throw new AdminPublicationError(publicationCopy.hierarchyReadbackMismatch);
      }
      publishedSource = structuredClone(readback);
      model = baselineHierarchyFor(readback); markAdminDraftBaseline(model, () => model);
      setAdminRevisionLabel(model.revision);
      refreshHandlesRepairState();
      renderAdminTabs();
      setMessage(saveMessage, publicationCopy.hierarchyPublished, "success");
      return;
    }

    if (publishedSource.schemaVersion !== configurationCore.SCHEMA) {
      throw new AdminPublicationError(publicationCopy.incompatibleSchema);
    }

    const projection = hierarchyCore.projectToLegacy(
      model,
      configurationCore,
      flowCore,
      catalog,
      priceBook,
      scene,
      hierarchyDefaults
    );
    if (!projection.ok) {
      if (projection.code === "hierarchy_requires_publication") {
        setMessage(
          saveMessage,
          publicationCopy.hierarchyDraftBlocked,
          "error", true
        );
        return;
      }
      if (projection.code === "pricing_requires_publication") {
        setMessage(
          saveMessage,
          publicationCopy.pricePublicationBlocked,
          "error", true
        );
        return;
      }
      throw new AdminPublicationError(publicationCopy.hierarchyProjectionFallback);
    }

    setMessage(saveMessage, publicationCopy.compatiblePublishing, "progress");
    writeStarted = true;
    const response = await requestPublication({
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(projection.value)
    });
    if (!isCurrentPublication(publicationLock)) return;
    if (response.status === 401 || response.status === 403) throw new AdminPublicationError(publicationCopy.publishForbidden);
    if (response.status === 409) { const conflict = await response.clone().json().catch(() => null); if (conflict?.error !== "readback_etag_mismatch") throw new AdminPublicationError(publicationCopy.publishConflict); }
    const payload = await publicationPayload(response);
    if (!isCurrentPublication(publicationLock)) return;
    if (!response.ok) { if (payload?.error === "publication_outcome_unknown" || payload?.error?.startsWith("readback_") || payload?.error === "write_etag_missing") throw new AdminPublicationError(publicationCopy.publicationOutcomeUnknown);
      if (payload?.error === "hierarchy_publication_required") throw new AdminPublicationError(publicationCopy.hierarchyCheckpointBlocked);
      throw new AdminPublicationError(publicationResponseFailure(response, payload, publicationCopy.compatiblePayloadRejected));
    }
    model = hierarchyCore.upgrade(await confirmLegacyPublication(payload, projection.value, publishedSource, publicationLock), configurationCore, flowCore, catalog, priceBook, scene, hierarchyDefaults); markAdminDraftBaseline(model, () => model);
    publishedSource = structuredClone(payload);
    setAdminRevisionLabel(model.revision);
    refreshHandlesRepairState();
    setMessage(saveMessage, publicationCopy.compatiblePublished, "success");
    renderAdminTabs();
  } catch (error) {
    if (!publicationLock || isCurrentPublication(publicationLock)) setMessage(saveMessage, publicationFeedback(error, writeStarted ? publicationCopy.publicationOutcomeUnknown : publicationCopy.publicationFailureFallback), "error", true);
  } finally {
    unlockEditorAfterPublication(publicationLock);
  }
});

onAuthChange((_event, user) => { handleAdminAuthChange(user); });

async function initializeAdminAccess() {
  const session = adminViewRun;
  try {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const recovery = hash.get("recovery_token");
    if (recovery) showPasswordAction("recovery", recovery);
    else {
      const callback = await handleAuthCallback();
      if (session !== adminViewRun) return;
      if (callback?.type === "invite") showPasswordAction(callback.type, callback.token);
      else {
        const user = await getUser();
        if (session === adminViewRun) await showUser(user);
      }
    }
  } catch (error) {
    if (session !== adminViewRun) return;
    setMessage(loginMessage, authenticationCopy.accessInitializationFallback, "error", true);
    let user = null;
    try { user = await getUser(); } catch { /* Session remains signed out. */ }
    if (session === adminViewRun) await showUser(user);
  }
}

let editorPublicationState = null;

function lockEditorForPublication() {
  if (editorPublicationState) return false;
  const focused = editorPanel.contains(document.activeElement) ? document.activeElement : null;
  const enabled = [...editorPanel.querySelectorAll("button, input, select, textarea")]
    .filter(control => !control.disabled);
  editorPublicationState = { focused, enabled, runId: adminViewRun };
  for (const control of enabled) control.disabled = true;
  editorPanel.setAttribute("aria-busy", "true");
  return true;
}

function isCurrentPublication(lock) {
  return Boolean(lock && editorPublicationState === lock && lock.runId === adminViewRun);
}

function unlockEditorAfterPublication(lock, restoreFocus = true) {
  if (!lock || editorPublicationState !== lock) return;
  const { focused, enabled } = editorPublicationState;
  for (const control of enabled) if (control.isConnected) control.disabled = false;
  editorPanel.removeAttribute("aria-busy");
  editorPublicationState = null;
  if (restoreFocus && focused?.isConnected && !focused.disabled && document.activeElement === document.body) {
    focused.focus({ preventScroll: true });
  }
}

void initializeAdminAccess();

// Structural edits can continue while a label is being replaced. Publication
// still validates the original draft, including every label.
function hierarchyStructureValidationCandidate(candidate) {
  const validation = structuredClone(candidate);
  const allowEmptyDraftLabel = (entry) => {
    if (typeof entry.label === "string" && !entry.label.trim()) entry.label = "Rascunho";
  };
  for (const stage of validation.stages) {
    allowEmptyDraftLabel(stage);
    for (const group of stage.groups) {
      allowEmptyDraftLabel(group);
      for (const section of group.sections) allowEmptyDraftLabel(section);
    }
  }
  return validation;
}

// Provider diagnostics are not user-facing copy. A server failure may follow a write.
class AdminPublicationError extends Error {}

function publicationFeedback(error, fallback) {
  return error instanceof AdminPublicationError ? error.message : fallback;
}

function publicationResponseFailure(response, payload, fallback) {
  const code = typeof payload?.error === "string" ? payload.error : "";
  if (response.status >= 500 || code === "publication_outcome_unknown" ||
      code.startsWith("readback_") || code === "write_etag_missing") {
    return publicationCopy.publicationOutcomeUnknown;
  }
  if (code === "published_configuration_unavailable") return publicationCopy.configurationReadFailed;
  return fallback;
}

// An unreadable successful response cannot confirm a committed write.
async function publicationPayload(response) {
  try {
    const payload = await response.json();
    if (payload !== null || !response.ok) return payload;
  } catch {
    if (!response.ok) return null;
  }
  throw new AdminPublicationError(publicationCopy.publicationOutcomeUnknown);
}

// A transport failure can happen after the server has committed a write.
async function requestPublication(options) {
  try { return await fetch("/api/configuration", options); }
  catch { throw new AdminPublicationError(publicationCopy.publicationOutcomeUnknown); }
}

function beginAdminView(user) {
  const runId = ++adminViewRun;
  const owner = activeAdminOwner = user && isAdmin(user) ? (user.id ? "id:" + user.id : user.email ? "email:" + user.email.toLowerCase() : user) : null;
  if (adminBootstrapSession.select(owner) || !owner) {
    clearConfigurationRecovery();
  resetCampaignEditor();
    resetCommercialResources();
    priceBook = null;
    catalogPricing = null;
    publishedSource = null;
    model = null;
  }
  return runId;
}


// Preserve the active control while editing. Refresh dependent labels when
// switching Admin tabs, after the browser has completed the focus transition.
let materialPresentationDirty = false;
function updateMaterialPresentation(card, material) {
  materialPresentationDirty = true;
  card.querySelector("h2").textContent = material.label;
  card.querySelector(".material-chip").style.backgroundColor = material.color || "transparent";
  const preview = card.querySelector(".material-texture-preview");
  if (preview) preview.alt = materialAvailabilityCopy.texturePreviewAlt.replace("{material}", () => material.label);
}
function refreshMaterialPresentation() {
  if (!materialPresentationDirty || !model) return;
  renderFinishes();
  renderMaterialGroups();
  renderPricing();
  materialPresentationDirty = false;
}

// Rendering updates related material controls together. Restore the operated
// control and its disclosure so keyboard users can continue editing.
function rememberMaterialControl(root, control) {
  const attributes = control.getAttributeNames().filter((name) => name.startsWith("data-"))
    .map((name) => [name, control.getAttribute(name)]);
  if (!attributes.length) return () => {};
  const materialId = control.closest("article[data-material-id]")?.dataset.materialId;
  const wasOpen = Boolean(control.closest("details")?.open);
  const hadFocus = document.activeElement === control;
  return () => {
    const scope = materialId
      ? [...root.querySelectorAll("article[data-material-id]")].find((card) => card.dataset.materialId === materialId)
      : root;
    const replacement = [...(scope?.querySelectorAll("input, select, textarea") || [])]
      .find((candidate) => candidate.tagName === control.tagName
        && attributes.every(([name, value]) => candidate.getAttribute(name) === value));
    if (!replacement) return;
    if (wasOpen && replacement.closest("details")) replacement.closest("details").open = true;
    if (hadFocus && !replacement.disabled && document.activeElement === document.body) {
      replacement.focus({ preventScroll: true });
    }
  };
}

var activeAdminOwner;
var adminSuspended;
var adminRestoring;
var suspendedEditorReady;
var suspendedPublication;

function adminOwner(user) {
  return user && isAdmin(user) ? (user.id ? "id:" + user.id : user.email ? "email:" + user.email.toLowerCase() : user) : null;
}
function handleAdminAuthChange(user) {
  if (adminSuspended) {
    ++adminViewRun;
    adminBootstrapSession.select(null);
    if (adminOwner(user) !== activeAdminOwner) {
      activeAdminOwner = null;
      suspendedEditorReady = false;
      priceBook = catalogPricing = publishedSource = model = null;
    }
    if (adminRestoring) void restoreAdminView();
    return;
  }
  void showUser(user);
}

// A cached editor must be hidden before navigation and reauthorized on return.
// Preserve its draft only when the principal and both published inputs match.
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) return;
  adminSuspended = true;
  adminRestoring = false;
  suspendedEditorReady = !editorPanel.hidden && Boolean(model && publishedSource && activeAdminOwner);
  suspendedPublication = Boolean(editorPublicationState);
  ++adminViewRun;
  adminBootstrapSession.select(null);
  unlockEditorAfterPublication(editorPublicationState, false);
  editorPanel.hidden = true;
  adminServiceError.hidden = true;
  deniedPanel.hidden = true;
});

window.addEventListener("pageshow", (event) => {
  if (event.persisted && adminSuspended) void restoreAdminView();
});

async function restoreAdminView() {
  adminRestoring = true;
  const runId = ++adminViewRun;
  let user = null;
  try { user = await getUser(); } catch { /* Require a confirmed session. */ }
  if (runId !== adminViewRun) return;
  if (!suspendedEditorReady || !user || adminOwner(user) !== activeAdminOwner) {
    adminSuspended = adminRestoring = false;
    await showUser(user);
    return;
  }
  try {
    const previousPriceBook = JSON.stringify(priceBook);
    adminBootstrapSession.select(activeAdminOwner);
    await ensureAdminData();
    if (runId !== adminViewRun) return;
    const response = await fetch("/api/configuration", { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) throw new Error(adminLoadCopy.configurationLoadFailure);
    const fresh = await response.json();
    if (runId !== adminViewRun) return;
    if (suspendedPublication) throw new Error(publicationCopy.publicationOutcomeUnknown);
    if (JSON.stringify(fresh) !== JSON.stringify(publishedSource) || JSON.stringify(priceBook) !== previousPriceBook) {
      throw new Error(publicationCopy.publishConflict);
    }
    adminSuspended = adminRestoring = false;
    editorPanel.hidden = false;
  } catch (error) {
    if (runId !== adminViewRun) return;
    adminSuspended = adminRestoring = false;
    showAdminLoadError(error, runId);
  }
}

function showAdminLoadError(error, runId) {
  if (runId !== adminViewRun) return;
  adminServiceError.hidden = false;
  setMessage(adminServiceError, adminLoadErrorMessage(error), "error");
  if (error instanceof AdminBootstrapRequestError && error.code === "forbidden") return;
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "button button--secondary";
  retry.textContent = adminLoadCopy.retryLoad;
  retry.addEventListener("click", async () => {
    const restoreFocus = document.activeElement === retry; retry.disabled = true;
    let currentUser = null;
    try { currentUser = await getUser(); } catch { /* Session requires a fresh check. */ }
    if (runId === adminViewRun) { await showUser(currentUser); restoreAdminRetryFocus(restoreFocus, runId + 1); }
  }, { once: true });
  adminServiceError.append(document.createTextNode(" "), retry);
}


// Restore focus to the same control after rebuilding its owning panel.
function rememberAdminControl(root, control, ownerAttribute = null) {
  const attributes = control.getAttributeNames().filter((name) => name.startsWith("data-"))
    .map((name) => [name, control.getAttribute(name)]);
  const owner = ownerAttribute ? control.closest("[" + ownerAttribute + "]")?.getAttribute(ownerAttribute) : null;
  const hadFocus = document.activeElement === control;
  return () => {
    if (!hadFocus || !attributes.length || document.activeElement !== document.body) return;
    const scope = ownerAttribute
      ? [...root.querySelectorAll("[" + ownerAttribute + "]")].find((item) => item.getAttribute(ownerAttribute) === owner)
      : root;
    const replacement = [...(scope?.querySelectorAll("input, select, textarea") || [])]
      .find((item) => item.tagName === control.tagName
        && attributes.every(([name, value]) => item.getAttribute(name) === value));
    if (replacement && !replacement.disabled) replacement.focus({ preventScroll: true });
  };
}

// A hierarchy edit can move or remove its initiating control. Keep focus in
// the edited stage, falling back to its name when the action no longer exists.
function rememberHierarchyControl() {
  const control = document.activeElement;
  if (!control || !stagesList.contains(control)) return () => {};
  const attributes = control.getAttributeNames().filter((name) => name.startsWith("data-"))
    .map((name) => [name, control.getAttribute(name)]);
  const stageId = control.closest("[data-hierarchy-stage]")?.dataset.hierarchyStage;
  const groupId = control.closest("[data-hierarchy-group]")?.dataset.hierarchyGroup;
  const sectionId = control.closest("[data-hierarchy-section]")?.dataset.hierarchySection;
  const stageIndex = [...stagesList.querySelectorAll("[data-hierarchy-stage]")]
    .findIndex((stage) => stage.dataset.hierarchyStage === stageId);
  return () => {
    if (document.activeElement !== document.body) return;
    const exact = [...stagesList.querySelectorAll("button, input, select")]
      .find((item) => item.tagName === control.tagName && !item.disabled && attributes.length
        && attributes.every(([name, value]) => item.getAttribute(name) === value));
    const findValue = (attribute, value) => [...stagesList.querySelectorAll("[" + attribute + "]")]
      .find((item) => item.getAttribute(attribute) === value);
    const stages = [...stagesList.querySelectorAll("[data-hierarchy-stage]")];
    const fallbackStage = stages[Math.min(Math.max(stageIndex, 0), stages.length - 1)]?.dataset.hierarchyStage;
    const fallback = (sectionId && findValue("data-section-label", [stageId, groupId, sectionId].join("|")))
      || (groupId && findValue("data-group-label", [stageId, groupId].join("|")))
      || findValue("data-stage-label", stageId || fallbackStage)
      || findValue("data-stage-label", fallbackStage)
      || byId("addStageButton");
    (exact || fallback)?.focus({ preventScroll: true });
  };
}

function adminLoadErrorMessage(error) {
  const failures = adminLoadCopy.bootstrapFailures;
  if (error instanceof AdminBootstrapRequestError && Object.prototype.hasOwnProperty.call(failures, error.code)) {
    return failures[error.code];
  }
  const messages = [adminLoadCopy.configurationLoadFailure, adminLoadCopy.configurationNotPublished, publicationCopy.publicationOutcomeUnknown, publicationCopy.publishConflict];
  return messages.includes(error?.message) ? error.message : adminLoadCopy.adminDataLoadFallback;
}

function materialCountLabel(count, forms) {
  return `${count} ${count === 1 ? forms.one : forms.other}`;
}

function repeatAdminMessage(element, message, kind, blocking = false) {
  element.dataset.kind = kind;
  const updates = repeatAdminMessage.updates ||= new WeakMap();
  const previous = updates.get(element);
  const update = { message, announcer: previous?.announcer };
  updates.set(element, update);
  if (update.announcer) {
    update.announcer.setAttribute("role", element.getAttribute?.("role") === "alert" ? "alert" : "status");
    update.announcer.textContent = "";
  }
  if (message && previous?.message === message) {
    if (!update.announcer) {
      update.announcer = element.ownerDocument.createElement("span");
      update.announcer.setAttribute("role", element.getAttribute?.("role") === "alert" ? "alert" : "status");
      update.announcer.setAttribute("aria-atomic", "true");
      update.announcer.style.cssText = "position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0";
      element.ownerDocument.body.append(update.announcer);
    }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (updates.get(element) === update) update.announcer.textContent = message;
    }));
  }
}

function syncAdminFeedbackPriority(element, blocking) {
  if (!element.setAttribute) return;
  if (blocking) {
    element.setAttribute("role", "alert");
    element.setAttribute("aria-live", "assertive");
    element.dataset.feedbackBlocking = "true";
  } else if (element.dataset.feedbackBlocking === "true") {
    element.setAttribute("role", "status");
    element.setAttribute("aria-live", "polite");
    delete element.dataset.feedbackBlocking;
  }
}

// A successful response alone cannot confirm the legacy publication.
async function confirmLegacyPublication(payload, candidate, previous, publicationLock) {
  const unknown = () => new AdminPublicationError(publicationCopy.publicationOutcomeUnknown);
  const expected = configurationCore.normalizeConfiguratorSettings(candidate, catalog, priceBook, scene);
  expected.revision = previous.revision + 1;
  if (JSON.stringify(payload) !== JSON.stringify(expected)) throw unknown();
  const response = await requestPublication({ credentials: "same-origin", cache: "no-store" });
  if (!response.ok) throw unknown();
  const readback = await publicationPayload(response);
  if (!isCurrentPublication(publicationLock) || JSON.stringify(readback) !== JSON.stringify(expected)) throw unknown();
  return readback;
}

// Preserve invalid price text across unrelated editor renders until it is corrected.
function pricingDraftKey(input) {
  return JSON.stringify([input.dataset.priceRole, input.dataset.priceId, input.dataset.priceType]);
}
function captureInvalidPricingDrafts(root) {
  return new Map([...root.querySelectorAll('input[data-price-role][aria-invalid="true"]')]
    .map((input) => [pricingDraftKey(input), input.value]));
}
function restoreInvalidPricingDrafts(root, drafts) {
  for (const input of root.querySelectorAll("input[data-price-role]")) {
    const key = pricingDraftKey(input);
    if (!drafts.has(key)) continue;
    input.value = drafts.get(key);
    setPricingInputError(input, pricingInputError(input));
  }
}

function restoreAdminRetryFocus(restoreFocus, runId) {
  if (!restoreFocus || runId !== adminViewRun || document.activeElement !== document.body) return;
  if (!adminServiceError.hidden) {
    const retry = adminServiceError.querySelector("button");
    if (retry) retry.focus();
    else {
      adminServiceError.tabIndex = -1;
      adminServiceError.focus();
    }
  } else if (!editorPanel.hidden) {
    byId("adminEditorHeading")?.focus();
  }
}

// Keep keyboard focus in the rule editor after its removal button disappears.
function rememberRemovedRuleFocus(button, list, cardSelector, addButtonId) {
  const index = [...list.querySelectorAll(cardSelector)].indexOf(button.closest(cardSelector));
  const hadFocus = document.activeElement === button;
  return () => {
    if (!hadFocus || document.activeElement !== document.body) return;
    const cards = list.querySelectorAll(cardSelector);
    const neighbor = cards[Math.min(index, cards.length - 1)];
    (neighbor?.querySelector("select") || byId(addButtonId))?.focus();
  };
}

// Keep keyboard focus in the material library after its removal button disappears.
function rememberRemovedMaterialFocus(button) {
  const index = model.materials.findIndex((material) => material.id === button.dataset.removeMaterial);
  const hadFocus = document.activeElement === button;
  return () => {
    if (!hadFocus || document.activeElement !== document.body) return;
    const neighbor = model.materials[Math.min(index, model.materials.length - 1)];
    const card = [...materialsList.querySelectorAll("article[data-material-id]")]
      .find((item) => item.dataset.materialId === neighbor?.id);
    (card?.querySelector("[data-material-label]") || byId("addMaterialButton"))?.focus();
  };
}
