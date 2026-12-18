"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(path.resolve(__dirname, "../app/ui-theme.css"), "utf8");
const expected = { light: "#684d1e", dark: "#d8bc7c" };

for (const [theme, color] of Object.entries(expected)) {
  const rootRules = [...css.matchAll(new RegExp(
    `html\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`, "g"
  ))];
  const tokenRules = rootRules.flatMap((rule) =>
    [...rule[1].matchAll(/--ui-theme-focus:\s*(#[0-9a-f]{6})\s*;/gi)]
      .map((token) => ({ rule, token }))
  );
  assert.equal(tokenRules.length, 1, `${theme} focus token is defined exactly once`);
  const { rule: rootRule, token } = tokenRules[0];
  assert.equal(token[1].toLowerCase(), color, `${theme} focus color matches the palette contract`);

  const consumers = [...css.matchAll(new RegExp(
    `html\\[data-theme="${theme}"\\]\\s+:focus-visible\\s*\\{\\s*outline-color:\\s*var\\(--ui-theme-focus\\);\\s*\\}`, "g"
  ))];
  assert.equal(consumers.length, 1, `${theme} global focus rule consumes the token exactly once`);
  const consumer = consumers[0];
  assert(css.indexOf(rootRule[0]) < css.indexOf(consumer[0]),
    `${theme} token is defined before its global consumer`);
}

// Preserve the previous light palette's contrast on its common surfaces.
function luminance(hex) {
  const channels = hex.match(/[0-9a-f]{2}/gi).map(value => parseInt(value, 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
function contrast(a, b) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}
const publicCss = fs.readFileSync(path.resolve(__dirname, "../app/public-theme.css"), "utf8");
const lightRule = [...css.matchAll(/html\[data-theme="light"\]\s*\{([^}]*)\}/g)].map(rule => rule[1]).join("\n");
for (const [sheet, token, previous] of [
  [publicCss, "--public-accent", "#8b6a40"],
  [publicCss, "--public-accent-dark", "#6e512e"],
  [lightRule, "--accent", "#8b6a40"],
  [lightRule, "--accent-strong", "#6e512e"],
  [lightRule, "--ui-theme-focus", "#6e512e"]
]) {
  const match = sheet.split(";").filter(part => part.includes(token + ":"))
    .map(part => part.slice(part.lastIndexOf(token + ":") + token.length + 1).match(/#[0-9a-f]{6}/i)).find(Boolean);
  assert(match, token + " is defined");
  for (const surface of ["#ffffff", "#f7f5f2", "#f0ede8"]) {
    assert(contrast(match[0], surface) >= contrast(previous, surface), token + " contrast on " + surface);
  }
}

console.log("P-TOKEN-02A1 focus token contract: PASS");
