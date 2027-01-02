import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const configuration = require("../app/core/configuration.js");
const source = readFileSync(new URL("../app/config/campaign-workspace.js", import.meta.url), "utf8");
const tick = () => new Promise(resolve => setImmediate(resolve));

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.dataset = {}; this.listeners = {}; }
  setAttribute() {}
  addEventListener(type, callback) { this.listeners[type] = callback; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  querySelectorAll() { return []; }
}

async function mount(targetId) {
  let host, state;
  const scene = { id: "scene", entities: [{ id: "module-01", kind: "module", controllable: true }] };
  const core = {
    createInitialState() {
      state = { visibilityByEntity: { "module-01": true }, globalSelections: { serviceIds: [] } };
      return state;
    },
    setEntityVisibility(s, id, value) { s.visibilityByEntity[id] = value; },
    setGlobalSelection() {},
    setGlobalService(s, id, value) {
      s.globalSelections.serviceIds = value ? [...new Set([...s.globalSelections.serviceIds, id])]
        : s.globalSelections.serviceIds.filter(item => item !== id);
    }
  };
  const api = {
    selection: () => ({ campaignId: "c", roomId: "r", unitId: null }),
    query: () => "campaignId=c&roomId=r",
    validateWorkspace: value => value,
    validate: value => value,
    loadScene: async (_, registry) => ({ context: { modules: [{ id: "module-01", status: "available" }] },
      resources: registry })
  };
  const buyer = { context: { collectionId: "collection", collectionRevision: 1, sceneId: "scene", sceneVersion: 1,
    modules: [{ id: "module-01", status: "available" }] }, objects: { "module-01": { title: "Módulo" } }, canNegotiate: true,
    lightingAvailable: false, services: [{ id: "svc", title: "Serviço" }], dependencies: [],
    events: [{ id: "event", triggerId: "module-01", when: "enabled", action: "set-enabled",
      targetId, enabled: true }] };
  const window = { CasaPublicCampaignContext: api, CASA_EM_MODULOS_SCENE: scene,
    CASA_EM_MODULOS_CATALOG: { modules: [{ entityId: "module-01" }] },
    CASA_EM_MODULOS_MASK_DATA: {}, CasaCampaignSceneBindings: { resolve: () => ({}),
      createResourceRegistry: ([resources]) => ({ resolve: () => resources }) },
    CasaModulesCore: core, CasaModulesConfiguration: configuration,
    CasaModulesVisibility: { resolveVisibility: () => ({}) },
    CasaModulesSceneComponent: { renderLayers() {}, renderHotspots() {}, updateHotspots() {} },
    addEventListener() {} };
  const document = { documentElement: { hasAttribute: () => true },
    createElement: tag => new Element(tag), createTextNode: text => ({ text }),
    querySelector: () => ({ before: node => { host = node; } }) };
  vm.runInNewContext(source, { window, document, location: { search: "?campaignId=c&roomId=r" },
    fetch: async () => ({ ok: true, json: async () => buyer }) });
  await tick();
  return { host, state };
}

function find(root, predicate) {
  if (predicate(root)) return root;
  for (const child of root.children || []) {
    const found = find(child, predicate);
    if (found) return found;
  }
}

test("service controls reflect forced rules and resynchronize after module changes", async () => {
  const { host } = await mount("svc");
  const fields = host.children.filter(node => node.tag === "fieldset");
  const moduleInput = fields[0].children[1].children[0];
  const serviceInput = fields[1].children[1].children[0];
  const submit = find(host, node => node.tag === "button");
  assert.equal(serviceInput.checked, true);
  serviceInput.checked = false; serviceInput.listeners.change();
  assert.equal(serviceInput.checked, true, "a forced service remains selected");
  assert.match(find(host, node => node.tag === "p" && node.textContent?.includes("ajustada")).textContent, /regras/);
  moduleInput.checked = false; moduleInput.listeners.change();
  assert.equal(serviceInput.checked, false, "service follows the updated effective state");
  serviceInput.checked = true; serviceInput.listeners.change();
  assert.equal(serviceInput.checked, true);
  assert.equal(submit.disabled, false);
});

test("a rule that activates a service outside the published scope blocks negotiation", async () => {
  const { host } = await mount("other-service");
  const submit = find(host, node => node.tag === "button");
  assert.equal(submit.disabled, true);
  assert.ok(find(host, node => node.tag === "p" && node.textContent?.includes("indisponíveis")));
});
