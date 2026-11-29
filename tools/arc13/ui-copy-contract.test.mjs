import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { parse } from "acorn";

const require = createRequire(import.meta.url);
const source = readFileSync(new URL("../../app/core/ui-copy.js", import.meta.url), "utf8");
const options = { ecmaVersion: "latest", sourceType: "script" };

// JavaScript object literals silently overwrite duplicate keys at runtime.
// Validate the literal before evaluating it; reuse ARC-13's pinned parser.
function readFrozenTree(node, scope = "catalog") {
  assert.equal(node?.type, "CallExpression", scope + " must be Object.freeze({...})");
  const callee = node.callee;
  assert(callee.type === "MemberExpression" && !callee.computed &&
    callee.object.name === "Object" && callee.property.name === "freeze",
    scope + " must be an explicitly frozen object");
  assert.equal(node.arguments.length, 1, scope + " must have one freeze argument");
  const object = node.arguments[0];
  assert.equal(object.type, "ObjectExpression", scope + " must be a static object");
  const seen = new Set();
  const entries = [];
  for (const property of object.properties) {
    assert(property.type === "Property" && property.kind === "init" && !property.computed &&
      !property.shorthand && !property.method, scope + " must have explicit static keys");
    const key = property.key.type === "Identifier" ? property.key.name : property.key.value;
    assert(typeof key === "string" && /^[A-Za-z][A-Za-z0-9_-]*$/.test(key), scope + " invalid semantic key");
    assert(!["constructor", "prototype", "__proto__"].includes(key), scope + " unsafe key " + key);
    assert(!seen.has(key), scope + " duplicate key " + key);
    seen.add(key);
    const name = scope + "." + key;
    const value = property.value;
    if (value.type === "Literal") {
      assert(typeof value.value === "string" && value.value.trim(), name + " must be nonblank text");
      assert(!/[{}]/.test(value.value.replace(/\{[A-Za-z][A-Za-z0-9]*\}/g, "")),
        name + " has a malformed named placeholder");
      entries.push([key, value.value]);
    } else entries.push([key, readFrozenTree(value, name)]);
  }
  return Object.fromEntries(entries);
}

test("canonical pt-BR catalog is an unambiguous frozen tree of semantic keys", () => {
  const ast = parse(source, options);
  const call = ast.body.find(node => node.type === "ExpressionStatement")?.expression;
  assert.equal(call?.type, "CallExpression");
  const factory = call.arguments.at(-1);
  assert.equal(factory?.type, "FunctionExpression");
  const returns = factory.body.body.filter(node => node.type === "ReturnStatement");
  assert.equal(returns.length, 1, "catalog factory has one authority");
  const authored = readFrozenTree(returns[0].argument);
  assert.equal(authored.schema, "M2DUIStringCatalog/1");
  assert.equal(authored.locale, "pt-BR");
  const runtime = require("../../app/core/ui-copy.js");
  assert.deepEqual(runtime, authored, "runtime export exactly reflects the authored literal");
  const visit = value => {
    assert(Object.isFrozen(value), "all catalog object branches must be immutable");
    for (const child of Object.values(value)) if (typeof child === "object") visit(child);
  };
  visit(runtime);
});

test("catalog validator rejects ambiguous keys, blank copy and invalid placeholders", () => {
  const check = input => readFrozenTree(parse(input, options).body[0].expression);
  assert.throws(() => check('Object.freeze({name:"A",name:"B"})'), /duplicate key name/);
  assert.throws(() => check('Object.freeze({name:" "})'), /nonblank text/);
  assert.throws(() => check('Object.freeze({name:"Texto {name"})'), /malformed named placeholder/);
  assert.throws(() => check('Object.freeze({["name"]:"A"})'), /explicit static keys/);
  assert.throws(() => check('Object.freeze({nested:{name:"A"}})'), /Object.freeze/);
  assert.deepEqual(check('Object.freeze({name:"Texto {item}"})'), { name: "Texto {item}" });
});

