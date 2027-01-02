import test from "node:test";
import assert from "node:assert/strict";

class Element {
  constructor(tag = "div") { this.tag = tag; this.children = []; this.attrs = {}; this.events = {}; }
  setAttribute(key, value) { this.attrs[key] = value; }
  addEventListener(key, fn) { this.events[key] = fn; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  querySelectorAll(selector) {
    const matches = node => selector.split(",").some(s => s.startsWith("[")
      ? Object.hasOwn(node.attrs, s.slice(1,-1)) : node.tag === s);
    return this.children.flatMap(node => [ ...(matches(node) ? [node] : []), ...node.querySelectorAll(selector) ]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  click() { return this.events.click?.(); }
}
const settle = () => new Promise(resolve => setImmediate(resolve));
const response = status => ({ status, ok: status === 200, json: async () => ({revision: 0, catalog: null}) });

test("access loss clears campaign drafts and late responses cannot clear a newer session", async () => {
  const root = new Element(), tab = new Element("button");
  globalThis.document = { querySelector: s => s.includes("campaign-editor") ? root : tab,
    createElement: tag => new Element(tag), activeElement: null };
  globalThis.window = { CasaModulesCampaignContract: { SCHEMA: "CampaignCatalog 1.0", validateCatalog: () => [] },
    confirm: () => true, addEventListener() {} };
  let next = async () => response(200);
  globalThis.fetch = (...args) => next(...args);
  const { resetCampaignEditor } = await import("../app/admin/campaign-admin.mjs");
  const button = name => root.querySelectorAll("button").find(node => node.textContent === name);
  const status = () => root.querySelector("[data-campaign-status]")?.textContent;
  try {
    tab.click(); await settle();
    button("Adicionar registro").click();
    assert.ok(button("Remover registro"));
    next = async () => ({status: 403, ok: false, json: async () => { throw Error("not JSON"); }});
    button("Recarregar catálogo").click(); await settle();
    assert.match(status(), /permissão/);
    assert.equal(button("Remover registro"), undefined);
    assert.ok(button("Carregar catálogo"));
    let release;
    next = () => new Promise(resolve => { release = resolve; });
    button("Carregar catálogo").click();
    resetCampaignEditor();
    next = async () => response(200);
    tab.click(); await settle();
    assert.ok(button("Adicionar registro"));
    release(response(401)); await settle();
    assert.ok(button("Adicionar registro"));
    next = async () => response(401);
    button("Recarregar catálogo").click(); await settle();
    assert.match(status(), /Sessão expirada/);
    assert.equal(button("Adicionar registro"), undefined);
  } finally {
    delete globalThis.document; delete globalThis.window; delete globalThis.fetch;
  }
});