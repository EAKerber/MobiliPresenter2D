"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const workflow = fs.readFileSync(path.join(root, ".github/workflows/nav005-public-header-browser.yml"), "utf8");
const paths = [...workflow.split("    paths:")[1].split("permissions:")[0].matchAll(/^\s*- '([^']+)'/gm)].map(match => match[1]);
const covers = file => paths.some(pattern => pattern.endsWith("/**")
  ? file.startsWith(pattern.slice(0, -2)) : file === pattern);

test("public navigation and Viewer regression sources trigger the browser gate", () => {
  const sources = [
    "app/index.html", "app/about/index.html", "app/about/about.js", "app/about/about.css",
    "app/how-it-works/index.html", "app/how-it-works/how-it-works.js",
    "app/landing/header-menu.js", "app/landing/landing.css", "app/core/ui-copy.js",
    "app/core/ui-theme.js", "app/public-theme.css", "app/ui-theme.css",
    "app/viewer/index.html", "app/viewer/viewer.js", "app/viewer/viewer.css",
    "app/viewer/scene-adapters.js", "app/core/scene-component.js", "app/core/scene-component.css",
    "app/core/scene-geometry.js", "app/core/public-module-projection.js", "app/data/catalog-data.js", "app/data/scene-data.js",
    "tests/ci/public-navigation-semantic-browser.mjs", "tests/viewer-secondary-header-browser-gate.mjs",
    "tests/user-review-accessibility-browser.cjs",
    "app/config/index.html", "app/app.js", "app/styles.css",
    "tests/ci/nav005-trigger-contract.test.cjs"
  ];
  for (const source of sources) assert.ok(covers(source), "Missing browser gate trigger: " + source);
  assert.ok(workflow.includes("node --test tests/ci/nav005-trigger-contract.test.cjs"));
});

const developmentWorkflow = path.join(root, ".github/workflows/development-public-navigation-semantic.yml");
if (fs.existsSync(developmentWorkflow)) {
  test("development navigation also triggers for the shared browser sources", () => {
    const source = fs.readFileSync(developmentWorkflow, "utf8");
    assert.ok(source.includes("group: m2d-development-public-nav-${{ github.ref }}"));
    assert.ok(source.includes("cancel-in-progress: ${{ github.event_name == 'pull_request' }}"));
    const pr = source.split("  pull_request:")[1].split("  push:")[0];
    const push = source.split("  push:")[1].split("  workflow_dispatch:")[0];
    for (const pattern of paths) {
      assert.ok(pr.includes("'" + pattern + "'"), "Missing development PR trigger: " + pattern);
      assert.ok(push.includes("'" + pattern + "'"), "Missing development push trigger: " + pattern);
    }
    assert.ok(pr.includes("'app/public-theme.css'"));
    assert.ok(push.includes("'app/public-theme.css'"));
    for (const section of [pr, push]) assert.ok(section.includes("'tests/ci/resolve-exact-netlify-preview.test.mjs'"));
    assert.ok(source.includes("node --test tests/ci/resolve-exact-netlify-preview.test.mjs"));
  });
}

if (fs.existsSync(developmentWorkflow)) {
  test("hosted navigation is mandatory on ready PRs with a deliberate preview", () => {
    const source = fs.readFileSync(developmentWorkflow, "utf8");
    const pr = source.split("  pull_request:")[1].split("  push:")[0];
    assert.match(pr, /types: \[opened, synchronize, reopened, ready_for_review\]/);
    const hosted = source.split("  hosted-public-webkit:")[1];
    assert.match(hosted, /if: github\.event_name == 'pull_request' && github\.event\.pull_request\.draft == false/);
    assert.ok(hosted.includes("!contains(github.event.pull_request.title, '[skip netlify]')"));
    assert.ok(hosted.includes("node tests/ci/resolve-exact-netlify-preview.mjs"));
    assert.ok(hosted.includes("node tests/ci/public-navigation-semantic-browser.mjs"));
  });

  test("Viewer semantic browser gate watches its shared projection and fixture sources", () => {
    const source = fs.readFileSync(path.join(root, ".github/workflows/development-viewer-nav005-semantic.yml"), "utf8");
    const pr = source.split("  pull_request:")[1].split("  push:")[0];
    const push = source.split("  push:")[1].split("  workflow_dispatch:")[0];
    for (const file of [
      "app/core/public-module-projection.js", "app/data/catalog-data.js", "app/data/scene-data.js",
      "tests/ci/nav005-trigger-contract.test.cjs"
    ]) {
      assert.ok(pr.includes("'" + file + "'"), "Missing Viewer PR trigger: " + file);
      assert.ok(push.includes("'" + file + "'"), "Missing Viewer push trigger: " + file);
    }
    assert.ok(source.includes("node --test tests/ci/nav005-trigger-contract.test.cjs"));
  });
}

test("reviewed accessibility regression runs in both local navigation gates", () => {
  for (const source of [workflow, fs.readFileSync(developmentWorkflow, "utf8")]) {
    assert.ok(source.includes("node tests/user-review-accessibility-browser.cjs"));
    assert.ok(source.includes("'tests/user-review-accessibility-browser.cjs'"));
  }
});

test("reviewed accessibility assertions resolve to the local browser source", () => {
  const crosswalk = JSON.parse(fs.readFileSync(path.join(root, "tools/ci/tst-004-public-navigation-crosswalk.json"), "utf8"));
  const regression = crosswalk.accessibilityRegression;
  const source = fs.readFileSync(path.join(root, regression.test), "utf8");
  const ids = new Set();
  for (const assertion of regression.assertions) {
    assert.ok(!ids.has(assertion.id)); ids.add(assertion.id);
    for (const field of ["contract", "risk", "consumer", "state"]) assert.ok(assertion[field]);
    assert.equal(typeof assertion.negative, "boolean");
    for (const anchor of [assertion.anchor, ...(assertion.additionalAnchors || [])]) {
      assert.ok(source.includes(anchor), assertion.id);
    }
  }
  assert.equal(ids.size, 4);
  for (const workflowPath of regression.workflows) {
    const source = fs.readFileSync(path.join(root, workflowPath), "utf8");
    assert.ok(source.includes(regression.command));
  }
});