// LOC-007: the catalog's named placeholders must match the actual values
// supplied by its current parameterized consumers. These are bounded,
// source-derived signatures, not a claim of exhaustive dynamic-key analysis.
function* nodes(value) {
  if (!value || typeof value !== "object") return;
  if (typeof value.type === "string") yield value;
  for (const child of Object.values(value)) {
    if (Array.isArray(child)) {
      for (const item of child) yield* nodes(item);
    } else if (child && typeof child === "object") yield* nodes(child);
  }
}
function memberPath(node) {
  if (node?.type === "Identifier") return node.name;
  if (node?.type === "MemberExpression" && !node.computed &&
      node.property.type === "Identifier") {
    const base = memberPath(node.object);
    return base ? base + "." + node.property.name : null;
  }
  return null;
}
const placeholderNames = text => [...text.matchAll(/\{([A-Za-z][A-Za-z0-9]*)\}/g)].map(match => match[1]).sort();
function objectKeys(node) {
  assert.equal(node?.type, "ObjectExpression", "parameter values must have a statically auditable object");
  return node.properties.map(property => {
    assert(property.type === "Property" && !property.computed && property.kind === "init",
      "parameter values must have explicit keys");
    return property.key.type === "Identifier" ? property.key.name : property.key.value;
  }).sort();
}
function collectTemplates(value, prefix = "", output = new Map()) {
  for (const [key, child] of Object.entries(value)) {
    const name = prefix ? prefix + "." + key : key;
    if (typeof child === "string") {
      const params = placeholderNames(child);
      if (params.length) output.set(name, { text: child, params });
    } else collectTemplates(child, name, output);
  }
  return output;
}
function replaceParameters(pattern) {
  if (typeof pattern?.value === "string") {
    const match = /^\{([A-Za-z][A-Za-z0-9]*)\}$/.exec(pattern.value);
    assert(match, "expected a literal named placeholder");
    return [match[1]];
  }
  const regex = pattern?.regex;
  const match = regex && /^\\\{\(([A-Za-z][A-Za-z0-9]*(?:\|[A-Za-z][A-Za-z0-9]*)*)\)\\\}$/.exec(regex.pattern);
  assert(match && regex.flags.includes("g"), "expected a global, explicit set of named placeholders");
  return match[1].split("|").sort();
}
function assertSignature(template, supplied, key) {
  assert.deepEqual([...supplied].sort(), template.params, key + " consumer parameters must exactly match catalog placeholders");
}
function readSource(path) {
  const code = readFileSync(new URL("../../" + path, import.meta.url), "utf8");
  return [...nodes(parse(code, { ecmaVersion: "latest", sourceType: "module" }))];
}
function isReplace(node) {
  return node?.type === "CallExpression" && node.callee.type === "MemberExpression" &&
    !node.callee.computed && node.callee.property.name === "replace";
}

