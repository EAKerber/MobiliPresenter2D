"use strict";

const campaign = require("./campaign-contract.js");
const bindings = require("./campaign-scene-bindings.js");
const configuration = require("./configuration.js");
const administration = require("./administration-v5.js");
const flow = require("./flow-model.js");
const defaultHierarchy = require("../data/hierarchy-defaults.js");
const defaultCatalog = require("../data/catalog-data.js");
const defaultPriceBook = require("../data/mock-price-book.js");
const defaultScene = require("../data/scene-data.js");
const projection = require("./public-module-projection.js");
const pricingContract = require("./pricing-contract.js");
require("./pricing.js");
require("./visibility.js");
const pricing = globalThis.CasaModulesPricing;
const visibility = globalThis.CasaModulesVisibility;

const fail = code => ({ ok: false, code });
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);

// All inputs except selection and state come from verified server publications.
// Prices, dependencies, allowed modules and time are resolved on the server.
// Construct only from server-owned, reviewed scene resources. Request data
// cannot select a resource bundle or replace the physical scene registry.
function createConfigurationResolver({ scene, catalog, priceBook, hierarchy, sceneBindings = bindings }) {
  if (!scene || !catalog || !priceBook || !hierarchy || typeof sceneBindings?.resolve !== "function") {
    throw new TypeError("Complete scene resources required");
  }
  function resolveConfiguration({ campaignCatalog, selection, at, state, published }) {
  try {
    const context = campaign.resolveCampaignContext(campaignCatalog, selection, at);
    if (!context.ok) return context;
    const binding = sceneBindings.resolve(context.collectionId, context.collectionRevision, context.sceneId, context.sceneVersion);
    if (!binding || binding.sceneId !== scene.id || binding.manifestVersion !== scene.manifestVersion) return fail("scene_unavailable");
    if (published?.schemaVersion !== administration.SCHEMA
      || administration.validate(published, configuration, catalog, priceBook, scene).length) return fail("published_configuration_invalid");
    const publicData = projection.project(published, catalog, scene);
    const moduleIds = new Set(publicData.modules.map(item => item.id));
    const collectionIds = new Set(context.modules.map(item => item.id));
    const sceneIds = new Set(scene.entities.map(item => item.id));
    const normalizedFlow = flow.normalizeFlow(published, configuration.itemRegistry(catalog), hierarchy);
    if (!record(state) || state.schemaVersion !== "ViewerState2D 2.2" || !record(state.visibilityByEntity)
      || !record(state.globalSelections) || !record(state.localSelections?.finishByEntityId)) return fail("invalid_state");
    if (Object.keys(state.visibilityByEntity).length !== sceneIds.size) return fail("invalid_visibility");
    const structuralDefaults = new Set(scene.defaultConfiguration.visible);
    for (const [id, visible] of Object.entries(state.visibilityByEntity)) {
      if (!sceneIds.has(id) || typeof visible !== "boolean") return fail("invalid_visibility");
      const entity = scene.entities.find(item => item.id === id);
      // Structural layers are derived from the scene and its dependencies.
      // A caller cannot remove a fixed part to obtain a different estimate.
      if (!entity.controllable && visible !== structuralDefaults.has(id)) return fail("invalid_visibility");
      if (visible && entity.kind === "module" && (!moduleIds.has(id) || !collectionIds.has(id))) return fail("module_not_available");
      if (visible && entity.kind === "lighting" && !flow.itemAvailable(normalizedFlow, id)) return fail("selection_not_available");
    }
    const selected = state.globalSelections;
    const finishes = new Set(publicData.publicState.availableFinishes.map(item => item.id));
    const handles = new Set(["none", ...(published.handleProducts || []).filter(item => item.enabled !== false).map(item => item.id)]);
    const stones = new Set(["stone-existing", ...(published.materialGroups?.find(item => item.id === "stone-all")?.materialIds || [])]);
    const services = new Set(catalog.services.filter(item => flow.itemAvailable(normalizedFlow, item.id)).map(item => item.id));
    if (!finishes.has(selected.finishId) || !handles.has(selected.handleId) || !stones.has(selected.stonePackageId)
      || !Array.isArray(selected.serviceIds) || new Set(selected.serviceIds).size !== selected.serviceIds.length
      || selected.serviceIds.some(id => !services.has(id))) return fail("selection_not_available");
    for (const [id, finish] of Object.entries(state.localSelections.finishByEntityId)) {
      const local = published.finishes.find(item => item.id === finish && item.enabled === true
        && item.scope === "local" && item.moduleIds.includes(id));
      if (!moduleIds.has(id) || !collectionIds.has(id) || !local) return fail("selection_not_available");
    }
    const clean = { schemaVersion: state.schemaVersion, visibilityByEntity: { ...state.visibilityByEntity },
      globalSelections: { finishId: selected.finishId, handleId: selected.handleId,
        stonePackageId: selected.stonePackageId, serviceIds: [...selected.serviceIds] },
      localSelections: { finishByEntityId: { ...state.localSelections.finishByEntityId } } };
    const effective = configuration.resolveEventState(scene, clean, published.events, published.dependencies);
    const active = id => Object.hasOwn(effective.visibilityByEntity, id)
      ? effective.visibilityByEntity[id] : effective.globalSelections.serviceIds.includes(id);
    for (const entity of scene.entities) {
      if (!active(entity.id)) continue;
      if ((entity.kind === "module" && (!moduleIds.has(entity.id) || !collectionIds.has(entity.id)))
        || (entity.kind === "lighting" && !flow.itemAvailable(normalizedFlow, entity.id))
        || configuration.requirementsForEntity(scene, entity.id, published.dependencies).some(id => !active(id))) {
        return fail("selection_requirements_unmet");
      }
    }
    if (effective.globalSelections.serviceIds.some(id => !services.has(id))) return fail("selection_not_available");
    const visible = visibility.resolveVisibility(scene, effective);
    if (!context.modules.some(module => visible[module.id]?.visible)) return fail("empty_configuration");
    const estimate = campaign.calculateCampaignEstimate(context, scene, effective, catalog, visible, pricing, {}, sceneBindings);
    if (estimate.status !== "estimate") return fail("price_unavailable");
    return { ok: true, context: { ...context, administrationRevision: published.revision }, state: effective, estimate };
  } catch (error) {
    return fail("configuration_unavailable");
  }
  }
  return Object.freeze({ resolveConfiguration });
}

