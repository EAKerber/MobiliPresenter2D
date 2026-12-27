import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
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
    { path: "app/access/manage.js", lookup: { accessCopy: "accessManagement." } },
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
  // The shared scene formatter owns the hotspot parameters and fallback.
  const sceneSource = readSource("app/core/scene-component.js");
  const sceneFormatter = sceneSource.find(node => node.type === "FunctionDeclaration" && node.id?.name === "formatHotspotLabel");
  assert(sceneFormatter, "scene hotspot formatter exists");
  const sceneNodes = [...nodes(sceneFormatter)];
  const sceneTemplate = sceneNodes.find(node => node.type === "VariableDeclarator" && node.id?.name === "template");
  assert(sceneNodes.some(node => memberPath(node) === "global.CASA_UI_COPY.scenePresentation.hotspotLabel"), "scene uses the catalog");
  const sceneReplace = sceneNodes.find(isReplace);
  assert(sceneReplace && memberPath(sceneReplace.callee.object) === "template", "scene formatter substitutes its template");
  const sceneKeys = replaceParameters(sceneReplace.arguments[0]);
  report("scenePresentation.hotspotLabel", sceneKeys, "app/core/scene-component.js", sceneTemplate.init.right.value);
  assert(sceneSource.some(node => node.type === "CallExpression" && node.callee.name === "formatHotspotLabel"), "scene consumes its formatter");
  // The finish formatter has a bounded catalog scope and validates its lookup separately.
  const finishCalls = readSource("app/app.js").filter(node =>
    node.type === "CallExpression" && node.callee.name === "finishCopy");
  for (const call of finishCalls) {
    const [key, fallback, values] = call.arguments;
    assert.equal(typeof key.value, "string", "finish copy key must be static");
    report("configurator.finishSwatches." + key.value, values ? objectKeys(values) : [],
      "app/app.js", fallback.value);
  }
  // Module detail templates use explicit lookups, including conditional labels.
  const detailSource = readSource("app/app.js");
  const detailFormatter = detailSource.find(node => node.type === "FunctionDeclaration" && node.id?.name === "formatDetailCopy");
  assert(detailFormatter && [...nodes(detailFormatter)].some(isReplace), "module detail formatter substitutes values");
  function detailLookups(node) {
    if (node?.type === "ConditionalExpression") return [...detailLookups(node.consequent), ...detailLookups(node.alternate)];
    if (node?.type === "CallExpression" && node.callee.name === "uiCopy" &&
        (node.arguments[0]?.value?.startsWith("configurator.summary.") || node.arguments[0]?.value?.startsWith("configurator.moduleDetail.") || node.arguments[0]?.value?.startsWith("configurator.moduleViews.") || node.arguments[0]?.value?.startsWith("configurator.controls.") || node.arguments[0]?.value?.startsWith("configurator.feedback.") || node.arguments[0]?.value?.startsWith("configurator.navigation."))) return [node];
    return [];
  }
  for (const call of detailSource.filter(node => node.type === "CallExpression" && node.callee.name === "formatDetailCopy")) {
    const lookups = detailLookups(call.arguments[0]);
    // Local variables in module navigation are checked below from their declarations.
    if (!lookups.length && call.arguments[0]?.type === "Identifier") {
      const declaration = detailSource.find(node => node.type === "VariableDeclarator" && node.id.name === call.arguments[0].name && detailLookups(node.init).length);
      if (declaration) lookups.push(...detailLookups(declaration.init));
    }
    assert(lookups.length, "module detail formatter must use bounded catalog lookups");
    const keys = objectKeys(call.arguments[1]);
    for (const lookup of lookups) report(lookup.arguments[0].value, keys, "app/app.js", lookup.arguments[1]?.value);
  }

  const landing = readSource("app/landing/landing.js");
  const pagination = landing.find(node => isReplace(node) &&
    memberPath(node.callee.object) === "window.CASA_UI_COPY.publicPages.home.paginationGroup");
  assert(pagination, "home pagination uses the canonical template");
  report("publicPages.home.paginationGroup", replaceParameters(pagination.arguments[0]), "app/landing/landing.js");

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


