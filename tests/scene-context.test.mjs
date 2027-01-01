import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
for (const file of ["core/validation", "core/state", "core/visibility", "core/scene-context",
  "data/scene-data", "data/catalog-data", "data/mask-data", "data/laundry-study"]) require("../app/" + file + ".js");
const api = globalThis.CasaSceneContexts;
const kitchenInput = {
  scene: globalThis.CASA_EM_MODULOS_SCENE, catalog: globalThis.CASA_EM_MODULOS_CATALOG,
  masks: globalThis.CASA_EM_MODULOS_MASK_DATA, source: "existing kitchen",
  capabilities: { render: true, selection: true, visibility: true, finishes: true, pricing: false, public: false, seller: false }
};
const laundryInput = globalThis.CASA_LAUNDRY_STUDY;
const root = fileURLToPath(new URL("../app/", import.meta.url));

test("both scene contexts validate with real source assets and declared mask ownership", () => {
  for (const input of [kitchenInput, laundryInput]) {
    const context = api.createContext(input);
    assert.ok(existsSync(resolve(root, context.scene.baseAsset)));
    for (const entity of context.scene.entities) {
      assert.ok(existsSync(resolve(root, entity.asset)), entity.asset);
      for (const mask of [entity.maskAsset, ...(entity.finishMaskVariants || []).map(v => v.maskAsset),
        ...Object.values(entity.structureMasks || {})].filter(Boolean)) {
        assert.equal(typeof context.masks[mask], "string", mask);
        assert.ok(existsSync(resolve(root, mask)), mask);
      }
    }
  }
  assert.equal(laundryInput.capabilities.public, false);
  assert.equal(laundryInput.capabilities.pricing, false);
  assert.equal(laundryInput.priceBook, null);
  for (const file of ["room", "upper", "base"]) {
    const svg = readFileSync(resolve(root, "assets/laundry-study/" + file + ".svg"), "utf8");
    assert.match(svg, /viewBox="0 0 800 600"/);
  }
});

test("switching revisions discards selections and cached calculations, preserving kitchen defaults", () => {
  const kitchen = api.createContext(kitchenInput), laundry = api.createContext(laundryInput);
  const session = api.createSession([kitchen, laundry], kitchen.id);
  const first = session.get().state;
  globalThis.CasaModulesCore.setEntityVisibility(first, "module-01", false);
  let calls = 0;
  assert.equal(session.cached("price", () => ++calls), 1);
  assert.equal(session.cached("price", () => ++calls), 1);
  const second = session.select(laundry.id);
  assert.notEqual(second.state, first);
  assert.deepEqual(second.state.globalSelections.serviceIds, []);
  assert.equal(second.state.visibilityByEntity["module-01"], undefined);
  assert.equal(session.cached("price", () => ++calls), 2);
  assert.equal(globalThis.CasaModulesVisibility.resolveVisibility(laundry.scene, second.state)["laundry-upper"].visible, true);
  const back = session.select(kitchen.id);
  assert.equal(back.state.visibilityByEntity["module-01"], true);
  assert.equal(session.cached("price", () => ++calls), 3);
  assert.equal(session.select(kitchen.id).changed, false);
  assert.throws(() => session.select("missing"), RangeError);
  assert.equal(session.get().context.id, kitchen.id);
});

test("invalid contexts fail closed before they can be selected", () => {
  const input = structuredClone(laundryInput);
  input.scene.entities[0].alphaBounds.x = 800;
  assert.throws(() => api.createContext(input), /Invalid bounds/);
  const missing = structuredClone(laundryInput);
  missing.catalog.modules.pop();
  assert.throws(() => api.createContext(missing), /Missing catalog module/);
  const badMask = structuredClone(laundryInput);
  badMask.scene.entities[0].maskAsset = "assets/missing.png";
  assert.throws(() => api.createContext(badMask), /Missing scene mask/);
  assert.throws(() => api.createContext({ ...laundryInput, capabilities: { pricing: true } }), /price book/);
  const context = api.createContext(laundryInput);
  assert.throws(() => api.createSession([context, context], context.id), /Duplicate scene/);
});

test("a scene without commercial defaults never inherits kitchen selections", () => {
  const input = structuredClone(laundryInput);
  delete input.scene.defaultConfiguration.globalSelections;
  const kitchen = api.createContext(kitchenInput);
  const laundry = api.createContext(input);
  const session = api.createSession([kitchen, laundry], kitchen.id);
  assert.deepEqual(session.get().state.globalSelections, {
    finishId: "base-light", handleId: "none", stonePackageId: "stone-existing",
    serviceIds: ["move-stone", "stone-skirting", "tempered-glass"]
  });
  const switched = session.select(laundry.id).state;
  assert.deepEqual(switched.globalSelections, { finishId: "base-light", handleId: "none", serviceIds: [] });
  assert.equal(session.select(kitchen.id).state.globalSelections.stonePackageId, "stone-existing");
});

test("a failed scene update invalidates cached results after a partial mutation", () => {
  const kitchen = api.createContext(kitchenInput);
  const session = api.createSession([kitchen], kitchen.id);
  const visible = () => session.cached("visible", (_, state) => state.visibilityByEntity["module-01"]);
  assert.equal(visible(), true);
  assert.throws(() => session.update(state => {
    globalThis.CasaModulesCore.setEntityVisibility(state, "module-01", false);
    throw new Error("interrupted");
  }), /interrupted/);
  assert.equal(visible(), false);
});

