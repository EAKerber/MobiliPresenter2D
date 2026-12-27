const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const workflow = readFileSync(join(__dirname, "../../.github/workflows/public-routing-before-clerk.yml"), "utf8");

test("public routing watches its local contract inputs", () => {
  const endpoint = "netlify/functions/public-modules.mjs";
  const {posix} = require("node:path");
  const endpointSource = readFileSync(join(__dirname, "../..", endpoint), "utf8");
  const endpointInputs = Array.from(endpointSource.matchAll(/from\s*["'](\.[^"']+)["']/g),
    match => posix.normalize(posix.join(posix.dirname(endpoint), match[1])));
  const routingInputs = [
    endpoint, ...endpointInputs,
    "app/core/administration-v5.js", "app/core/configuration.js", "app/core/flow-model.js",
    "app/core/hierarchy-administration.js", "app/core/item-capabilities.js", "app/core/layout-profiles.js",
    "app/core/presentation-contract.js", "app/core/pricing-contract.js", "app/core/published-configuration.js",
    "app/core/ui-copy.js", "app/data/configurator-settings.js", "app/data/hierarchy-defaults.js",
    "app/data/mock-price-book.js", "app/data/presentation-policy-defaults.js", "netlify/functions/configuration.mjs",
    "tests/public-cutover-contract.cjs", "tests/public-module-projection.test.cjs",
    "app/tools/test-public-modules-endpoint.js", "app/viewer/scene-adapters.test.mjs",
  ];
  for (const event of ["pull_request", "push"]) {
    const section = workflow.split(`  ${event}:`)[1]?.split(/\n  [a-z_]+:/)[0];
    assert(section, `missing ${event} routing trigger`);
    for (const input of routingInputs) {
      assert(section.includes(`      - '${input}'`), `${event} must watch ${input}`);
    }
  }
  assert(workflow.includes("run: node tests/public-cutover-contract.cjs"), "routing contract must execute");
  
});

test("public routing checks every local input on both PR and main push", () => {
  const paths = section => [...section.matchAll(/^      - '([^']+)'/gm)].map(match => match[1]).sort();
  const pr = workflow.split("  pull_request:")[1].split("  push:")[0];
  const push = workflow.split("  push:")[1].split("permissions:")[0];
  assert.deepEqual(paths(push), paths(pr));
});