// Verify statically named lookups and catalog references in authored app sources.
// Dynamic keys and generated bundles remain outside this bounded check.
function catalogReference(node, aliases) {
  const path = memberPath(node);
  if (!path) return null;
  const parts = path.split(".");
  if (["window", "win", "global"].includes(parts[0]) && parts[1] === "CASA_UI_COPY")
    return parts.slice(2).join(".");
  if (parts[0] === "CASA_UI_COPY") return parts.slice(1).join(".");
  if (!aliases.has(parts[0])) return null;
  return [aliases.get(parts[0]), ...parts.slice(1)].filter(Boolean).join(".");
}
function catalogValue(catalog, key, context, leaf, allowStringMethod = false) {
  let value = catalog;
  for (const part of key.split(".").filter(Boolean)) {
    if (allowStringMethod && typeof value === "string" && typeof String.prototype[part] === "function")
      return undefined;
    assert(value && typeof value === "object" && Object.hasOwn(value, part),
      context + ": missing catalog key " + key);
    value = value[part];
  }
  if (leaf) assert(typeof value === "string" && value.trim(), context + ": expected text at " + key);
  return value;
}
function lookupHelpers(ast) {
  const helpers = new Map();
  for (const node of ast) {
    let name, fn;
    if (node.type === "FunctionDeclaration") { name = node.id?.name; fn = node; }
    if (node.type === "VariableDeclarator" &&
        ["ArrowFunctionExpression", "FunctionExpression"].includes(node.init?.type)) {
      name = node.id.name; fn = node.init;
    }
    if (!name || fn?.params?.[0]?.type !== "Identifier") continue;
    const parameter = fn.params[0].name;
    for (const call of nodes(fn)) {
      if (call.type !== "CallExpression" ||
          !(call.callee.name === "getCopy" || call.callee.property?.name === "getCopy")) continue;
      const arg = call.arguments[0];
      let prefix = null;
      if (arg?.type === "Identifier" && arg.name === parameter) prefix = "";
      if (arg?.type === "BinaryExpression" && arg.operator === "+" &&
          typeof arg.left.value === "string" && arg.right.name === parameter) prefix = arg.left.value;
      if (prefix === null) continue;
      if (!helpers.has(name)) helpers.set(name, new Set());
      helpers.get(name).add(prefix);
    }
  }
  return helpers;
}

// Expand only finite, source-declared choices. Runtime expressions stay unverified.
function finiteCopyKeys(node, arrays) {
  if (typeof node?.value === "string") return [node.value];
  if (node?.type === "ConditionalExpression") {
    const left = finiteCopyKeys(node.consequent, arrays), right = finiteCopyKeys(node.alternate, arrays);
    return left && right ? [...left, ...right] : null;
  }
  if (node?.type !== "TemplateLiteral") return null;
  let keys = [node.quasis[0].value.cooked];
  for (let index = 0; index < node.expressions.length; index++) {
    const part = node.expressions[index];
    if (part.type !== "MemberExpression" || !part.computed || part.object.type !== "Identifier") return null;
    const choices = arrays.get(part.object.name);
    if (!choices) return null;
    keys = keys.flatMap(key => choices.map(choice => key + choice + node.quasis[index + 1].value.cooked));
  }
  return keys;
}
function literalKeyArrays(ast) {
  const arrays = new Map();
  const declarations = ast.filter(node => node.type === "VariableDeclarator" && node.id.type === "Identifier");
  for (const node of declarations) {
    if (node.init?.type !== "ArrayExpression" || !node.init.elements.every(item => typeof item?.value === "string")) continue;
    if (declarations.filter(other => other.id.name === node.id.name).length !== 1) continue;
    const mutated = ast.some(other =>
      (other.type === "AssignmentExpression" && (other.left.name === node.id.name || other.left.object?.name === node.id.name)) ||
      (other.type === "CallExpression" && other.callee.type === "MemberExpression" &&
        other.callee.object.name === node.id.name &&
        ["push", "pop", "shift", "unshift", "splice", "sort", "reverse", "fill", "copyWithin"].includes(other.callee.property.name)));
    if (!mutated) arrays.set(node.id.name, node.init.elements.map(item => item.value));
  }
  return arrays;
}

