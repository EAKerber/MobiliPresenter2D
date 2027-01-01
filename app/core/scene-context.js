(function registerSceneContexts(global) {
  "use strict";

  // Domain data is plain objects, arrays and scalar values. Assets are paths
  // or immutable strings, so copying the structure never copies image files.
  function snapshot(value, copies = new WeakMap(), visiting = new WeakSet()) {
    if (value === null || value === undefined || typeof value === "string" ||
        typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return value;
    if (typeof value !== "object" || (!Array.isArray(value) &&
        Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) {
      throw new TypeError("Scene context requires plain domain data");
    }
    if (visiting.has(value)) throw new TypeError("Cyclic scene context");
    if (copies.has(value)) return copies.get(value);
    const copy = Array.isArray(value) ? [] : {};
    copies.set(value, copy);
    visiting.add(value);
    for (const key of Object.keys(value)) {
      Object.defineProperty(copy, key, { value: snapshot(value[key], copies, visiting),
        enumerable: true, writable: true, configurable: true });
    }
    visiting.delete(value);
    return Object.freeze(copy);
  }

  const validatedContexts = new WeakSet();

  // A context is one revision of all inputs needed to render a scene. Never
  // carry entity selections or cached prices across context revisions.
  function createContext({ scene, catalog, masks = {}, priceBook = null, capabilities, source }) {
    // Validate the same immutable data that the session will consume. The
    // caller remains free to edit its inputs and create a new revision.
    ({ scene, catalog, masks, priceBook, capabilities } =
      snapshot({ scene, catalog, masks, priceBook, capabilities }));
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
    // The renderer embeds these values in CSS url() declarations. A truthy
    // object, broken data URL or unsafe path must never pass context validation.
    const validMaskData = value => {
      if (typeof value !== "string") return false;
      const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
      if (!match || match[2].length % 4 !== 0) return false;
      const signatures = { png: "iVBORw0KGgo", jpeg: "/9j/", webp: "UklGR" };
      return match[2].startsWith(signatures[match[1]]);
    };
    if (!assetPath(scene.baseAsset)) throw new TypeError("Invalid scene base asset");
    const entities = new Map(scene.entities.map(entity => [entity.id, entity]));
    for (const entity of scene.entities) {
      if (!assetPath(entity.asset)) throw new TypeError("Invalid scene asset: " + entity.id);
      const b = entity.alphaBounds;
      if (b && (![b.x, b.y, b.width, b.height].every(Number.isFinite) ||
          b.x < 0 || b.y < 0 || b.width <= 0 || b.height <= 0 ||
          b.x + b.width > width || b.y + b.height > height)) throw new TypeError("Invalid bounds: " + entity.id);
      for (const path of [entity.maskAsset, ...(entity.finishMaskVariants || []).map(v => v.maskAsset), ...Object.values(entity.structureMasks || {})].filter(Boolean)) {
        if (!assetPath(path)) throw new TypeError("Invalid scene mask path: " + path);
        if (!Object.hasOwn(masks, path)) throw new TypeError("Missing scene mask: " + path);
        if (!validMaskData(masks[path])) throw new TypeError("Invalid scene mask data: " + path);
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
    const context = Object.freeze({ id: scene.id, revision: scene.manifestVersion, scene, catalog,
      masks, priceBook, source, capabilities: Object.freeze({ ...capabilities }) });
    validatedContexts.add(context);
    return context;
  }

  function createSession(contexts, initialId, core = global.CasaModulesCore) {
    const byId = new Map();
    for (const context of contexts) {
      if (!validatedContexts.has(context)) throw new TypeError("Validated scene context required");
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
    function replaceContext(next, expectedRevision) {
      if (!validatedContexts.has(next)) throw new TypeError("Validated scene context required");
      const previous = byId.get(next.id);
      if (!previous || previous.revision !== expectedRevision) throw new RangeError("Scene revision changed");
      if (previous === next) return { context: current, state, changed: false };
      if (previous.revision === next.revision) throw new RangeError("Scene revision must change");
      // Build the active state first. A failed initialization leaves the registry,
      // current state and cached calculations untouched.
      const nextState = current === previous ? core.createInitialState(next.scene) : state;
      byId.set(next.id, next);
      if (current === previous) {
        current = next;
        state = nextState;
        cache = new Map();
      }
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
    return Object.freeze({ select, replaceContext, update, cached, get: () => ({ context: current, state }) });
  }

  global.CasaSceneContexts = Object.freeze({ createContext, createSession });
})(typeof window === "undefined" ? globalThis : window);