// The server supplies the reviewed resources at startup. The request can
// select a published source version but cannot register or replace resources.
function createSceneConfigurationResolver(resources) {
  if (!Array.isArray(resources) || !resources.length) throw new TypeError("Reviewed scenes required");
  const sceneBindings = bindings.createRegistry(resources.map(resource => ({
    sourceSceneId: resource.sourceSceneId, sourceSceneVersion: resource.sourceSceneVersion,
    sceneId: resource.scene?.id, manifestVersion: resource.scene?.manifestVersion
  })));
  const resolvers = new Map(resources.map(resource => [resource.sourceSceneId + "@" + resource.sourceSceneVersion,
    createConfigurationResolver({ ...resource, sceneBindings })]));
  function resolveConfiguration(input) {
    try {
      const context = campaign.resolveCampaignContext(input?.campaignCatalog, input?.selection, input?.at);
      if (!context.ok) return context;
      const resolver = resolvers.get(context.sceneId + "@" + context.sceneVersion);
      return resolver ? resolver.resolveConfiguration(input) : fail("scene_unavailable");
    } catch {
      return fail("configuration_unavailable");
    }
  }
  return Object.freeze({ resolveConfiguration });
}

const { resolveConfiguration } = createSceneConfigurationResolver([{ sourceSceneId: "kitchen-scene", sourceSceneVersion: 1,
  scene: defaultScene, catalog: defaultCatalog, priceBook: defaultPriceBook, hierarchy: defaultHierarchy }]);
module.exports = Object.freeze({ resolveConfiguration, createConfigurationResolver, createSceneConfigurationResolver });