// Reviewed dynamic lookup sites are resolver boundaries, static DOM bindings, or finite choices.
// The adjacent contracts verify their named callers, DOM attributes, stage kinds and menu states.
const reviewedDynamicCopySites = [
  "app/access/access.js|window.CASA_UI_THEME?.getCopy(path, fallback)",
  "app/access/manage.js|window.CASA_UI_THEME?.getCopy(\"accessManagement.\" + key, fallback)",
  "app/access/static-copy.js|theme.getCopy(element.dataset.accessCopy, element.textContent)",
  "app/app.js|theme.getCopy(path, fallback)",
  "app/app.js|uiCopy(\"configurator.finishSwatches.\" + key, fallback)",
  "app/app.js|uiCopy(`configurator.stageNavigation.compactLabels.${stageKind(stage)}`, stage.label)",
  "app/config/static-copy.js|theme.getCopy(element.dataset.configCopy, element.textContent)",
  "app/config/static-copy.js|theme.getCopy(element.dataset[key], element.getAttribute(attribute))",
  "app/core/private-navigation.js|window.CASA_UI_THEME.getCopy(key, fallback)",
  "app/core/private-navigation.js|window.CASA_UI_THEME.getCopy(\"navigation.menu.\" + copyKey, fallback)",
  "app/core/technical-drawings.js|global.CASA_UI_THEME.getCopy(\"technicalDrawings.\" + key, fallback)",
  "app/landing/header-menu.js|window.CASA_UI_THEME.getCopy(\"navigation.menu.\" + copyKey, fallback)",
  "app/viewer/scene-adapters.js|theme.getCopy(\"viewer.scene.\" + key, fallback)",
  "app/viewer/technical-views.js|theme.getCopy(\"viewer.technical.\" + key, fallback)",
  "app/viewer/viewer.js|theme.getCopy(\"viewer.state.\" + key, fallback)",
  "app/viewer/viewer.js|theme.getCopy(\"viewer.\" + key, fallback)",
  "app/viewer/viewer.js|theme.getCopy(\"viewer.views.\" + key, fallback)",
  "app/viewer/viewer.js|theme.getCopy(\"viewer.scene.\" + key, fallback)"
];

