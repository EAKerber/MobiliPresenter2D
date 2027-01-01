(function registerCampaignSceneBindings(global) {
  "use strict";
  const bindings = Object.freeze({
    "kitchen@1": Object.freeze({ sourceSceneId: "kitchen-scene", sourceSceneVersion: 1,
      sceneId: "cozinha-01", manifestVersion: "cozinha-01@r6-stone-color" })
  });
  function resolve(collectionId, collectionRevision, sceneId, sceneVersion) {
    const binding = bindings[collectionId + "@" + collectionRevision];
    return binding && binding.sourceSceneId === sceneId && binding.sourceSceneVersion === sceneVersion ? binding : null;
  }
  const api = Object.freeze({ resolve });
  global.CasaCampaignSceneBindings = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window === "undefined" ? globalThis : window);
