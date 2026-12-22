"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");

test("every ARC-13 occurrence has a reviewed or explicitly held disposition", () => {
  const inventory = require("../architecture/arc13/ui-text-candidates.json");
  const directory = path.join(root, "docs/architecture/arc13");
  const dispositions = new Map();
  for (const file of fs.readdirSync(directory).filter(name => name.includes("reviewed-overlay") && name.endsWith(".json"))) {
    const overlay = JSON.parse(fs.readFileSync(path.join(directory, file), "utf8"));
    for (const item of overlay.items || []) {
      const states = dispositions.get(item.id) || new Set();
      states.add(item.disposition.state);
      dispositions.set(item.id, states);
    }
  }
  const missing = inventory.entries.filter(entry => {
    const states = dispositions.get(entry.id);
    return !states || !(states.has("reviewed") || states.has("held"));
  });
  assert.deepEqual(missing.map(({ source, line, id }) => ({ source, line, id })), []);
});

test("administrative load errors expose only bounded copy and preserve retry policy", async () => {
  const vm = require("node:vm");
  const { AdminBootstrapRequestError } = await import("../app/core/admin-bootstrap-retry.mjs");
  const source = fs.readFileSync(path.join(root, "app/admin/admin.js"), "utf8");
  const start = source.indexOf("function showAdminLoadError(");
  const end = source.indexOf("\n// Restore focus", start);
  const helper = source.indexOf("function adminLoadErrorMessage(");
  assert.ok(start >= 0 && end > start && helper > end);
  const messages = [];
  const panel = { hidden: true, append() {} };
  const ctx = {
    AdminBootstrapRequestError, adminViewRun: 3, adminServiceError: panel,
    adminLoadCopy: { bootstrapFailures: { forbidden: "Sem permissão", network: "Sem conexão" },
      configurationLoadFailure: "Falha na configuração", configurationNotPublished: "Ainda não publicada",
      adminDataLoadFallback: "Falha administrativa", retryLoad: "Tentar novamente" },
    publicationCopy: { publicationOutcomeUnknown: "Resultado desconhecido", publishConflict: "Conflito" },
    setMessage: (_panel, message) => messages.push(message),
    document: { createElement: () => ({ addEventListener() {} }), createTextNode: text => text }
  };
  vm.runInNewContext(source.slice(start, end) + source.slice(helper) + "; Object.assign(globalThis, {showAdminLoadError, adminLoadErrorMessage});", ctx);
  assert.equal(ctx.adminLoadErrorMessage(new Error("private provider detail")), "Falha administrativa");
  assert.equal(ctx.adminLoadErrorMessage(new AdminBootstrapRequestError("network", "private detail")), "Sem conexão");
  assert.equal(ctx.adminLoadErrorMessage({ code: "forbidden", message: "private detail" }), "Falha administrativa");
  assert.equal(ctx.adminLoadErrorMessage(new Error("Conflito")), "Conflito");
  ctx.showAdminLoadError(new Error("private detail"), 2);
  assert.equal(messages.length, 0);
  ctx.showAdminLoadError(new AdminBootstrapRequestError("forbidden", "private detail"), 3);
  assert.deepEqual(messages, ["Sem permissão"]);
  assert.equal(panel.hidden, false);
  let retries = 0;
  ctx.document.createElement = () => ({ addEventListener() { retries++; } });
  ctx.showAdminLoadError({ code: "forbidden", message: "private detail" }, 3);
  assert.equal(retries, 1);
  assert.equal(messages.at(-1), "Falha administrativa");
  assert.equal((source.match(/setMessage\(adminServiceError, adminLoadErrorMessage\(error\), "error"\)/g) || []).length, 2);
});

test("pricing validation messages come only from the fixed catalog", () => {
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(root, "app/admin/admin.js"), "utf8");
  const a = source.indexOf("function pricingInputError(");
  const b = source.indexOf("function validatePricingInputs(", a);
  assert.ok(a >= 0 && b > a);
  const ctx = {
    pricingEditorCopy: { invalidPercentageValue: "Percentual inválido", invalidAmountValue: "Valor inválido" },
    saveMessage: { id: "save" },
    model: { pricing: { roles: { base: { a: { type: "amount", cents: 0 } } } } }
  };
  vm.runInNewContext(source.slice(a, b) + "; Object.assign(globalThis, {pricingInputError, applyPricingInput});", ctx);
  const attrs = new Map();
  const input = { value: "", valueAsNumber: 12.34, validity: { valid: false },
    dataset: { priceType: "percentage", priceRole: "base", priceId: "a" },
    setAttribute: (k, v) => attrs.set(k, v), getAttribute: k => attrs.get(k),
    removeAttribute: k => attrs.delete(k) };
  assert.equal(ctx.applyPricingInput(input), "Percentual inválido");
  assert.equal(attrs.get("aria-invalid"), "true");
  input.dataset.priceType = "amount";
  assert.equal(ctx.applyPricingInput(input), "Valor inválido");
  input.value = "12.34"; input.validity.valid = true;
  input.dataset.priceId = "missing";
  assert.equal(ctx.applyPricingInput(input), "Valor inválido");
  input.dataset.priceId = "a";
  assert.equal(ctx.applyPricingInput(input), "");
  assert.equal(ctx.model.pricing.roles.base.a.cents, 1234);
  assert.equal(attrs.has("aria-invalid"), false);
  assert.equal((source.match(/const error = applyPricingInput\(input\)/g) || []).length, 2);
});
