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