test("named UI copy lookups and direct catalog references resolve in authored consumers", () => {
  const catalog = require("../../app/core/ui-copy.js");
  const files = execFileSync("git", ["ls-files", "--", "app/**/*.js", "app/*.js"], { encoding: "utf8" })
    .trim().split(/\r?\n/).filter(path => path && !path.endsWith(".bundle.js"));
  let lookups = 0, references = 0, dynamic = 0;
  const namedPaths = new Set(), referencePaths = new Set(), dynamicSites = new Set();
  for (const path of files) {
    const source = readFileSync(new URL("../../" + path, import.meta.url), "utf8");
    const ast = [...nodes(parse(source, { ecmaVersion: "latest", sourceType: "module", locations: true }))];
    const aliases = new Map();
    const reassigned = new Set(ast.filter(node => node.type === "AssignmentExpression" && node.left.type === "Identifier")
      .map(node => node.left.name));
    for (const node of ast) {
      if (node.type !== "VariableDeclarator" || node.id.type !== "Identifier" || reassigned.has(node.id.name)) continue;
      const key = catalogReference(node.init, aliases);
      if (key === null) continue;
      catalogValue(catalog, key, path + ":" + node.loc.start.line, false);
      aliases.set(node.id.name, key);
    }
    const helpers = lookupHelpers(ast);
    const arrays = literalKeyArrays(ast);
    for (const node of ast) {
      const location = path + ":" + node.loc.start.line;
      if (node.type === "MemberExpression") {
        const key = catalogReference(node, aliases);
        if (key) {
          catalogValue(catalog, key, location, false, true);
          referencePaths.add(path + "|" + key);
          references++;
        }
      }
      if (node.type !== "CallExpression") continue;
      const direct = node.callee.name === "getCopy" || node.callee.property?.name === "getCopy";
      const prefixes = helpers.get(node.callee.name);
      if (!direct && prefixes?.size !== 1) continue;
      const choices = finiteCopyKeys(node.arguments[0], arrays);
      if (!choices) {
        dynamic++;
        dynamicSites.add(path + "|" + source.slice(node.start, node.end).replace(/\s+/g, " "));
        continue;
      }
      for (const choice of choices) {
        const key = (direct ? "" : [...prefixes][0]) + choice;
        const value = catalogValue(catalog, key, location, true);
        const fallback = node.arguments[1]?.value;
        if (typeof fallback === "string") assertSignature({ params: placeholderNames(value) }, placeholderNames(fallback), location + " " + key);
        namedPaths.add(path + "|" + key);
        lookups++;
      }
    }
  }
  for (const key of ["app/core/ui-theme.js|theme.mode.light", "app/viewer/viewer.js|viewer.overview.basePrice",
    "app/core/private-navigation.js|navigation.logout", "app/app.js|configurator.miniScene.status.size.large",
    "app/app.js|configurator.miniScene.pin.release"]) assert(namedPaths.has(key), "missing named consumer " + key);
  for (const key of ["app/landing/landing.js|video.presentationTitle",
    "app/admin/admin.js|admin.loadState.revisionPending"]) assert(referencePaths.has(key), "missing direct consumer " + key);
  assert.deepEqual([...dynamicSites].sort(), [...reviewedDynamicCopySites].sort(),
    "Every dynamic lookup needs a reviewed resolver or finite consumer contract");
  console.log("M2D_UI_COPY_NAMED_CONSUMERS " + JSON.stringify({ files: files.length, lookups, references, dynamic }));
});

test("named copy validation rejects missing, unsafe and non-text keys", () => {
  const catalog = { navigation: { label: "Menu" } };
  assert.equal(catalogValue(catalog, "navigation.label", "fixture", true), "Menu");
  assert.throws(() => catalogValue(catalog, "navigation.missing", "fixture", true), /missing catalog key/);
  assert.throws(() => catalogValue(catalog, "navigation.constructor", "fixture", true), /missing catalog key/);
  assert.throws(() => catalogValue(catalog, "navigation", "fixture", true), /expected text/);
  assert.equal(catalogValue(catalog, "navigation.label.replace", "fixture", false, true), undefined);
});

test("finite copy choices stay bounded to declared immutable values", () => {
  const ast = source => [...nodes(parse(source, options))];
  const expression = source => parse(source, options).body[0].expression;
  const template = value => "`size.${" + value + "}`";
  const arrays = literalKeyArrays(ast('const sizes = ["small", "large"];'));
  assert.deepEqual(finiteCopyKeys(expression('key ? "on" : "off"'), arrays), ["on", "off"]);
  assert.deepEqual(finiteCopyKeys(expression(template("sizes[index]")), arrays), ["size.small", "size.large"]);
  assert.equal(finiteCopyKeys(expression(template("dynamic()")), arrays), null);
  assert.equal(literalKeyArrays(ast('const sizes = ["small"]; sizes.push("large");')).has("sizes"), false);
});

