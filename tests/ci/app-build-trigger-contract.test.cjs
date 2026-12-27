"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const workflow = readFileSync(join(__dirname, "../../.github/workflows/app-build-purity.yml"), "utf8");

test("primary page authoring and its checks reach the existing build gate", () => {
  const inputs = [
    "app/**", "architecture/pages/**", "architecture/fragments/**",
    "architecture/generated/primary-pages.manifest.json", "scripts/compile-primary-pages.mjs",
    "tests/arc03c-source-authority.test.mjs", "tests/ci/app-build-trigger-contract.test.cjs", "package.json"
  ];
  for (const event of ["push", "pull_request"]) {
    const section = workflow.split(`  ${event}:`)[1]?.split(/\n  [a-z_]+:/)[0];
    assert.ok(section, event);
    for (const input of inputs) assert.ok(section.includes(`      - '${input}'`), `${event}: ${input}`);
  }
  assert.match(workflow, /working-directory: source\s+run: \|\s+node --test tests\/ci\/app-build-trigger-contract\.test\.cjs tests\/arc03c-source-authority\.test\.mjs\s+npm run pages:check/);
});
