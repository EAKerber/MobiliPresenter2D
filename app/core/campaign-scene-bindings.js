(function registerCampaignSceneBindings(global) {
  "use strict";

  // Physical scenes are reviewed here. Collection identity and revision come
  // from the validated published campaign catalog, not from this registry.
  const validId = value => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value)
    && !Object.hasOwn(Object.prototype, value) && value !== "prototype";
  const revision = value => Number.isSafeInteger(value) && value > 0;
  // Only server-owned reviewed definitions may construct a registry. Request
  // payloads never supply bindings or physical scene resources.
  function createRegistry(definitions) {
    if (!Array.isArray(definitions)) throw new TypeError("Scene definitions required");
    const scenes = new Map();
    for (const entry of definitions) {
      if (!entry || !validId(entry.sourceSceneId) || !revision(entry.sourceSceneVersion)
        || !validId(entry.sceneId) || typeof entry.manifestVersion !== "string" || !entry.manifestVersion) {
        throw new TypeError("Invalid scene binding");
      }
      const key = entry.sourceSceneId + "@" + entry.sourceSceneVersion;
      if (scenes.has(key)) throw new TypeError("Duplicate scene binding");
      scenes.set(key, Object.freeze({ sourceSceneId: entry.sourceSceneId, sourceSceneVersion: entry.sourceSceneVersion,
        sceneId: entry.sceneId, manifestVersion: entry.manifestVersion }));
    }
    function resolve(collectionId, collectionRevision, sceneId, sceneVersion) {
      if (!validId(collectionId) || !revision(collectionRevision) || !validId(sceneId) || !revision(sceneVersion)) return null;
      return scenes.get(sceneId + "@" + sceneVersion) || null;
    }
    return Object.freeze({ resolve });
  }

  // Resources are supplied by the application, never by a campaign response.
  // Match both the physical identity and its exact manifest revision.
  function createResourceRegistry(definitions) {
    if (!Array.isArray(definitions)) throw new TypeError("Scene resources required");
    const resources = new Map();
    for (const entry of definitions) {
      const scene = entry?.scene, catalog = entry?.catalog, masks = entry?.masks;
      if (!validId(scene?.id) || typeof scene.manifestVersion !== "string" || !scene.manifestVersion ||
        !Array.isArray(scene.entities) || !Array.isArray(catalog?.modules) ||
        !masks || typeof masks !== "object" || Array.isArray(masks)) throw new TypeError("Invalid scene resources");
      const modules = new Set(scene.entities.filter(e => e.kind === "module" && e.controllable).map(e => e.id));
      const seen = new Set();
      for (const product of catalog.modules) {
        if (!modules.has(product?.entityId) || seen.has(product.entityId)) throw new TypeError("Invalid scene catalog");
        seen.add(product.entityId);
      }
      if (seen.size !== modules.size) throw new TypeError("Incomplete scene catalog");
      for (const entity of scene.entities) {
        for (const path of [entity.maskAsset, ...(entity.finishMaskVariants || []).map(v => v.maskAsset),
          ...Object.values(entity.structureMasks || {})].filter(Boolean)) {
          if (typeof masks[path] !== "string" || !masks[path]) throw new TypeError("Missing scene mask");
        }
      }
      const key = JSON.stringify([scene.id, scene.manifestVersion]);
      if (resources.has(key)) throw new TypeError("Duplicate scene resources");
      resources.set(key, Object.freeze({ scene, catalog, masks }));
    }
    return Object.freeze({ resolve(binding) {
      return binding ? resources.get(JSON.stringify([binding.sceneId, binding.manifestVersion])) || null : null;
    } });
  }
  const defaultRegistry = createRegistry([{ sourceSceneId: "kitchen-scene", sourceSceneVersion: 1,
    sceneId: "cozinha-01", manifestVersion: "cozinha-01@r6-stone-color" }]);
  const api = Object.freeze({ resolve: defaultRegistry.resolve, createRegistry, createResourceRegistry });
  global.CasaCampaignSceneBindings = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window === "undefined" ? globalThis : window);