test("configurator compact stage keys match the normalized stage-kind contract", () => {
  const catalog = require("../../app/core/ui-copy.js");
  const { STAGE_KINDS } = require("../../app/core/item-capabilities.js");
  const matches = readSource("app/app.js").filter(node => {
    const condition = node.test, call = node.alternate;
    return node.type === "ConditionalExpression" && condition?.type === "BinaryExpression" &&
      condition.operator === "===" && condition.left.type === "CallExpression" &&
      condition.left.callee.name === "stageKind" && condition.right.value === "custom" &&
      call?.type === "CallExpression" && call.callee.name === "uiCopy" &&
      call.arguments[0]?.type === "TemplateLiteral";
  });
  assert.equal(matches.length, 1, "custom stages keep their authored label");
  const { test: condition, alternate: call } = matches[0], key = call.arguments[0];
  assert.equal(key.quasis[0].value.cooked, "configurator.stageNavigation.compactLabels.");
  assert.equal(key.expressions.length, 1);
  assert.equal(key.expressions[0].type, "CallExpression");
  assert.equal(key.expressions[0].callee.name, "stageKind");
  assert.equal(key.expressions[0].arguments[0].name, condition.left.arguments[0].name);
  assert.equal(key.quasis[1].value.cooked, "");
  const localizedKinds = STAGE_KINDS.filter(kind => kind !== "custom");
  assert.deepEqual(Object.keys(catalog.configurator.stageNavigation.compactLabels).sort(), [...localizedKinds].sort());
  for (const kind of localizedKinds) catalogValue(catalog, "configurator.stageNavigation.compactLabels." + kind, "stage", true);
});

test("configurator finish copy matches its catalog, fallbacks and parameter names", () => {
  const catalog = require("../../app/core/ui-copy.js").configurator.finishSwatches;
  const ast = readSource("app/app.js");
  const helper = ast.find(node => node.type === "FunctionDeclaration" && node.id?.name === "finishCopy");
  assert(helper, "finish copy formatter exists");
  const lookup = [...nodes(helper)].find(node => node.type === "CallExpression" && node.callee.name === "uiCopy");
  assert(lookup && lookup.arguments[0].type === "BinaryExpression" &&
    lookup.arguments[0].left.value === "configurator.finishSwatches." &&
    lookup.arguments[0].right.name === "key" && lookup.arguments[1].name === "fallback",
    "finish formatter reads the declared catalog scope");
  const replacement = [...nodes(helper)].find(isReplace);
  assert(replacement, "finish formatter substitutes named values");
  const supported = replaceParameters(replacement.arguments[0]);
  const calls = ast.filter(node => node.type === "CallExpression" && node.callee.name === "finishCopy");
  const keys = calls.map(call => call.arguments[0].value);
  assert.deepEqual([...new Set(keys)].sort(), Object.keys(catalog).sort(), "all finish copy keys have consumers");
  for (const call of calls) {
    const [key, fallback, values] = call.arguments;
    assert.equal(fallback.value, catalog[key.value], key.value + " preserves the pt-BR fallback");
    const params = values ? objectKeys(values) : [];
    assert.deepEqual(params, placeholderNames(catalog[key.value]), key.value + " parameters");
    assert(params.every(name => supported.includes(name)), key.value + " formatter supports its parameters");
  }
});

test("configurator module detail copy preserves every catalog fallback", () => {
  const catalog = require("../../app/core/ui-copy.js").configurator.moduleDetail;
  const lookups = readSource("app/app.js").filter(node =>
    node.type === "CallExpression" && node.callee.name === "uiCopy" &&
    node.arguments[0]?.value?.startsWith("configurator.moduleDetail."));
  const keys = lookups.map(call => call.arguments[0].value.slice("configurator.moduleDetail.".length));
  assert.deepEqual([...new Set(keys)].sort(), Object.keys(catalog).sort());
  for (const call of lookups) {
    const key = call.arguments[0].value.split(".").at(-1);
    assert.equal(call.arguments[1]?.value, catalog[key], key + " preserves its pt-BR fallback");
  }
});

