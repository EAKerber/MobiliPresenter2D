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
  "data/scene-data.js",
  "data/catalog-data.js",
  "core/state.js",
  "core/visibility.js",
  "core/validation.js",
  "core/finishes.js",
  "core/scene-geometry.js",
  "core/scene-component.js",
  "viewer/data.js",
  "viewer/public-data.js",
  "viewer/scene-adapters.js"
]) {
  vm.runInContext(readFileSync(path.join(appRoot, pathname), "utf8"), fixture, { filename: pathname });
}

class RenderElement {
  constructor(tagName, ownerDocument) {
    this.tagName = String(tagName).toUpperCase();
    this.ownerDocument = ownerDocument;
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
    this.tabIndex = -1;
    this.textContent = "";
    this.src = "";
    this.currentSrc = "";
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

  matches(selector) {
    if (selector === "img") return this.tagName === "IMG";
    if (selector === ".layer-group") return this.classList.contains("layer-group");
    if (selector === ".scene-hotspot") return this.classList.contains("scene-hotspot");
    if (selector === ".scene-image-fallback") return this.classList.contains("scene-image-fallback");
    if (selector === ".selection-frame") return this.classList.contains("selection-frame");
    if (selector === ".scene-hotspots") return this.classList.contains("scene-hotspots");
    if (selector === "[data-select-scene-entity]") return Boolean(this.dataset.selectSceneEntity);
    return false;
  }

  querySelectorAll(selector) {
    const found = [];
    const visit = (node) => {
      for (const child of node.children) {
        if (child.matches(selector)) found.push(child);
        visit(child);
      }
    };
    visit(this);
    return found;
  }

  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }

  focus() { this.ownerDocument.activeElement = this; }
}

class RenderDocument {
  constructor() {
    this.listeners = new Map();
    this.activeElement = null;
    this.body = new RenderElement("body", this);
    this.documentElement = new RenderElement("html", this);
  }

  createElement(tagName) { return new RenderElement(tagName, this); }

  addEventListener(type, listener) {
    const items = this.listeners.get(type) || [];
    items.push(listener);
    this.listeners.set(type, items);
  }

  dispatch(type, event) { (this.listeners.get(type) || []).forEach((listener) => listener(event)); }
}

test("viewer adapter mounts the real shared renderer with semantic pointer and keyboard selection", () => {
  const previousDocument = fixture.document;
  const document = new RenderDocument();
  fixture.document = document;
  try {
    const scene = fixture.CASA_EM_MODULOS_SCENE;
    const catalog = fixture.CASA_EM_MODULOS_CATALOG;
    const adapter = fixture.CASA_PUBLIC_SCENE_ADAPTERS.createRepositoryAdapter({
      scene,
      catalog,
      core: fixture.CasaModulesCore,
      visibility: fixture.CasaModulesVisibility,
      validation: fixture.CasaModulesValidation,
      inlineMasks: null
    });
    const stage = document.createElement("section");

    adapter.mount(stage);

    const layers = stage.children[1];
    const hotspots = stage.querySelector(".scene-hotspots");
    const frame = stage.querySelector(".selection-frame");
    const buttons = hotspots.querySelectorAll("[data-select-scene-entity]");
    assert.equal(layers.querySelectorAll(".layer-group").length, scene.entities.length);
    assert.equal(buttons.length, 7);
    assert.equal(stage.getAttribute("aria-label").includes("Use as setas"), true);
    assert.equal(buttons[0].getAttribute("aria-pressed"), "true");
    assert.equal(buttons[0].hidden, false);
    assert.equal(buttons[0].disabled, false);
    assert.equal(frame.hidden, false);

    const second = buttons.find((button) => button.dataset.entityId === "module-02");
    hotspots.listeners.get("click")[0].listener({ target: second });
    assert.equal(adapter.getState().selectedEntityId, "module-02");
    assert.equal(second.getAttribute("aria-pressed"), "true");
    assert.equal(frame.style.left, second.style.left);

    adapter.mount(stage);
    assert.equal(document.listeners.get("keydown").length, 1, "remount on the same stage must not bind keyboard twice");

    let prevented = false;
    document.activeElement = stage;
    document.dispatch("keydown", {
      key: "ArrowRight", target: stage, preventDefault() { prevented = true; }
    });
    assert.equal(prevented, true);
    assert.equal(adapter.getState().selectedEntityId, "module-03");
    const third = stage.querySelector(".scene-hotspots").querySelectorAll("[data-select-scene-entity]")
      .find((button) => button.dataset.entityId === "module-03");
    assert.equal(third.getAttribute("aria-pressed"), "true");
    assert.equal(document.activeElement, third, "keyboard selection moves focus to the selected visible hotspot");
  } finally {
    if (previousDocument === undefined) delete fixture.document;
    else fixture.document = previousDocument;
  }
});

