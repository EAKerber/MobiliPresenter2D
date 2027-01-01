(function registerSceneContexts(global) {
  "use strict";

  // A context is one revision of all inputs needed to render a scene. Never
  // carry entity selections or cached prices across context revisions.
  function createContext({ scene, catalog, masks = {}, priceBook = null, capabilities, source }) {
    if (!scene || typeof scene.id !== "string" || !scene.id ||
        typeof scene.manifestVersion !== "string" || !scene.manifestVersion ||
        typeof source !== "string" || !source || !catalog || !Array.isArray(catalog.modules) ||
        !capabilities || typeof capabilities !== "object") throw new TypeError("Incomplete scene context");
    if (scene.schemaVersion !== "Scene2D 1.0" || !Array.isArray(scene.entities) ||
        !Array.isArray(scene.finishGroups) || !Array.isArray(scene.substitutionGroups) ||
        !Array.isArray(scene.defaultConfiguration?.visible)) throw new TypeError("Unsupported scene schema");
    const validation = global.CasaModulesValidation;
    if (!validation) throw new Error("Scene validation unavailable");
    validation.assertValidScene(scene);
    const { width, height } = scene.canvas || {};
    if (!Number.isSafeInteger(width) || width <= 0 || !Number.isSafeInteger(height) || height <= 0 ||
        typeof scene.baseAsset !== "string" || !scene.baseAsset) throw new TypeError("Invalid scene canvas or base");
    const assetPath = path => typeof path === "string" && /^assets[/][A-Za-z0-9_./-]+[.](png|webp|jpe?g|svg)$/i.test(path)
      && !path.includes("..") && !path.includes("//");
    if (!assetPath(scene.baseAsset)) throw new TypeError("Invalid scene base asset");
    const entities = new Map(scene.entities.map(entity => [entity.id, entity]));
    for (const entity of scene.entities) {
      if (!assetPath(entity.asset)) throw new TypeError("Invalid scene asset: " + entity.id);
      const b = entity.alphaBounds;
      if (b && (![b.x, b.y, b.width, b.height].every(Number.isFinite) ||
          b.x < 0 || b.y < 0 || b.width <= 0 || b.height <= 0 ||
          b.x + b.width > width || b.y + b.height > height)) throw new TypeError("Invalid bounds: " + entity.id);
      for (const path of [entity.maskAsset, ...(entity.finishMaskVariants || []).map(v => v.maskAsset), ...Object.values(entity.structureMasks || {})].filter(Boolean)) {
        if (!masks[path]) throw new TypeError("Missing scene mask: " + path);
      }
    }
    const ids = new Set();
    for (const product of catalog.modules) {
      if (!product || typeof product.entityId !== "string" || ids.has(product.entityId) ||
          !entities.has(product.entityId) || entities.get(product.entityId).kind !== "module") {
        throw new TypeError("Invalid catalog entity: " + product?.entityId);
      }
      ids.add(product.entityId);
    }
    for (const entity of scene.entities) {
      if (entity.kind === "module" && entity.controllable && !ids.has(entity.id)) {
        throw new TypeError("Missing catalog module: " + entity.id);
      }
    }
    if (capabilities.pricing && !priceBook) throw new TypeError("Pricing capability requires a price book");
    if (capabilities.finishes && !scene.finishGroups.length) throw new TypeError("Finish capability requires groups");
    return Object.freeze({ id: scene.id, revision: scene.manifestVersion, scene, catalog,
      masks, priceBook, source, capabilities: Object.freeze({ ...capabilities }) });
  }

  function createSession(contexts, initialId, core = global.CasaModulesCore) {
    const byId = new Map();
    for (const context of contexts) {
      if (byId.has(context.id)) throw new TypeError("Duplicate scene: " + context.id);
      byId.set(context.id, context);
    }
    let current = null;
    let state = null;
    let cache = new Map();
    function select(id) {
      const next = byId.get(id);
      if (!next) throw new RangeError("Unknown scene: " + id);
      if (current === next) return { context: current, state, changed: false };
      // Construct before committing so a failed switch cannot leave half a context.
      const nextState = core.createInitialState(next.scene);
      current = next;
      state = nextState;
      cache = new Map();
      return { context: current, state, changed: true };
    }
    function update(mutator) {
      // A mutator may change state before throwing. Never retain its old cache.
      try { return mutator(state); }
      finally { cache = new Map(); }
    }
    function cached(key, calculate) {
      if (!cache.has(key)) cache.set(key, calculate(current, state));
      return cache.get(key);
    }
    select(initialId);
    return Object.freeze({ select, update, cached, get: () => ({ context: current, state }) });
  }

  global.CasaSceneContexts = Object.freeze({ createContext, createSession });
})(typeof window === "undefined" ? globalThis : window);
