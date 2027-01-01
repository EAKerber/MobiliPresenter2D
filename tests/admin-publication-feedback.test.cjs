"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const configurationCore = require("../app/core/configuration.js");
const defaults = require("../app/data/configurator-settings.js");
const catalog = require("../app/data/catalog-data.js");
const priceBook = require("../app/data/mock-price-book.js");
const scene = require("../app/data/scene-data.js");

const source = fs.readFileSync(require.resolve("../app/admin/admin.js"), "utf8");
const start = source.indexOf("class AdminPublicationError extends Error");
const end = source.indexOf("function beginAdminView(", start);
assert.ok(start >= 0 && end > start);
const publicationCopy = {
  publicationOutcomeUnknown: "Resultado não confirmado. Recarregue antes de tentar novamente.",
  configurationReadFailed: "Não foi possível ler a configuração."
};
const context = vm.createContext({ publicationCopy, configurationCore, catalog, priceBook, scene, isCurrentPublication: lock => lock === true, fetch: async () => { throw Error("private network diagnostic"); } });
vm.runInContext(source.slice(start, end) + source.slice(source.indexOf("// A successful response alone")) + "; globalThis.api = { AdminPublicationError, publicationFeedback, publicationPayload, publicationResponseFailure, requestPublication, confirmLegacyPublication };", context);
const api = context.api;


test("legacy publication requires matching response and independent readback", async () => {
  const candidate = configurationCore.createDefaultAdministration(defaults, catalog, priceBook, scene);
  const previous = { revision: candidate.revision };
  const expected = configurationCore.normalizeConfiguratorSettings(candidate, catalog, priceBook, scene);
  expected.revision = previous.revision + 1;
  const confirm = payload => api.confirmLegacyPublication(payload, candidate, previous, true);
  let requests = 0;
  context.fetch = async (url, options) => {
    requests++;
    assert.equal(url, "/api/configuration");
    assert.equal(options.cache, "no-store");
    assert.equal(options.credentials, "same-origin");
    return { ok: true, json: async () => structuredClone(expected) };
  };
  assert.deepEqual(await confirm(expected), expected);
  assert.equal(requests, 1);
  const unknown = error => api.publicationFeedback(error, "fallback") === publicationCopy.publicationOutcomeUnknown;
  await assert.rejects(confirm({ ...expected, revision: previous.revision }), unknown);
  assert.equal(requests, 1, "a mismatched write response must not be confirmed");
  context.fetch = async () => ({ ok: false, json: async () => null });
  await assert.rejects(confirm(expected), unknown);
  context.fetch = async () => ({ ok: true, json: async () => ({ ...expected, revision: previous.revision }) });
  await assert.rejects(confirm(expected), unknown);
  context.fetch = async () => { throw Error("private transport failure"); };
  await assert.rejects(confirm(expected), unknown);
  context.fetch = async () => { throw Error("private network diagnostic"); };
});

test("only intentional publication errors can provide visible feedback", () => {
  assert.equal(api.publicationFeedback(new api.AdminPublicationError("Conflito de revisão."), "fallback"), "Conflito de revisão.");
  for (const error of [new Error("private network diagnostic"), { message: "private response" }, null]) {
    assert.equal(api.publicationFeedback(error, "fallback"), "fallback");
  }
});

test("transport and unreadable successful responses require a readback", async () => {
  await assert.rejects(api.requestPublication({ method: "PUT" }), error =>
    api.publicationFeedback(error, "fallback") === publicationCopy.publicationOutcomeUnknown);
  await assert.rejects(api.publicationPayload({ ok: true, json: async () => { throw Error("private JSON diagnostic"); } }), error =>
    api.publicationFeedback(error, "fallback") === publicationCopy.publicationOutcomeUnknown);
  assert.equal(await api.publicationPayload({ ok: false, json: async () => { throw Error("private JSON diagnostic"); } }), null);
});

test("server diagnostics are never returned as publication feedback", () => {
  assert.equal(api.publicationResponseFailure({ status: 500 }, { error: "private server diagnostic" }, "fallback"), publicationCopy.publicationOutcomeUnknown);
  assert.equal(api.publicationResponseFailure({ status: 400 }, { error: "private server diagnostic" }, "fallback"), "fallback");
});

