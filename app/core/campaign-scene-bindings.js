(function registerCampaignSceneBindings(global) {
  "use strict";

  // Physical scenes are reviewed here. Collection identity and revision come
  // from the validated published campaign catalog, not from this registry.
  const scenes = Object.freeze({
    "kitchen-scene@1": Object.freeze({ sourceSceneId: "kitchen-scene", sourceSceneVersion: 1,
      sceneId: "cozinha-01", manifestVersion: "cozinha-01@r6-stone-color" })
  });
  const validId = value => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value)
    && !Object.hasOwn(Object.prototype, value) && value !== "prototype";
  function resolve(collectionId, collectionRevision, sceneId, sceneVersion) {
    if (!validId(collectionId) || !Number.isSafeInteger(collectionRevision) || collectionRevision < 1
      || !validId(sceneId) || !Number.isSafeInteger(sceneVersion) || sceneVersion < 1) return null;
    const key = sceneId + "@" + sceneVersion;
    return Object.hasOwn(scenes, key) ? scenes[key] : null;
  }
  const api = Object.freeze({ resolve });
  global.CasaCampaignSceneBindings = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window === "undefined" ? globalThis : window);