test("validated context owns immutable domain snapshots without freezing caller data", () => {
  const input = structuredClone(laundryInput);
  const context = api.createContext(input);
  const session = api.createSession([context], context.id);
  const original = context.scene.entities[0].alphaBounds.x;
  const cached = () => session.cached("bounds", current => current.scene.entities[0].alphaBounds.x);
  assert.equal(cached(), original);
  input.scene.entities[0].alphaBounds.x = original + 20;
  input.catalog.modules[0].entityId = "changed";
  input.capabilities.render = false;
  const mask = Object.keys(input.masks)[0];
  if (mask) input.masks[mask] = "changed";
  assert.equal(cached(), original);
  assert.notEqual(context.catalog.modules[0].entityId, "changed");
  assert.notEqual(context.capabilities.render, false);
  if (mask) assert.notEqual(context.masks[mask], "changed");
  assert.ok(Object.isFrozen(context.scene.entities[0].alphaBounds));
  assert.throws(() => { context.scene.entities[0].alphaBounds.x = 999; }, TypeError);
  assert.equal(Object.isFrozen(input.scene), false);
  assert.throws(() => api.createContext({ ...input, masks: { binary: new Uint8Array(4) } }), /plain domain data/);
});

test("scene contexts reject unsafe mask paths and malformed inline mask data", () => {
  const path = Object.keys(kitchenInput.masks)[0];
  for (const value of [true, {}, "broken", "data:image/png;base64,AAAA", "data:image/png;base64,iVBORw0KGgo!"]) {
    const input = structuredClone(laundryInput);
    input.scene.entities[0].maskAsset = path;
    input.masks[path] = value;
    assert.throws(() => api.createContext(input), /Invalid scene mask data/);
  }
  const masked = structuredClone(laundryInput);
  masked.scene.entities[0].maskAsset = path;
  masked.masks[path] = kitchenInput.masks[path];
  assert.equal(api.createContext(masked).masks[path], kitchenInput.masks[path]);
  const input = structuredClone(laundryInput);
  input.scene.entities[0].maskAsset = "assets/../secret.png";
  input.masks["assets/../secret.png"] = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==";
  assert.throws(() => api.createContext(input), /Invalid scene mask path/);
  input.scene.entities[0].maskAsset = "assets/missing.png";
  assert.throws(() => api.createContext(input), /Missing scene mask/);
});


test("replacing an active scene revision resets incompatible state and cached calculations", () => {
  const first = api.createContext(laundryInput);
  const input = structuredClone(laundryInput);
  input.scene.manifestVersion = "lavanderia-estudo@r2-test";
  input.scene.defaultConfiguration.visible = ["laundry-upper"];
  const next = api.createContext(input);
  const session = api.createSession([first], first.id);
  const oldState = session.get().state;
  globalThis.CasaModulesCore.setEntityVisibility(oldState, "laundry-upper", false);
  let calls = 0;
  const calculate = () => session.cached("visibility", (_, state) => {
    calls++; return state.visibilityByEntity["laundry-upper"];
  });
  assert.equal(calculate(), false);
  assert.equal(calculate(), false);
  const result = session.replaceContext(next, first.revision);
  assert.equal(result.changed, true);
  assert.equal(result.context, next);
  assert.notEqual(result.state, oldState);
  assert.equal(result.state.visibilityByEntity["laundry-base"], false);
  assert.equal(calculate(), true);
  assert.equal(calls, 2);
  assert.equal(session.replaceContext(next, next.revision).changed, false);
});

test("revision replacement rejects stale, forged and same-revision contexts atomically", () => {
  const first = api.createContext(laundryInput);
  const sameRevision = api.createContext(laundryInput);
  const input = structuredClone(laundryInput);
  input.scene.manifestVersion = "lavanderia-estudo@r2-test";
  const next = api.createContext(input);
  const session = api.createSession([first], first.id);
  const state = session.get().state;
  let calls = 0;
  const cached = () => session.cached("value", () => ++calls);
  assert.equal(cached(), 1);
  assert.throws(() => session.replaceContext(next, "stale"), /revision changed/);
  assert.throws(() => session.replaceContext(sameRevision, first.revision), /revision must change/);
  assert.throws(() => session.replaceContext({ ...next }, first.revision), /Validated scene/);
  assert.throws(() => api.createSession([{ ...first }], first.id), /Validated scene/);
  assert.equal(session.get().context, first);
  assert.equal(session.get().state, state);
  assert.equal(cached(), 1);
});

test("inactive revision replacement leaves the active scene intact and failed initialization rolls back", () => {
  const kitchen = api.createContext(kitchenInput);
  const laundry = api.createContext(laundryInput);
  const input = structuredClone(laundryInput);
  input.scene.manifestVersion = "lavanderia-estudo@r2-test";
  const next = api.createContext(input);
  const core = globalThis.CasaModulesCore;
  const session = api.createSession([kitchen, laundry], kitchen.id, {
    ...core, createInitialState(scene) {
      if (scene.manifestVersion === next.revision) throw new Error("initialization failed");
      return core.createInitialState(scene);
    }
  });
  const state = session.get().state;
  assert.equal(session.replaceContext(next, laundry.revision).context, kitchen);
  assert.equal(session.get().state, state);
  assert.throws(() => session.select(laundry.id), /initialization failed/);
  assert.equal(session.get().context, kitchen);
  const active = api.createSession([laundry], laundry.id, {
    ...core, createInitialState(scene) {
      if (scene.manifestVersion === next.revision) throw new Error("initialization failed");
      return core.createInitialState(scene);
    }
  });
  const original = active.get().state;
  assert.equal(active.cached("value", () => 42), 42);
  assert.throws(() => active.replaceContext(next, laundry.revision), /initialization failed/);
  assert.equal(active.get().context, laundry);
  assert.equal(active.get().state, original);
  assert.equal(active.cached("value", () => 0), 42);
});