test("summary sentence and addition sources link to the rendered consumer", () => {
  const inventory = JSON.parse(readFileSync(new URL("../../architecture/arc13/ui-text-candidates.json", import.meta.url), "utf8"));
  for (const key of ["moduleRow", "moduleRowWithAdditions", "finishAddition", "handleAddition", "stoneAddition"]) {
    const matches = inventory.sourceEntries.filter(entry => entry.valuePath === "configurator.summary." + key);
    assert.equal(matches.length, 1, key + " has one catalog source");
    assert.equal(matches[0].consumerLinkStatus, "bounded-catalog-copy-to-config-selection-summary", key + " reaches the summary");
  }
});

test("configurator selection, controls and feedback preserve catalog fallbacks", () => {
  const catalog = require("../../app/core/ui-copy.js").configurator;
  const scopes = ["selectionState", "summary", "customStage", "controls", "feedback", "navigation", "valueState"];
  const lookups = readSource("app/app.js").filter(node => node.type === "CallExpression" && node.callee.name === "uiCopy");
  for (const scope of scopes) {
    const prefix = "configurator." + scope + ".";
    const calls = lookups.filter(call => call.arguments[0]?.value?.startsWith(prefix));
    assert.deepEqual([...new Set(calls.map(call => call.arguments[0].value.slice(prefix.length)))].sort(), Object.keys(catalog[scope]).sort());
    for (const call of calls) assert.equal(call.arguments[1]?.value, catalog[scope][call.arguments[0].value.slice(prefix.length)]);
  }
});

test("configurator module views preserve catalog copy and template parameters", () => {
  const catalog = require("../../app/core/ui-copy.js").configurator.moduleViews;
  const calls = readSource("app/app.js").filter(node => node.type === "CallExpression" &&
    node.callee.name === "uiCopy" && node.arguments[0]?.value?.startsWith("configurator.moduleViews."));
  const keyOf = call => call.arguments[0].value.split(".").at(-1);
  assert.deepEqual([...new Set(calls.map(keyOf))].sort(), Object.keys(catalog).sort());
  for (const call of calls) assert.equal(call.arguments[1]?.value, catalog[keyOf(call)], keyOf(call));
  const formatted = readSource("app/app.js").filter(node => node.type === "CallExpression" &&
    node.callee.name === "formatDetailCopy" && node.arguments[0]?.arguments?.[0]?.value?.startsWith("configurator.moduleViews."));
  for (const call of formatted) {
    const lookup = call.arguments[0], key = keyOf(lookup);
    assert.deepEqual(objectKeys(call.arguments[1]), placeholderNames(catalog[key]), key + " parameters");
  }
});

test("public economy panels resolve the published headings and catalog descriptions", () => {
  const { runInNewContext } = require("node:vm");
  const catalog = require("../../app/core/ui-copy.js");
  const copy = catalog.publicPages.howItWorks;
  const keys = ["escala", "coletivas", "producao", "chapas", "engenharia", "retrabalho"];
  const headings = ["h3CompraEmEscala", "h3ComprasColetivas", "h3ProducaoPlanejada",
    "h3AproveitamentoDeMaterial", "h3EngenhariaJaEstudada", "h3MenosRetrabalho"];
  const cards = keys.map(key => ({
    dataset: { economy: key }, attributes: {},
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, callback) { this[name] = () => callback({ currentTarget: this }); },
    after() {}
  }));
  const panel = { hidden: true, children: [], replaceChildren() { this.children = []; },
    append(...children) { this.children.push(...children); } };
  const document = {
    getElementById(id) { return id === "economyDetail" ? panel : null; },
    querySelector() { return { querySelectorAll: () => cards }; },
    createElement(tag) { return { tag, textContent: "" }; }
  };
  const window = { CASA_UI_COPY: catalog, addEventListener() {} };
  runInNewContext(readFileSync(new URL("../../app/how-it-works/how-it-works.js", import.meta.url), "utf8"),
    { document, window, getComputedStyle: () => ({ gridTemplateColumns: "1fr 1fr" }) });
  cards.forEach((card, index) => {
    card.click();
    assert.equal(panel.hidden, false);
    assert.equal(panel.children[0].textContent, copy.editorial[headings[index]]);
    assert.equal(panel.children[1].textContent, copy.economyDetails[keys[index]]);
    assert.equal(card.attributes["aria-expanded"], "true");
    card.click();
    assert.equal(panel.hidden, true);
  });
});

