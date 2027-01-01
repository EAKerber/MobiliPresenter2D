import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { test } from "node:test";
import vm from "node:vm";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixture = vm.createContext({ console, structuredClone });
fixture.window = fixture;
for (const pathname of [
  "core/ui-copy.js",
  "data/scene-data.js",
  "data/catalog-data.js",
  "core/state.js",
  "core/visibility.js",
  "core/validation.js",
  "core/scene-context.js",
  "data/laundry-study.js",
  "core/finishes.js",
  "core/scene-geometry.js",
  "core/scene-component.js",
  "viewer/data.js",
  "viewer/public-data.js",
  "viewer/scene-adapters.js"
]) {
  vm.runInContext(readFileSync(path.join(appRoot, pathname), "utf8"), fixture, { filename: pathname });
}

const { CASA_EM_MODULOS_SCENE: scene, CASA_EM_MODULOS_CATALOG: catalog } = fixture;
const { CASA_PUBLIC_SCENE_ADAPTERS: factory, CASA_PUBLIC_VIEWER: viewer } = fixture;
const dependencies = {
  scene, catalog,
  core: fixture.CasaModulesCore,
  visibility: fixture.CasaModulesVisibility,
  validation: fixture.CasaModulesValidation
};
const byProductId = new Map(catalog.modules.map((module) => [module.entityId, module]));
const sceneIds = new Set(scene.entities.map((entity) => entity.id));

