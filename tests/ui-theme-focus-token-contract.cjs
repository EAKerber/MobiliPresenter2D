"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(path.resolve(__dirname, "../app/ui-theme.css"), "utf8");
const expected = { light: "#684d1e", dark: "#e0c478" };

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


// The requested dark gold moves toward yellow while preserving contrast.
function hue(hex) {
  const [r, g, b] = hex.match(/[0-9a-f]{2}/gi).map(value => parseInt(value, 16));
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  assert.equal(max, r);
  return 60 * (g - b) / delta;
}
const darkRule = [...css.matchAll(/html\[data-theme="dark"\]\s*\{([^}]*)\}/g)].map(rule => rule[1]).join("\n");
for (const [token, previous] of [["--public-accent", "#d8bc7c"], ["--public-accent-dark", "#e2c991"]]) {
  const match = darkRule.match(new RegExp(token + ":\\s*(#[0-9a-f]{6})", "i"));
  assert.ok(match, token + " is defined in dark theme");
  assert.ok(hue(match[1]) > hue(previous), token + " moves toward yellow");
  for (const surface of ["#111210", "#1b1c1a", "#20211f", "#292a27"])
    assert.ok(contrast(match[1], surface) >= contrast(previous, surface), token + " contrast on " + surface);
}

// Configurator and Admin dark surfaces use warmer gold while preserving contrast.
const configCss = fs.readFileSync(path.resolve(__dirname, "../app/styles.css"), "utf8");
const adminCss = fs.readFileSync(path.resolve(__dirname, "../app/admin/admin.css"), "utf8");
for (const [sheet, token, previous] of [
  [configCss, "--accent", "#cbbcaa"], [configCss, "--accent-strong", "#d8cbbb"],
  [adminCss, "--accent", "#cbbcaa"], [adminCss, "--primary-bg", "#d6c9b9"]
]) {
  const root = sheet.match(/:root\s*\{([^}]*)\}/)[1];
  const match = root.match(new RegExp("(?:^|;)\\s*" + token + ":\\s*(#[0-9a-f]{6})", "i"));
  assert.ok(match, token + " dark default exists");
  assert.ok(hue(match[1]) > hue(previous), token + " moves toward yellow");
  for (const surface of ["#111210", "#1b1c1a", "#20211f", "#28241f"])
    assert.ok(contrast(match[1], surface) >= contrast(previous, surface), token + " preserves contrast on " + surface);
}




// Keep this existing contract reachable when only its own assertions change.
const mobileWorkflow = fs.readFileSync(path.resolve(__dirname, "../.github/workflows/mobile-browser.yml"), "utf8");
const workflowLines = mobileWorkflow.split(String.fromCharCode(10)).map(line => line.replace(/\r$/, ""));
for (const event of ["push", "pull_request"]) {
  const start = workflowLines.indexOf("  " + event + ":");
  assert.ok(start >= 0, event + " exists");
  const section = workflowLines.slice(start + 1);
  const end = section.findIndex(line => /^  [a-z_]+:/.test(line) || /^[^ #]/.test(line));
  assert.ok((end < 0 ? section : section.slice(0, end)).includes("      - 'tests/ui-theme-focus-token-contract.cjs'"),
    event + " watches the focus contract");
}
assert.ok(workflowLines.some(line => line.trim() === "run: node tests/ui-theme-focus-token-contract.cjs"),
  "mobile workflow executes the focus contract");

console.log("P-TOKEN-02A1 focus token contract: PASS");
