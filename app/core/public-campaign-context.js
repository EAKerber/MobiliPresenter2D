(function registerPublicCampaignContext(global) {
  "use strict";
  // A collection is usable only after its physical scene and revision have
  // been explicitly reconciled. Prices are deliberately absent from this DTO.
  const validId = value => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value);
  const validRevision = value => Number.isSafeInteger(value) && value > 0;
  const WORKSPACE_SCHEMA = "CampaignWorkspace 1.1";
  const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const text = value => typeof value === "string" && value.trim().length > 0;
  function validWorkspaceContext(value) {
    return record(value) && validId(value.campaignId) && validId(value.roomId)
      && (value.unitId === null || validId(value.unitId)) && validRevision(value.campaignRevision)
      && validId(value.collectionId) && validRevision(value.collectionRevision)
      && validId(value.sceneId) && validRevision(value.sceneVersion);
  }
  function workspaceContextMatches(workspace, context) {
    const expected = workspace?.context;
    const keys = ["campaignId", "roomId", "unitId", "campaignRevision", "collectionId", "collectionRevision", "sceneId", "sceneVersion"];
    return validWorkspaceContext(expected) && validWorkspaceContext(context)
      && keys.every(key => expected[key] === context[key]);
  }
  function validateWorkspace(value) {
    if (!record(value) || value.schemaVersion !== WORKSPACE_SCHEMA || !validWorkspaceContext(value.context) || !record(value.objects)
      || !Object.entries(value.objects).every(([id, item]) => validId(id) && record(item) && text(item.title))
      || typeof value.canNegotiate !== "boolean" || typeof value.lightingAvailable !== "boolean"
      || (value.lightingIds !== undefined && (!Array.isArray(value.lightingIds) || !value.lightingIds.every(validId)
        || new Set(value.lightingIds).size !== value.lightingIds.length || value.lightingAvailable !== (value.lightingIds.length > 0)))
      || !Array.isArray(value.services) || !value.services.every(item => record(item) && validId(item.id) && text(item.title))
      || !Array.isArray(value.dependencies) || !value.dependencies.every(rule => record(rule) && validId(rule.id)
        && validId(rule.dependentId) && Array.isArray(rule.requires) && rule.requires.every(validId))
      || !Array.isArray(value.events) || !value.events.every(rule => record(rule) && validId(rule.id)
        && validId(rule.triggerId) && text(rule.when) && text(rule.action) && validId(rule.targetId))) {
      throw new TypeError("invalid_campaign_workspace");
    }
    return value;
  }
  function selection(search) {
    const params = new URLSearchParams(search);
    const keys = ["campaignId", "roomId", "unitId", "collectionId", "collectionRevision"];
    if (!keys.some(key => params.has(key))) return null;
    if (keys.some(key => params.getAll(key).length > 1)) throw new TypeError("invalid_context");
    const result = { campaignId: params.get("campaignId"), roomId: params.get("roomId"), unitId: params.get("unitId") };
    if (!validId(result.campaignId) || !validId(result.roomId) ||
        (params.has("unitId") && !validId(result.unitId))) throw new TypeError("invalid_context");
    if (params.has("collectionId") || params.has("collectionRevision")) {
      const collectionId = params.get("collectionId"), raw = params.get("collectionRevision");
      const collectionRevision = Number(raw);
      if (!validId(collectionId) || !/^[1-9][0-9]*$/.test(raw || "") || !validRevision(collectionRevision)) throw new TypeError("invalid_context");
      Object.assign(result, { collectionId, collectionRevision });
    }
    return result;
  }
  function query(selection) {
    const params = new URLSearchParams();
    for (const key of ["campaignId", "roomId", "unitId", "collectionId", "collectionRevision"]) if (selection[key] != null) params.set(key, selection[key]);
    const result = params.toString();
    if (!selectionFromQuery(result)) throw new TypeError("invalid_context");
    return result;
  }
  function selectionFromQuery(value) { return selection(value); }
  function validate(payload, requested, scene) {
    const binding = global.CasaCampaignSceneBindings.resolve(payload?.collectionId, payload?.collectionRevision, payload?.sceneId, payload?.sceneVersion);
    if (!payload || payload.ok !== true || !binding || !validRevision(payload.collectionRevision) ||
        !validRevision(payload.campaignRevision) || !["active", "ended", "upcoming"].includes(payload.campaignStatus) ||
        (requested.collectionId != null && (payload.collectionId !== requested.collectionId ||
          payload.collectionRevision !== requested.collectionRevision)) ||
        payload.campaignId !== requested.campaignId || payload.roomId !== requested.roomId ||
        (payload.unitId ?? null) !== (requested.unitId ?? null) || !scene || scene.id !== binding.sceneId ||
        scene.manifestVersion !== binding.manifestVersion || !Array.isArray(payload.modules) || !payload.modules.length) {
      throw new TypeError("unsupported_campaign_context");
    }
    const known = new Set(scene.entities.filter(entity => entity.kind === "module" && entity.controllable).map(entity => entity.id));
    const seen = new Set();
    for (const module of payload.modules) {
      if (!module || !known.has(module.id) || seen.has(module.id) || !["available", "unavailable"].includes(module.status)) {
        throw new TypeError("invalid_campaign_modules");
      }
      if ((Object.hasOwn(module, "priceCents") || Object.hasOwn(module, "priceKind")) &&
        (module.status !== "available" || !Number.isSafeInteger(module.priceCents) || module.priceCents < 0
          || module.priceCents > 100000000 || !["base", "post_campaign"].includes(module.priceKind))) {
        throw new TypeError("invalid_campaign_price");
      }
      seen.add(module.id);
    }
    return Object.freeze({ ...payload, modules: Object.freeze(payload.modules.map(module => Object.freeze({
      id: module.id, status: module.status, ...(Object.hasOwn(module, "priceCents") ? { priceCents: module.priceCents, priceKind: module.priceKind } : {})
    }))) });
  }
  async function load(requested, scene, signal) {
    const response = await global.fetch("/api/public-campaigns?" + query(requested), { cache: "no-store", credentials: "same-origin", signal });
    if (!response.ok) throw new Error("campaign_context_unavailable");
    return validate(await response.json(), requested, scene);
  }
  async function loadScene(requested, resources, signal) {
    const response = await global.fetch("/api/public-campaigns?" + query(requested), { cache: "no-store", credentials: "same-origin", signal });
    if (!response.ok) throw new Error("campaign_context_unavailable");
    const payload = await response.json();
    const binding = global.CasaCampaignSceneBindings.resolve(payload?.collectionId, payload?.collectionRevision,
      payload?.sceneId, payload?.sceneVersion);
    const resolved = resources?.resolve(binding);
    if (!resolved) throw new TypeError("unsupported_campaign_scene");
    return { context: validate(payload, requested, resolved.scene), resources: resolved };
  }
  function applyViewer(projection, context) {
    const allowed = new Set(context.modules.filter(module => module.status === "available").map(module => module.id));
    const modules = projection.publicModules.filter(module => allowed.has(module.id)).map(module => {
      const { basePriceCents, ...copy } = module;
      const scoped = context.modules.find(item => item.id === module.id);
      return { ...copy, ...(Number.isSafeInteger(scoped?.priceCents)
        ? { basePriceCents: scoped.priceCents, campaignPriceKind: scoped.priceKind } : {}) };
    });
    // Both publications must agree. An unknown or hidden module cannot be
    // resurrected by the campaign response.
    const previous = projection.publicState.viewerEntities || projection.publicState.entities;
    if (modules.length !== allowed.size || new Set(modules.map(module => module.id)).size !== allowed.size || modules.some(module => !previous?.[module.id])) throw new TypeError("campaign_projection_mismatch");
    const visibility = Object.fromEntries(modules.map(module => [module.id, true]));
    const { viewerEntities, entities, availableFinishes, ...rest } = projection.publicState;
    const finishes = availableFinishes.filter(finish => finish.id === rest.finishId);
    if (finishes.length !== 1) throw new TypeError("campaign_finish_mismatch");
    return { publicModules: modules, publicState: { ...rest, availableFinishes: finishes, viewerEntities: visibility } };
  }
  global.CasaPublicCampaignContext = Object.freeze({ WORKSPACE_SCHEMA, validateWorkspace, workspaceContextMatches, selection, query, validate, load, loadScene, applyViewer });
  if (typeof module !== "undefined" && module.exports) module.exports = global.CasaPublicCampaignContext;
})(typeof window === "undefined" ? globalThis : window);