test("viewer donor remains an independent page without starting configurator UI", () => {
  const html = readFileSync(path.join(appRoot, "viewer/index.html"), "utf8");
  assert.doesNotMatch(html, /(?:src=["'][^"']*app\.js|\/api\/configuration)/);
  assert.match(html, /core\/scene-component\.js/);
  assert.match(html, /scene-adapters\.js/);
  assert.match(html, /data\/catalog-data\.js/);
});

test("public adapter reconciles all real modules by entity id, not index", () => {
  const adapter = factory.createRepositoryAdapter(dependencies);
  assert.equal(adapter.contractVersion, "PublicSceneAdapter 0.5");
  assert.equal(adapter.modules.length, catalog.modules.length);
  assert.equal(adapter.modules.length, 7, "current kitchen baseline is seven physical modules");
  assert.equal(new Set(adapter.modules.map((x) => x.id)).size, adapter.modules.length);
  for (const module of adapter.modules) {
    const product = byProductId.get(module.id);
    assert(product, "viewer may not invent product entity ids");
    assert(sceneIds.has(module.id), "each public module must exist in the current scene");
    assert.equal(module.title, product.title);
    assert.equal(module.bounds.width, scene.entities.find((x) => x.id === module.id).alphaBounds.width);
    assert.equal(module.dimensionLabel, product.dimensions.display);
    assert.deepEqual([...module.components], [...product.components]);
    assert.deepEqual([...module.requirements], [...product.requirements]);
    assert.equal(module.description, "", "an empty authored description stays empty");
    assert.equal("summary" in module, false);
    assert.equal("carcass" in module, false);
  }
});

test("viewer composition is separate from published administration schema", () => {
  assert.deepEqual(Array.from(viewer.layout), ["overview", "scene", "views", "details"]);
  assert.equal(Object.hasOwn(viewer, "defaultModuleId"), false);
  assert(viewer.detailLayout.every((item) => item.placeholder && item.source));
  assert(!("objects" in viewer), "viewer/page composition must not copy v5 objects");
  assert(!("pricing" in viewer), "viewer must not expose independent pricing buckets");
});

test("selected module and callbacks remain stable through navigation", () => {
  const events = [];
  const adapter = factory.create({
    ...dependencies,
    initialSelectedId: "module-07",
    onSelectionChange(e) { events.push(e); }
  });
  assert.equal(adapter.getSelectedModule().id, "module-07");
  assert.equal(adapter.select("module-03"), true);
  assert.equal(adapter.getSelectedModule().id, "module-03");
  assert.equal(events.at(-1).moduleId, "module-03");
  assert.equal(events.at(-1).entity.id, "module-03");
  assert.equal(adapter.select("module-unknown"), false);
  assert.equal(events.length, 1, "invalid selection must never emit");
});

test("invalid deep link falls back to available catalog entity", () => {
  const a = factory.create({ ...dependencies, initialSelectedId: "module-invalid" });
  assert.equal(a.getSelectedModule().id, a.modules[0].id);
});

test("valid configured modules preserve current technical drawing evidence", () => {
  const a = factory.createRepositoryAdapter(dependencies);
  for (const m of a.modules) {
    const original = byProductId.get(m.id);
    assert.equal(m.drawingSpec?.kind ?? null, original.drawingSpec?.kind ?? null);
    assert.deepEqual(m.frontLayout, original.frontLayout || null);
    assert.deepEqual(m.internalLayout,
      original.internalLayout || original.technicalLayout?.internalFront?.segments || null);
  }
});

test("asset paths resolve relative assets without rewriting HTTP(S) URLs", () => {
  const a = factory.createRepositoryAdapter({ ...dependencies, assetPrefix: "/project/" });
  assert.equal(a.getAssetUrl("assets/kitchen/base.png"), "/project/assets/kitchen/base.png");
  assert.equal(a.getAssetUrl("https://example.com/image.png"), "https://example.com/image.png");
  assert.equal(a.getAssetUrl("/assets/icon.svg"), "/assets/icon.svg");
});

test("standalone constructor and explicit injected repository share one adapter", () => {
  assert.equal(factory.createStandaloneAdapter("module-05").getSelectedModule().id, "module-05");
  const other = factory.create({ ...dependencies, initialSelectedId: "module-05" });
  assert.equal(other.getSelectedModule().id, "module-05");
  assert.equal(other.modules.length, catalog.modules.length);
});

test("viewer initial selection follows visible module data instead of an arbitrary default", () => {
  const adapter = factory.createRepositoryAdapter(dependencies);
  assert.equal(adapter.getSelectedModule().id, catalog.modules[0].entityId);
  assert.equal(adapter.getState().selectedEntityId, adapter.getSelectedModule().id);
  const hidden = factory.createRepositoryAdapter({
    ...dependencies, publicState: { entities: { "module-01": false, "module-02": false } }
  });
  assert.equal(hidden.getSelectedModule().id, "module-03");
  assert.deepEqual(Array.from(hidden.getState().visibleModuleIds).slice(0, 2), ["module-03", "module-04"]);
  assert.equal(hidden.select("module-01"), false, "an invisible module cannot become selected");
  const override = factory.createRepositoryAdapter({
    ...dependencies, initialSelectedId: "module-07",
    publicState: { entities: { "module-07": false } }
  });
  assert.equal(override.getSelectedModule().id, "module-01", "invalid deep link cannot select hidden entity");
});
test("viewer has an intentional empty state when every module starts hidden", () => {
  const viewerEntities = Object.fromEntries(catalog.modules.map((item) => [item.entityId, false]));
  const configuratorEntities = Object.fromEntries(catalog.modules.map((item) => [item.entityId, true]));
  const adapter = factory.createRepositoryAdapter({
    ...dependencies, publicState: { viewerEntities, entities: configuratorEntities }
  });
  assert.deepEqual(Array.from(adapter.getState().visibleModuleIds), []);
  assert.equal(adapter.getSelectedModule(), null);
  assert.equal(adapter.select("module-01"), false);
});
test("viewer uses published nominal measurements while retaining catalog drawing structure", () => {
  const adapter = factory.createRepositoryAdapter({
    ...dependencies,
    publicModules: [{ id: "module-01", title: "Aéreo", nominalDimensionsMm: { width: 800, height: 710, depth: 360 }, dimensionLabel: "800 × 710 × 360 mm" }],
    publicState: { viewerEntities: { "module-01": true } }
  });
  const module = adapter.getSelectedModule();
  assert.equal(module.dimensions.width, 800);
  assert.equal(module.dimensions.height, 710);
  assert.equal(module.dimensions.depth, 360);
  assert.equal(module.dimensionLabel, "800 × 710 × 360 mm");
  assert.equal(module.frontLayout, catalog.modules[0].frontLayout);
});
test("approved public module projection owns order and authored highlights, without summary or carcass inference", () => {
  const entries = ["module-07", "module-02"].map((id) => ({
    id, title: "Título público " + id, description: "",
    benefits: ["Caixaria interna clara", "Outro destaque"],
    components: ["MDF"], requirements: []
  }));
  const a = factory.createRepositoryAdapter({ ...dependencies, publicModules: entries });
  assert.deepEqual(a.modules.map((module) => module.id), ["module-07", "module-02"]);
  assert.equal(a.getSelectedModule().id, "module-07");
  assert.equal(a.modules[0].title, entries[0].title);
  assert.deepEqual(Array.from(a.modules[0].benefits), entries[0].benefits);
  assert.equal(a.modules[0].description, "");
  assert(!("summary" in a.modules[0]));
  assert(!("carcass" in a.modules[0]));
  assert.throws(() => factory.createRepositoryAdapter({
    ...dependencies, publicModules: [...entries, entries[0]]
  }), /Duplicate published module/);
});
test("finish changes use the same canonical adapter state and notify subscribers", () => {
  const a = factory.createRepositoryAdapter({
    ...dependencies,
    publicState: { finishId: "cocoa", entities: { "module-01": true } }
  });
  assert.equal(a.getState().finishId, "cocoa");
  const stateEvents = [];
  const stop = a.subscribeState((value) => stateEvents.push(value));
  assert.equal(a.setGlobalFinish("steel"), true);
  assert.equal(a.getState().finishId, "steel");
  assert.equal(stateEvents.at(-1).finishId, "steel");
  assert.equal(a.select("module-03"), true);
  assert.equal(a.getState().selectedEntityId, "module-03");
  assert.equal(stateEvents.at(-1).selectedEntityId, "module-03");
  assert.equal(a.setGlobalFinish("no-such-finish"), false);
  assert.equal(a.getState().finishId, "steel");
  const limited = factory.createRepositoryAdapter({
    ...dependencies,
    publicState: { finishId: "cocoa", availableFinishes: ["base-light", "cocoa"].map((id) => {
      const source = catalog.options.finishes.find((finish) => finish.id === id);
      return { id, label: source.publicLabel, color: source.color,
        textureAsset: source.textureAsset, textureSize: source.textureSize };
    }) }
  });
  assert.equal(limited.setGlobalFinish("steel"), false, "unpublished finish must not be selectable");
  assert.equal(limited.setGlobalFinish("base-light"), true);
  assert.equal(limited.getState().finishId, "base-light");
  stop();
  assert.throws(() => factory.createRepositoryAdapter({
    ...dependencies, publicState: { finishId: "unknown" }
  }), /Unknown public finish/);
});

test("viewer session changes never mutate the published DTO or expose persistence", () => {
  const publicState = {
    viewerEntities: { "module-01": true, "module-03": true },
    finishId: "cocoa"
  };
  const publishedSnapshot = JSON.parse(JSON.stringify(publicState));
  const adapter = factory.createRepositoryAdapter({ ...dependencies, publicState });

  assert.equal(adapter.setGlobalFinish("steel"), true);
  assert.equal(adapter.select("module-03"), true);
  assert.deepEqual(publicState, publishedSnapshot,
    "session-only selection and finish changes leave the published input unchanged");
  assert.equal(typeof adapter.save, "undefined");
  assert.equal(typeof adapter.persist, "undefined");
  assert.equal(typeof adapter.publish, "undefined");
});

test("standalone adapter honors approved projection instead of silently using catalog text", () => {
  const publicModules = [{ id: "module-07", title: "Publicado via API",
    benefits: ["Destaque específico"], components: [], requirements: [] }];
  const a = factory.create({
    publicModules,
    publicState: { finishId: "base-light", availableFinishes: [{
      id: "base-light", label: "Branco", color: "#faf9f6", textureAsset: "", textureSize: "cover"
    }], entities: { "module-07": true } }
  });
  assert.deepEqual(a.modules.map((item) => item.id), ["module-07"]);
  assert.equal(a.getSelectedModule().title, "Publicado via API");
  assert.deepEqual(Array.from(a.getSelectedModule().benefits), ["Destaque específico"]);
  assert.equal(a.setGlobalFinish("cocoa"), false);
});
test("public loader requests only allowlisted endpoint; rejects invalid responses with no fallback", async () => {
  const { CASA_PUBLIC_VIEWER_DATA: loader } = fixture;
  const calls = [];
  fixture.fetch = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, async json() {
      return { schemaVersion: "PublicModulePresentation2D 0.1",
        modules: [{ id: "module-03", title: "Nome publicado",
          dimensionLabel: "1000 × 800 × 550 mm",
          nominalDimensionsMm: { width: 1000, height: 800, depth: 550 } }],
        publicState: { entities: { "module-03": true },
          finishId: "base-light", availableFinishes: [{
            id: "base-light", label: "Branco", color: "#faf9f6", textureAsset: "", textureSize: "cover"
          }] }
      };
    } };
  };
  const result = await loader.load();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/public-modules");
  assert.equal(calls[0].init.method, "GET");
  assert.equal(calls[0].init.credentials, "same-origin");
  assert.equal(calls[0].init.cache, "no-store");
  assert.equal(result.publicModules[0].title, "Nome publicado");
  fixture.fetch = async () => ({ ok: false, status: 503 });
  await assert.rejects(() => loader.load(), /public_modules_unavailable/);
  fixture.fetch = async () => ({ ok: true, async json() { return {
    schemaVersion: "ConfiguratorAdministration2D 5.0", pricing: { secret: true }
  }; } });
  await assert.rejects(() => loader.load(), /invalid_public_module_projection/);
});

test("viewer renders authored global finish unavailable in static catalog", () => {
  const a = factory.createRepositoryAdapter({ ...dependencies, publicState: {
    finishId: "new-front-color", availableFinishes: [{
      id: "new-front-color", label: "Branco novo", color: "#ffffff", textureAsset: "", textureSize: "cover"
    }]
  } });
  assert.equal(a.getState().finishId, "new-front-color");
  assert.equal(a.getFinishes()[0].label, "Branco novo");
  assert.equal(a.setGlobalFinish("steel"), false);
  assert.throws(() => factory.createRepositoryAdapter({ ...dependencies, publicState: {
    finishId: "new-front-color", availableFinishes: [{
      id: "new-front-color", label: "Bad", color: "#ffffff", textureAsset: "https://malicious.example/track.png", textureSize: "cover"
    }]
  } }), /Invalid published finish/);
});


class SceneFallbackTestElement {
  constructor(tagName) {
    this.tagName = String(tagName).toUpperCase();
    this.className = "";
    this.children = [];
    this.parentElement = null;
    this.dataset = {};
    this.style = { setProperty() {} };
    this.attributes = new Map();
    this.listeners = new Map();
    this.hidden = false;
    this.disabled = false;
    this.complete = false;
    this.naturalWidth = 0;
    this.src = "";
    this.tabIndex = -1;
  }
  get classList() {
    const node = this;
    return {
      contains(name) { return node.className.split(/\s+/).includes(name); },
      add(name) { if (!this.contains(name)) node.className = `${node.className} ${name}`.trim(); },
      remove(name) { node.className = node.className.split(/\s+/).filter((item) => item && item !== name).join(" "); },
      toggle(name, force) {
        const enabled = force === undefined ? !this.contains(name) : Boolean(force);
        if (enabled) this.add(name); else this.remove(name);
        return enabled;
      }
    };
  }
  append(...nodes) {
    for (const node of nodes) { node.parentElement = this; this.children.push(node); }
  }
  replaceChildren(...nodes) {
    this.children.forEach((node) => { node.parentElement = null; });
    this.children = [];
    this.append(...nodes);
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name === "class") this.className = String(value);
  }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  removeAttribute(name) { this.attributes.delete(name); }
  addEventListener(type, listener, capture = false) {
    const items = this.listeners.get(type) || [];
    items.push({ listener, capture });
    this.listeners.set(type, items);
  }
  removeEventListener(type, listener) {
    this.listeners.set(type, (this.listeners.get(type) || []).filter((item) => item.listener !== listener));
  }
  contains(target) {
    return target === this || this.children.some((child) => child.contains(target));
  }
  closest(selector) {
    let current = this;
    while (current) {
      if (selector === ".layer-group" && current.classList.contains("layer-group")) return current;
      if (selector === "[data-select-scene-entity]" && current.dataset.selectSceneEntity) return current;
      current = current.parentElement;
    }
    return null;
  }
  querySelectorAll(selector) {
    const found = [];
    const visit = (node) => {
      for (const child of node.children) {
        if ((selector === "img" && child.tagName === "IMG")
          || (selector === ".layer-group" && child.classList.contains("layer-group"))
          || (selector === ".scene-hotspots" && child.classList.contains("scene-hotspots"))
          || (selector === ".selection-frame" && child.classList.contains("selection-frame"))
          || (selector === "[data-select-scene-entity]" && child.dataset.selectSceneEntity)
          || (selector === ".scene-image-fallback" && child.classList.contains("scene-image-fallback"))) found.push(child);
        visit(child);
      }
    };
    visit(this);
    return found;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  focus() { fixture.document.activeElement = this; }
}

test("viewer mounts the real shared scene renderer and keeps selection accessible across remount", () => {
  const previousDocument = fixture.document;
  const document = {
    listeners: new Map(), activeElement: null,
    body: new SceneFallbackTestElement("body"),
    documentElement: new SceneFallbackTestElement("html"),
    createElement: (tag) => new SceneFallbackTestElement(tag),
    addEventListener(type, listener) {
      const items = this.listeners.get(type) || [];
      items.push(listener);
      this.listeners.set(type, items);
    },
    removeEventListener(type, listener) {
      this.listeners.set(type, (this.listeners.get(type) || []).filter((item) => item !== listener));
    }
  };
  fixture.document = document;
  try {
    const calls = { layers: [], hotspots: [] };
    const shared = fixture.CasaModulesSceneComponent;
    const sceneComponent = {
      ...shared,
      renderLayers(...args) { calls.layers.push(args); return shared.renderLayers(...args); },
      renderHotspots(...args) { calls.hotspots.push(args); return shared.renderHotspots(...args); }
    };
    const sourceBefore = JSON.stringify(scene);
    const adapter = factory.createRepositoryAdapter({ ...dependencies, inlineMasks: null, sceneComponent });
    const stage = new SceneFallbackTestElement("section");
    adapter.mount(stage);
    assert(calls.layers.length && calls.hotspots.length, "viewer mounts through the shared renderer");
    for (const args of calls.layers) {
      assert.equal(args[5], undefined, "viewer does not supply Configurator layer preparation");
    }
    for (const args of calls.hotspots) {
      assert.equal(args[4], undefined, "viewer does not supply Configurator hotspot filtering");
    }
    assert.equal(JSON.stringify(scene), sourceBefore, "viewer mounting leaves authored scene unchanged");

    const hotspots = stage.querySelector(".scene-hotspots");
    const frame = stage.querySelector(".selection-frame");
    const buttons = hotspots.querySelectorAll("[data-select-scene-entity]");
    assert.equal(stage.children[1].querySelectorAll(".layer-group").length, scene.entities.length);
    assert.equal(buttons.length, 7);
    assert.match(stage.getAttribute("aria-label"), /Use as setas/);
    assert.equal(buttons[0].getAttribute("aria-pressed"), "true");
    assert.equal(buttons[0].hidden, false);
    assert.equal(frame.hidden, false);

    const firstProduct = catalog.modules.find((product) => product.entityId === buttons[0].dataset.entityId);
    assert.equal(buttons[0].getAttribute("aria-label"), `Selecionar módulo ${firstProduct.referenceLabel}, ${firstProduct.title}`);
    const second = buttons.find((button) => button.dataset.entityId === "module-02");
    hotspots.listeners.get("click")[0].listener({ target: second });
    assert.equal(adapter.getState().selectedEntityId, "module-02");
    assert.equal(second.getAttribute("aria-pressed"), "true");
    assert.equal(frame.style.left, second.style.left);

    second.focus();
    adapter.mount(stage);
    assert.equal(document.listeners.get("keydown").length, 1);
    assert.equal(stage.querySelector(".scene-hotspots").querySelectorAll("[data-select-scene-entity]")[1], second,
      "repeated mount must preserve the existing controls");
    assert.equal(document.activeElement, second, "repeated mount must preserve focus");
    assert.equal(adapter.setGlobalFinish("cocoa"), true);
    const restored = stage.querySelector(".scene-hotspots").querySelectorAll("[data-select-scene-entity]")
      .find((button) => button.dataset.entityId === "module-02");
    assert.notEqual(restored, second, "finish redraw replaces the hotspot");
    assert.equal(document.activeElement, restored, "finish redraw restores focus to the same module");
    assert.equal(restored.getAttribute("aria-pressed"), "true");
    const outside = new SceneFallbackTestElement("button");
    outside.focus();
    assert.equal(adapter.setGlobalFinish("steel"), true);
    assert.equal(document.activeElement, outside, "finish changes do not steal focus from external controls");
    let prevented = false;
    document.activeElement = stage;
    document.listeners.get("keydown")[0]({ key: "ArrowRight", target: stage, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(adapter.getState().selectedEntityId, "module-03");
    const third = stage.querySelector(".scene-hotspots").querySelectorAll("[data-select-scene-entity]")
      .find((button) => button.dataset.entityId === "module-03");
    assert.equal(third.getAttribute("aria-pressed"), "true");
    assert.equal(document.activeElement, third);

    adapter.unmount();
    assert.equal(document.listeners.get("keydown").length, 0, "unmount releases the global keyboard listener");
    assert.equal((stage.listeners.get("error") || []).length, 0, "unmount releases the stage error listener");
    assert.equal(stage.children.length, 0, "unmount removes the owned scene");
    assert.equal(stage.dataset.keyboardGlobal, undefined);
    const nextStage = new SceneFallbackTestElement("section");
    adapter.mount(nextStage);
    assert.equal(document.listeners.get("keydown").length, 1, "remount binds one listener");
    assert.equal(adapter.getState().selectedEntityId, "module-03", "remount preserves selection");
    adapter.unmount();
    adapter.unmount();
    assert.equal(document.listeners.get("keydown").length, 0, "repeated unmount is safe");
  } finally {
    if (previousDocument === undefined) delete fixture.document;
    else fixture.document = previousDocument;
  }
});

test("scene asset errors cover the stage only for the base or a visible layer", () => {
  const previousDocument = fixture.document;
  const previousTheme = fixture.CASA_UI_THEME;
  const testCopy = {
    "viewer.scene.accessibleInstruction": "Cena acessível via catálogo",
    "viewer.scene.imageAlt": "Alt via catálogo",
    "viewer.scene.hotspotsLabel": "Grupo via catálogo",
    "viewer.scene.fallbackStatus": "Status via catálogo",
    "viewer.scene.fallbackDescription": "Descrição via catálogo",
    "viewer.scene.fallbackAccessibleLabel": "Erro acessível via catálogo"
  };
  fixture.CASA_UI_THEME = { getCopy(key, fallback) { return testCopy[key] || fallback; } };
  fixture.document = { createElement: (tag) => new SceneFallbackTestElement(tag), addEventListener() {} };
  const sceneComponent = {
    createSelectionFrame() { return new SceneFallbackTestElement("div"); },
    renderLayers(currentScene, base, layers) {
      base.src = currentScene.baseAsset;
      for (const id of ["module-01", "tempered-glass"]) {
        const entity = currentScene.entities.find((item) => item.id === id);
        const group = new SceneFallbackTestElement("div");
        group.className = "layer-group";
        group.dataset.entityId = entity.id;
        const image = new SceneFallbackTestElement("img");
        image.src = entity.asset;
        group.append(image);
        layers.append(group);
      }
    },
    renderHotspots(currentScene, products, target) { target.className = "scene-hotspots"; },
    updateHotspots() {},
    renderSelectionFrame() {},
    bindKeyboard() {},
    applyFinishAppearance() {}
  };
  try {
    const adapter = factory.createRepositoryAdapter({ ...dependencies, sceneComponent });
    const stage = new SceneFallbackTestElement("div");
    adapter.mount(stage);
    const base = stage.children[0];
    const layers = stage.children[1];
    const hotspots = stage.children[2];
    const frame = stage.children[3];
    const fallback = stage.children[4];
    assert.equal(stage.getAttribute("aria-label"), testCopy["viewer.scene.accessibleInstruction"]);
    assert.equal(base.alt, testCopy["viewer.scene.imageAlt"]);
    assert.equal(hotspots.getAttribute("aria-label"), testCopy["viewer.scene.hotspotsLabel"]);
    const moduleGroup = layers.children.find((group) => group.dataset.entityId === "module-01");
    const hiddenGroup = layers.children.find((group) => group.dataset.entityId === "tempered-glass");
    hiddenGroup.classList.add("is-hidden");
    const errorListener = stage.listeners.get("error")?.[0];
    assert(errorListener, "error capture must be attached to the scene stage");
    assert.equal(errorListener.capture, true, "image error does not bubble, so capture is required");
    assert.equal(fallback.hidden, true);

    const outside = new SceneFallbackTestElement("button");
    outside.focus();
    errorListener.listener({ target: hiddenGroup.children[0] });
    assert.equal(fallback.hidden, true, "an invisible layer must not invalidate the current scene");

    assert.equal(fixture.document.activeElement, outside, "irrelevant errors do not move focus");
    const focusedHotspot = new SceneFallbackTestElement("button");
    hotspots.append(focusedHotspot);
    focusedHotspot.focus();
    errorListener.listener({ target: moduleGroup.children[0] });
    assert.equal(fixture.document.activeElement, stage, "focus moves before hiding scene controls");
    assert.equal(fallback.hidden, false);
    assert.equal(fallback.getAttribute("role"), "alert");
    assert.equal(fallback.children[1].textContent, testCopy["viewer.scene.fallbackStatus"]);
    assert.equal(fallback.children[2].textContent, testCopy["viewer.scene.fallbackDescription"]);
    assert.deepEqual([base, layers, hotspots, frame].map((node) => node.hidden), [true, true, true, true]);
    assert.equal(stage.getAttribute("aria-label"), testCopy["viewer.scene.fallbackAccessibleLabel"]);
  } finally {
    fixture.document = previousDocument;
    if (previousTheme === undefined) delete fixture.CASA_UI_THEME;
    else fixture.CASA_UI_THEME = previousTheme;
  }
});

test("resolved finish masks must exist in the inline bundle before a finish is applied", () => {
  const entity = { id: "module-01", maskAsset: "assets/kitchen/masks/01.png" };
  const group = { dataset: { entityId: entity.id }, style: { setProperty() {} } };
  const layer = { closest(selector) { return selector === ".layer-group" ? group : null; } };
  assert.throws(() => fixture.CasaModulesSceneComponent.applyFinishAppearance({
    scene: { entities: [entity] }, layers: { querySelectorAll() { return [layer]; } },
    products: [{ entityId: entity.id, commercial: { finishEligible: true } }],
    inlineMasks: {}, resolved: {}, finish: { color: "#ffffff" },
    finishApi: { resolveMaskAsset() { return "assets/kitchen/masks/missing-variant.png"; } }
  }), (error) => error.name === "SceneAssetUnavailableError" && /missing-variant/.test(error.message));
});

test("only the public projection can supply a displayed base price", () => {
  const localCatalog = structuredClone(catalog);
  const product = localCatalog.modules[0];
  product.basePriceCents = 123456; // A physical catalog must never authorize a public price.
  const deps = { ...dependencies, catalog: localCatalog };
  const priceOf = (publicModules) => factory.createRepositoryAdapter({ ...deps, publicModules }).modules[0].basePriceCents;
  const published = { id: product.entityId, title: product.title };
  assert.equal(priceOf(null), undefined, "standalone physical fallback has no public price");
  assert.equal(priceOf([published]), undefined, "an omitted public price cannot fall back to the catalog");
  for (const cents of [0, -1, 100000001, 1.5, "45200", NaN, null]) {
    assert.equal(priceOf([{ ...published, basePriceCents: cents }]), undefined, "invalid public price is omitted");
  }
  for (const cents of [1, 45200, 100000000]) {
    assert.equal(priceOf([{ ...published, basePriceCents: cents }]), cents, "authorized price is preserved");
  }
});
test("missing prepared structure masks leave the previous scene intact", () => {
  const scene = {
    baseAsset: "new-base.png", canvas: { width: 100, height: 80 },
    entities: [
      { id: "module-01", zIndex: 1, maskAsset: "first.png", structureMasks: { shadow: "assets/kitchen/masks/structure-01-shadow.png", highlight: "assets/kitchen/masks/structure-01-highlight.png" } },
      { id: "module-02", zIndex: 2, maskAsset: "second.png", structureMasks: { shadow: "assets/kitchen/masks/structure-02-shadow.png", highlight: "assets/kitchen/masks/structure-02-highlight.png" } }
    ]
  };
  const base = { src: "previous.png", width: 10, height: 10 };
  let replacements = 0, preparations = 0;
  const layers = { replaceChildren() { replacements++; } };
  const masks = {
    "first.png": "first", "second.png": "second",
    "assets/kitchen/masks/structure-01-shadow.png": "shadow",
    "assets/kitchen/masks/structure-01-highlight.png": "highlight",
    "assets/kitchen/masks/structure-02-shadow.png": "shadow"
  };
  assert.throws(() => fixture.CasaModulesSceneComponent.renderLayers(scene, base, layers, masks, "", {
    prepareEntity(entity) { preparations++; return entity; }
  }), (error) => error.name === "SceneAssetUnavailableError" && /structure-02-highlight/.test(error.message));
  assert.deepEqual(base, { src: "previous.png", width: 10, height: 10 });
  assert.equal(replacements, 0);
  assert.equal(preparations, 2);
});

test("a later missing finish mask cannot partially change earlier layers", () => {
  const entities = [{ id: "module-01" }, { id: "module-02" }];
  let writes = 0;
  const layers = entities.map((entity) => ({
    dataset: {}, style: { setProperty() { writes++; } },
    closest() { return { dataset: { entityId: entity.id }, style: { setProperty() { writes++; } } }; }
  }));
  assert.throws(() => fixture.CasaModulesSceneComponent.applyFinishAppearance({
    scene: { entities }, layers: { querySelectorAll: () => layers },
    products: entities.map((entity) => ({ entityId: entity.id, commercial: { finishEligible: true } })),
    inlineMasks: { "module-01.png": "available" }, resolved: {}, finish: { color: "#ffffff" },
    finishApi: { resolveMaskAsset: (entity) => entity.id + ".png" }
  }), (error) => error.name === "SceneAssetUnavailableError" && /module-02/.test(error.message));
  assert.equal(writes, 0);
  assert.deepEqual(layers.map((layer) => layer.dataset), [{}, {}]);
  assert.equal(layers[0].style.backgroundColor, undefined);
});


test("shared scene rendering accepts consumer geometry without rewriting the source scene", () => {
  const previousDocument = fixture.document;
  fixture.document = { createElement: (tag) => new SceneFallbackTestElement(tag) };
  try {
    const source = {
      baseAsset: "base.png", canvas: { width: 100, height: 80 },
      entities: [
        { id: "second", alias: "02", asset: "second.png", zIndex: 2 },
        { id: "first", alias: "01", asset: "first.png", zIndex: 1 }
      ]
    };
    const before = JSON.stringify(source);
    const render = (options) => {
      const base = new SceneFallbackTestElement("img");
      const layers = new SceneFallbackTestElement("div");
      fixture.CasaModulesSceneComponent.renderLayers(source, base, layers, null, "", options);
      return { base, layers };
    };
    const viewer = render();
    const configured = render({
      prepareEntity: (entity) => ({ ...entity, asset: "configured/" + entity.asset }),
      setLayerZIndex: true
    });
    assert.equal(JSON.stringify(source), before, "consumer preparation must leave source data unchanged");
    assert.equal(viewer.base.src, "base.png");
    assert.equal(viewer.base.width, 100);
    assert.deepEqual(viewer.layers.children.map((group) => group.dataset.entityId), ["first", "second"]);
    assert.deepEqual(viewer.layers.children.map((group) => group.children[0].src), ["first.png", "second.png"]);
    assert.deepEqual(configured.layers.children.map((group) => group.children[0].src), ["configured/first.png", "configured/second.png"]);
    assert.deepEqual(configured.layers.children.map((group) => group.style.zIndex), ["1", "2"]);
    assert(viewer.layers.children.every((group) => group.style.zIndex === undefined));
  } finally {
    if (previousDocument === undefined) delete fixture.document;
    else fixture.document = previousDocument;
  }
});

test("local laundry study mounts real layers and keyboard selection without kitchen finishes", () => {
  const previousDocument = fixture.document;
  const listeners = new Map();
  const document = {
    activeElement: null,
    body: new SceneFallbackTestElement("body"),
    documentElement: new SceneFallbackTestElement("html"),
    createElement: tag => new SceneFallbackTestElement(tag),
    addEventListener(type, listener) {
      const items = listeners.get(type) || [];
      items.push(listener); listeners.set(type, items);
    },
    removeEventListener(type, listener) {
      listeners.set(type, (listeners.get(type) || []).filter(item => item !== listener));
    }
  };
  fixture.document = document;
  try {
    const study = fixture.CASA_LAUNDRY_STUDY;
    const adapter = factory.createLocalStudyAdapter(study);
    const stage = new SceneFallbackTestElement("section");
    adapter.mount(stage);
    assert.match(stage.getAttribute("aria-label"), /Lavanderia/);
    assert.equal(stage.children[0].src, study.scene.baseAsset);
    const buttons = stage.querySelectorAll("[data-select-scene-entity]");
    assert.deepEqual(buttons.map(button => button.dataset.entityId), ["laundry-upper", "laundry-base"]);
    assert.equal(buttons[0].getAttribute("aria-pressed"), "true");
    document.activeElement = stage;
    let prevented = false;
    listeners.get("keydown")[0]({ key: "ArrowRight", target: stage, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(adapter.getState().selectedEntityId, "laundry-base");
    assert.equal(buttons[1].getAttribute("aria-pressed"), "true");
    assert.equal(adapter.getState().finishId, null);
    assert.equal(adapter.getFinishes().length, 0);
    assert.equal(adapter.setGlobalFinish("cocoa"), false);
    adapter.unmount();
    assert.equal((listeners.get("keydown") || []).length, 0);
    assert.equal(stage.children.length, 0);
    const exposed = vm.runInContext("({ ...CASA_LAUNDRY_STUDY, capabilities: { ...CASA_LAUNDRY_STUDY.capabilities, public: true } })", fixture);
    const priced = vm.runInContext("({ ...CASA_LAUNDRY_STUDY, capabilities: { ...CASA_LAUNDRY_STUDY.capabilities, pricing: true } })", fixture);
    assert.throws(() => factory.createLocalStudyAdapter(exposed), /não comerciais/);
    assert.throws(() => factory.createLocalStudyAdapter(priced), /price book/);
  } finally {
    if (previousDocument === undefined) delete fixture.document;
    else fixture.document = previousDocument;
  }
});