test("every current parameterized catalog leaf matches actual consumer argument names", () => {
  const catalog = require("../../app/core/ui-copy.js");
  const templates = collectTemplates(catalog);
  const coverage = new Map();
  const report = (key, supplied, file, fallback) => {
    if (!key) return;
    const template = templates.get(key);
    // Static labels have no interpolation contract in this test.
    if (!template && supplied.length === 0) return;
    assert(template, file + " interpolates an unknown/non-parameterized key " + key);
    assertSignature(template, supplied, key);
    if (fallback !== undefined) assertSignature(template, placeholderNames(fallback), key + " fallback");
    if (!coverage.has(key)) coverage.set(key, []);
    coverage.get(key).push(file);
  };
  const files = [
    { path: "app/admin/admin.js", format: "formatAdminCopy" },
    { path: "app/viewer/viewer.js", lookup: { viewerText: "viewer.", viewerViewCopy: "viewer.views.", viewerSceneCopy: "viewer.scene." } },
    { path: "app/viewer/technical-views.js", lookup: { copy: "viewer.technical." } },
    { path: "app/core/technical-drawings.js", lookup: { copy: "technicalDrawings." }, format: "format" },
    { path: "app/core/ui-theme.js", format: "format" }
  ];
  for (const file of files) {
    const ast = readSource(file.path);
    const declarations = ast.filter(node => node.type === "VariableDeclarator" && node.id.type === "Identifier");
    const aliases = new Map();
    for (const declaration of declarations) {
      const name = memberPath(declaration.init);
      if (name?.startsWith("uiCopy.admin.")) aliases.set(declaration.id.name, name.slice("uiCopy.".length));
      const init = declaration.init;
      if (init?.type === "CallExpression" && init.callee.name === "getCopy" &&
          typeof init.arguments[0]?.value === "string") {
        aliases.set(declaration.id.name, init.arguments[0].value);
      }
    }
    // Bind lookup prefixes to the actual resolver rather than trusting the
    // consumer name alone (functions or arrow-valued declarations).
    for (const [name, prefix] of Object.entries(file.lookup || {})) {
      const definition = ast.find(node =>
        (node.type === "FunctionDeclaration" && node.id?.name === name) ||
        (node.type === "VariableDeclarator" && node.id?.name === name));
      assert(definition, file.path + " missing resolver " + name);
      const lookups = [...nodes(definition)].filter(node => node.type === "CallExpression" &&
        memberPath(node.callee)?.endsWith(".getCopy"));
      assert.equal(lookups.length, 1, file.path + " resolver " + name);
      const arg = lookups[0].arguments[0];
      assert(arg.type === "BinaryExpression" && arg.operator === "+" &&
        arg.left.value === prefix && arg.right.name === "key", file.path + " resolver prefix " + name);
    }
    function resolve(node) {
      const name = memberPath(node);
      if (name) {
        const [first, ...rest] = name.split(".");
        const base = aliases.get(first);
        return base ? { key: [base, ...rest].join(".") } : null;
      }
      if (node?.type === "CallExpression" && file.lookup?.[node.callee.name] &&
          typeof node.arguments[0]?.value === "string") {
        return { key: file.lookup[node.callee.name] + node.arguments[0].value,
          fallback: node.arguments[1]?.value };
      }
      return null;
    }
    const calls = ast.filter(node => node.type === "CallExpression");
    const innerReplacements = new Set(calls.filter(isReplace).map(node => node.callee.object).filter(isReplace));
    for (const call of calls) {
      if (file.format && call.callee.name === file.format) {
        const consumer = resolve(call.arguments[0]);
        if (!consumer) continue;
        let values = call.arguments[1];
        if (values?.type === "Identifier") {
          const matches = declarations.filter(declaration => declaration.id.name === values.name);
          assert.equal(matches.length, 1, file.path + " ambiguous parameter object " + values.name);
          values = matches[0].init;
        }
        report(consumer.key, objectKeys(values), file.path, consumer.fallback);
      } else if (isReplace(call) && !innerReplacements.has(call)) {
        const chain = [];
        let current = call;
        while (isReplace(current)) {
          chain.push(current.arguments[0]);
          current = current.callee.object;
        }
        const consumer = resolve(current);
        if (consumer) report(consumer.key, chain.flatMap(replaceParameters), file.path, consumer.fallback);
      }
    }
  }
  assert.deepEqual([...coverage.keys()].sort(), [...templates.keys()].sort(),
    "all parameterized catalog leaves must have a verified consumer signature; add a bounded resolver only when genuinely needed");
  console.log("M2D_UI_COPY_PARAMETER_CONTRACT " + JSON.stringify({
    keys: coverage.size, consumerUses: [...coverage.values()].reduce((sum, uses) => sum + uses.length, 0),
    sources: [...new Set([...coverage.values()].flat())].sort()
  }));
});

test("parameter signature checks reject missing, extra and duplicate arguments", () => {
  const template = { params: ["current", "next"] };
  assert.throws(() => assertSignature(template, ["current"], "theme"), /exactly match/);
  assert.throws(() => assertSignature(template, ["current", "next", "other"], "theme"), /exactly match/);
  assert.throws(() => assertSignature(template, ["current", "current"], "theme"), /exactly match/);
  assert.doesNotThrow(() => assertSignature(template, ["next", "current"], "theme"));
  assert.deepEqual(replaceParameters(parse('/\\{(next|current)\\}/g', options).body[0].expression), ["current", "next"]);
});