test("both publication handlers distinguish unexpected failures before and after a write", () => {
  const handlers = source.slice(source.indexOf('persistHandlesButton.addEventListener("click"'), source.indexOf("onAuthChange((_event, user)"));
  assert.equal((handlers.match(/publicationFeedback\(error, writeStarted \?/g) || []).length, 2);
  assert.equal((handlers.match(/writeStarted = true;/g) || []).length, 3);
  assert.doesNotMatch(handlers, /setMessage\(saveMessage, error\.message/);
});


test("invalid hierarchy feedback never exposes validator diagnostics or commits the draft", () => {
  const start = source.indexOf("function hierarchyErrors(");
  const end = source.indexOf("function defaultEmptyPlacement(", start);
  assert.ok(start >= 0 && end > start);
  const messages = [];
  const original = { stages: [] };
  const candidate = { stages: ["invalid"] };
  const ctx = {
    configurationCore: {}, catalog: {}, priceBook: {}, scene: {}, saveMessage: {},
    model: original,
    hierarchyCore: { validate: () => ["invalid section behavior: private-stage-id"] },
    hierarchyStructureValidationCandidate: value => value,
    publicationCopy: { compatiblePayloadRejected: "Confira nomes e itens selecionados." },
    setMessage: (_element, message, kind) => messages.push([message, kind])
  };
  vm.runInNewContext(source.slice(start, end) + "; globalThis.commitHierarchy = commitHierarchy;", ctx);
  assert.equal(ctx.commitHierarchy(candidate), false);
  assert.equal(ctx.model, original);
  assert.deepEqual(messages, [["Confira nomes e itens selecionados.", "error"]]);
  assert.match(source, /if \(hierarchyValidation.length\) throw new AdminPublicationError\(publicationCopy.compatiblePayloadRejected\)/);
});

test("publication validation never presents raw schema diagnostics", () => {
  const handles = source.slice(source.indexOf('const validationErrors = configurationCore.validateConfiguratorSettings'), source.indexOf('setMessage(saveMessage, publicationCopy.handlesPersisting'));
  assert.match(handles, /validationErrors\.length\) throw new AdminPublicationError\(publicationCopy\.compatiblePayloadRejected\)/);
  const projection = source.slice(source.indexOf('if (!projection.ok)'), source.indexOf('setMessage(saveMessage, publicationCopy.compatiblePublishing'));
  assert.match(projection, /new AdminPublicationError\(publicationCopy\.hierarchyProjectionFallback\)/);
  assert.doesNotMatch(projection, /projection\.errors/);
  assert.match(projection, /hierarchyDraftBlocked/);
  assert.match(projection, /pricePublicationBlocked/);
});

test("invalid publication candidates use public copy and never write", async () => {
  const handlers = source.slice(source.indexOf('persistHandlesButton.addEventListener("click"'), source.indexOf("onAuthChange((_event, user)"));
  const feedback = source.slice(start, end);
  const messages = [];
  let handles, save, writes = 0;
  const copy = new Proxy({
    compatiblePayloadRejected: "Confira os dados.",
    hierarchyProjectionFallback: "Hierarquia indisponível.",
    hierarchyDraftBlocked: "Hierarquia alterada.",
    pricePublicationBlocked: "Preço bloqueado."
  }, { get: (target, key) => target[key] || String(key) });
  const original = { schemaVersion: "v3" };
  const ctx = {
    byId: () => ({ addEventListener: () => {} }),
    persistHandlesButton: { addEventListener: (_, fn) => { handles = fn; } },
    saveButton: { addEventListener: (_, fn) => { save = fn; } },
    editorPublicationState: null, publishedSource: original, model: {},
    configurationCore: { SCHEMA: "v3", validateConfiguratorSettings: () => ["private validator diagnostic"] },
    hierarchyCore: { SCHEMA: "v5", projectToLegacy: () => ({ ok: false, code: "invalid_hierarchy", errors: ["private validator diagnostic"] }) },
    catalog: {}, priceBook: {}, scene: {}, flowCore: {}, hierarchyDefaults: {},
    publicationCopy: copy, saveMessage: {},
    lockEditorForPublication: () => { ctx.editorPublicationState = {}; return true; },
    unlockEditorAfterPublication: () => { ctx.editorPublicationState = null; },
    isCurrentPublication: () => true,
    baselineHierarchyFor: () => ({}),
    fetch: async () => ({ ok: true, json: async () => original }),
    handlesRepairPlan: () => ({ ok: true, needed: true, candidate: {} }),
    legacyStageRepair: { verifyHandlesOnlyDelta: () => ({ ok: true }) },
    validatePricingInputs: () => true, hierarchyErrors: () => [],
    setMessage: (_, message, kind, blocking) => messages.push([message, kind, blocking]),
    requestPublication: () => { writes++; throw Error("unexpected write"); }
  };
  vm.runInNewContext(feedback + "\n" + handlers, ctx);
  await handles();
  assert.deepEqual(messages.at(-1), ["Confira os dados.", "error", true]);
  await save();
  assert.deepEqual(messages.at(-1), ["Hierarquia indisponível.", "error", true]);
  assert.equal(writes, 0);
});
test("handle repair failures use bounded UI copy and never write", async () => {
  const handlers = source.slice(source.indexOf('persistHandlesButton.addEventListener("click"'), source.indexOf("onAuthChange((_event, user)"));
  for (const [plan, delta, expected] of [
    [{ ok: false, code: "unsupported_source", message: "private diagnostic" }, null, "handlesRequireV3"],
    [{ ok: false, code: "wrong_owner", message: "private diagnostic" }, null, "handlesPlanFallback"],
    [{ ok: true, needed: true, candidate: {} }, { ok: false, message: "private diagnostic" }, "handlesDeltaFallback"]
  ]) {
    let handles, writes = 0;
    const messages = [];
    const original = { schemaVersion: "v3" };
    const copy = new Proxy({}, { get: (_, key) => String(key) });
    const ctx = {
      byId: () => ({ addEventListener: () => {} }),
      persistHandlesButton: { addEventListener: (_, fn) => { handles = fn; } },
      saveButton: { addEventListener: () => {} },
      editorPublicationState: null, publishedSource: original, model: {},
      configurationCore: { SCHEMA: "v3" }, hierarchyCore: { SCHEMA: "v5" },
      publicationCopy: copy, saveMessage: {}, baselineHierarchyFor: () => ({}),
      lockEditorForPublication: () => { ctx.editorPublicationState = {}; return true; },
      unlockEditorAfterPublication: () => { ctx.editorPublicationState = null; },
      isCurrentPublication: () => true,
      fetch: async () => ({ ok: true, json: async () => original }),
      handlesRepairPlan: () => plan,
      legacyStageRepair: { verifyHandlesOnlyDelta: () => delta },
      setMessage: (_, message, kind, blocking) => messages.push([message, kind, blocking]),
      requestPublication: () => { writes++; throw Error("unexpected write"); }
    };
    vm.runInNewContext(source.slice(start, end) + "\n" + handlers, ctx);
    await handles();
    assert.deepEqual(messages.at(-1), [expected, "error", true]);
    assert.equal(writes, 0);
  }
});

test("repeated status is re-announced without restoring superseded messages", () => {
  const start = source.indexOf("function setMessage(");
  const end = source.indexOf("function syncPasswordReveal(", start);
  assert.ok(start >= 0 && end > start);
  const frames = [];
  const context = { requestAnimationFrame: callback => frames.push(callback) };
  const helper = source.slice(source.indexOf("function repeatAdminMessage("));
  vm.runInNewContext(source.slice(start, end) + helper + "; globalThis.set = setMessage;", context);
  const announcements = [];
  const ownerDocument = { createElement: () => ({ textContent: "", style: {}, setAttribute() {} }), body: { append: node => announcements.push(node) } };
  const element = { textContent: "", dataset: {}, ownerDocument };
  const flush = () => { while (frames.length) frames.shift()(); };
  context.set(element, "Invalid", "error");
  context.set(element, "Invalid", "error");
  assert.equal(element.textContent, "Invalid");
  assert.equal(announcements[0].textContent, "");
  flush();
  assert.equal(announcements[0].textContent, "Invalid");
  assert.equal(element.textContent, "Invalid");
  assert.equal(element.dataset.kind, "error");
  context.set(element, "Invalid", "error");
  context.set(element, "Ready", "success");
  flush();
  assert.equal(element.textContent, "Ready");
  assert.equal(element.dataset.kind, "success");
  context.set(element, "Ready", "success");
  context.set(element, "");
  flush();
  assert.equal(element.textContent, "");
  assert.equal(element.dataset.kind, "");
});
test("repeated blocking alerts retain their priority while ordinary status stays polite", () => {
  const start = source.indexOf("function setMessage(");
  const end = source.indexOf("function syncPasswordReveal(", start);
  const frames = [];
  const nodes = [];
  const context = { requestAnimationFrame: callback => frames.push(callback) };
  vm.runInNewContext(source.slice(start, end) + source.slice(source.indexOf("function repeatAdminMessage("))
    + "; globalThis.set = setMessage;", context);
  const document = {
    createElement: () => ({ textContent: "", style: {}, attributes: {}, setAttribute(key, value) { this.attributes[key] = value; } }),
    body: { append: node => nodes.push(node) }
  };
  for (const role of ["alert", "status"]) {
    const element = { textContent: "", dataset: {}, ownerDocument: document, getAttribute: () => role };
    context.set(element, "Falha", "error");
    context.set(element, "Falha", "error");
    while (frames.length) frames.shift()();
    const node = nodes.at(-1);
    assert.equal(node.attributes.role, role);
    assert.equal(node.attributes["aria-atomic"], "true");
    assert.equal(node.textContent, "Falha");
    context.set(element, "Recuperado", "success");
    assert.equal(node.textContent, "");
    assert.equal(element.textContent, "Recuperado");
  }
});
test("local blocking validation announces urgently and later status returns to polite", () => {
  const start = source.indexOf("function setMessage(");
  const end = source.indexOf("function syncPasswordReveal(", start);
  const context = { requestAnimationFrame() {} };
  vm.runInNewContext(source.slice(start, end) + source.slice(source.indexOf("function repeatAdminMessage("))
    + "; globalThis.set = setMessage;", context);
  const attributes = { role: "status", "aria-live": "polite" };
  const element = { dataset: {}, textContent: "", setAttribute(k, v) { attributes[k] = v; },
    getAttribute(k) { return attributes[k]; } };
  context.set(element, "Valor inválido", "error", true);
  assert.equal(attributes.role, "alert");
  assert.equal(attributes["aria-live"], "assertive");
  assert.equal(element.dataset.kind, "error");
  context.set(element, "Salvo", "success");
  assert.equal(attributes.role, "status");
  assert.equal(attributes["aria-live"], "polite");
  assert.equal(element.dataset.feedbackBlocking, undefined);
  for (const key of ["lastMaterialValidation", "lastHandleAvailabilityValidation", "stageLimitValidation", "invalidValueMessage"]) {
    assert.match(source, new RegExp(key + '[^\n]*"error", true'));
  }
});
test("invalid pricing drafts survive unrelated renders without crossing rule types", () => {
  const validation = source.slice(source.indexOf("function pricingInputError("), source.indexOf("function applyPricingInput("));
  const drafts = source.slice(source.indexOf("// Preserve invalid price text across unrelated editor renders"));
  const context = { pricingEditorCopy: { invalidAmountValue: "Valor inválido", invalidPercentageValue: "Percentual inválido" } };
  vm.runInNewContext(validation + drafts + "; globalThis.api = { captureInvalidPricingDrafts, restoreInvalidPricingDrafts, setPricingInputError };", context);
  function field(type, value, invalid = false) {
    const attrs = new Map();
    const note = {};
    const input = {
      dataset: { priceRole: "itemBase", priceId: "module-01", priceType: type, priceErrorId: "price-error" },
      value, validity: { valid: !invalid }, ownerDocument: { getElementById: () => note },
      getAttribute: key => attrs.get(key) || null,
      setAttribute: (key, value) => attrs.set(key, value),
      removeAttribute: key => attrs.delete(key), note
    };
    if (invalid) attrs.set("aria-invalid", "true");
    return input;
  }
  const old = field("amount", "", true);
  const root = fields => ({ querySelectorAll: selector => selector.includes("aria-invalid")
    ? fields.filter(input => input.getAttribute("aria-invalid") === "true") : fields });
  const saved = context.api.captureInvalidPricingDrafts(root([old]));
  const replacement = field("amount", "900.00");
  context.api.restoreInvalidPricingDrafts(root([replacement]), saved);
  assert.equal(replacement.value, "");
  assert.equal(replacement.getAttribute("aria-invalid"), "true");
  assert.equal(replacement.note.textContent, "Valor inválido");
  const changedType = field("percentage", "0.00");
  context.api.restoreInvalidPricingDrafts(root([changedType]), saved);
  assert.equal(changedType.value, "0.00");
  assert.equal(changedType.getAttribute("aria-invalid"), null);
});

test("invalid pricing announces a blocking error and recovery restores ordinary status", () => {
  const handler = source.slice(source.indexOf('pricingList.addEventListener("change"'), source.indexOf("async function showUser("));
  let change;
  const messages = [];
  const ctx = {
    pricingList: { addEventListener: (_, callback) => { change = callback; }, querySelector: () => null },
    applyPricingInput: input => input.error,
    saveMessage: { textContent: "Valor inválido" },
    pricingEditorCopy: { invalidAmountValue: "Valor inválido", invalidPercentageValue: "Percentual inválido" },
    setMessage: (_, message, kind = "", blocking = false) => messages.push([message, kind, blocking])
  };
  vm.runInNewContext(handler, ctx);
  const event = error => ({ target: { closest: selector => selector === "input[data-price-role]" ? { error } : null } });
  change(event("Valor inválido"));
  change(event(null));
  assert.deepEqual(messages, [["Valor inválido", "error", true], ["", "", false]]);
});
