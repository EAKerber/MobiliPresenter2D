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
  const defaultRegistry = createRegistry([{ sourceSceneId: "kitchen-scene", sourceSceneVersion: 1,
    sceneId: "cozinha-01", manifestVersion: "cozinha-01@r6-stone-color" }]);
  const api = Object.freeze({ resolve: defaultRegistry.resolve, createRegistry });
  global.CasaCampaignSceneBindings = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window === "undefined" ? globalThis : window);