test("home mini benefits reference the published catalog", () => {
  const mini = require("../../app/core/ui-copy.js").home.benefits.mini;
  assert.deepEqual(Object.values(mini), ["Modular", "Inteligente", "Para a sua vida"]);
  const controller = readFileSync(new URL("../../app/landing/landing.js", import.meta.url), "utf8");
  assert.match(controller, /window\.CASA_UI_COPY\.home\.benefits\.mini/);
  for (const key of Object.keys(mini)) assert.ok(controller.includes("benefitCopy." + key));
});
test("home pagination names use the canonical numbered copy", () => {
  const copy = require("../../app/core/ui-copy.js").publicPages.home.paginationGroup;
  assert.equal(copy.replace("{number}", "1"), "Mostrar grupo 1");
  assert.equal(copy.replace("{number}", "2"), "Mostrar grupo 2");
  const controller = readFileSync(new URL("../../app/landing/landing.js", import.meta.url), "utf8");
  assert.ok(controller.includes('publicPages.home.paginationGroup.replace("{number}", String(index + 1))'));
});

// The home carousel consumes fixed editorial copy, while routes and artwork
// remain in its local data. The digest pins the complete pre-extraction model.
test("home carousel preserves its published copy, destinations and artwork", () => {
  const vm = require("node:vm");
  const { createHash } = require("node:crypto");
  const { existsSync } = require("node:fs");
  const context = vm.createContext({ window: {} });
  for (const file of ["app/core/ui-copy.js", "app/landing/data.js"]) {
    vm.runInContext(readFileSync(new URL("../../" + file, import.meta.url), "utf8"), context);
  }
  const model = JSON.parse(JSON.stringify(context.window.CASA_PUBLIC_LANDING));
  const canonical = value => Array.isArray(value) ? value.map(canonical)
    : value && typeof value === "object"
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]))
      : value;
  assert.equal(createHash("sha256").update(JSON.stringify(canonical(model))).digest("hex"),
    "403ef29eaad18db439d5f64e1b97732b9d205eaabc2740c5d8543a2e7e879dc3", "matches the pre-extraction home model");
  for (const asset of [...model.environments.flatMap(item => [item.image, item.featureImage]),
    ...model.benefits.map(item => item.icon)]) {
    assert(existsSync(new URL("../../app" + asset, import.meta.url)), asset);
  }
  assert.equal(model.environments.filter(item => item.destination).length, 1);
  assert.equal(model.environments[0].destination, "/viewer/");
});

test("both public and private menu copy choices resolve to the same catalog keys", () => {
  const catalog = require("../../app/core/ui-copy.js");
  for (const path of ["app/core/private-navigation.js", "app/landing/header-menu.js"]) {
    const ast = readSource(path);
    const declarations = ast.filter(node => node.type === "VariableDeclarator" && node.id.name === "copyKey");
    assert.equal(declarations.length, 1, path + " has one menu copy selector");
    const choice = declarations[0].init;
    assert.equal(choice.type, "ConditionalExpression");
    assert.deepEqual([choice.consequent.value, choice.alternate.value].sort(), ["close", "open"]);
    for (const key of [choice.consequent.value, choice.alternate.value])
      catalogValue(catalog, "navigation.menu." + key, path, true);
  }
});
