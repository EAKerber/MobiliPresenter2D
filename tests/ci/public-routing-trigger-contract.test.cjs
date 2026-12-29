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
// Follow local static imports from the deployed functions. A change to an
// indirect authorization or persistence dependency must rerun this gate too.
test("public routing watches deployed function dependency closures", () => {
  const { dirname, resolve, relative, extname } = require("node:path");
  const { existsSync } = require("node:fs");
  const root = resolve(__dirname, "../..");
  const sections = [
    workflow.split("  pull_request:")[1].split("  push:")[0],
    workflow.split("  push:")[1].split("permissions:")[0]
  ];
  const patterns = sections.map(section =>
    [...section.matchAll(/^      - '([^']+)'/gm)].map(match => match[1]));
  const covers = (pattern, file) => pattern.endsWith("/**")
    ? file.startsWith(pattern.slice(0, -2)) : file === pattern;
  const pending = ["netlify/functions/public-modules.mjs", "netlify/functions/configuration.mjs"];
  const visited = new Set();
  while (pending.length) {
    const file = pending.pop();
    if (visited.has(file)) continue;
    visited.add(file);
    for (const [index, paths] of patterns.entries()) {
      assert.ok(paths.some(pattern => covers(pattern, file)),
        (index ? "push" : "pull_request") + " must watch dependency " + file);
    }
    const source = readFileSync(resolve(root, file), "utf8");
    const imports = source.matchAll(/(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["'](\.[^"']+)["']/g);
    for (const match of imports) {
      const target = resolve(root, dirname(file), match[1]);
      const candidates = [target, ...[".js", ".mjs", ".cjs"].map(ext => target + ext),
        resolve(target, "index.js")];
      const found = candidates.find(candidate => existsSync(candidate) && extname(candidate));
      assert.ok(found, "Unresolved local dependency " + file + " -> " + match[1]);
      const local = relative(root, found).replaceAll("\\", "/");
      assert.ok(!local.startsWith("../"), "Dependency outside repository: " + local);
      pending.push(local);
    }
  }
});
