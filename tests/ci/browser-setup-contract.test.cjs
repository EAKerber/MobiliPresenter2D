"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "../..");
const actionPath = ".github/actions/setup-headless-chromium/action.yml";
const workflows = ["stone-browser.yml", "mobile-browser.yml", "summary-pricing-browser.yml", "development-cp-public-dto-parity.yml"];
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("shared setup pins Playwright and installs system dependencies and the headless shell", () => {
  const action = read(actionPath);
  assert.match(action, /playwright@1\.62\.1/);
  assert.match(action, /install --with-deps --only-shell chromium/);
  assert.match(action, /\$RUNNER_TEMP\/m2d-browser-tools/);
});

for (const name of workflows) {
  test(`${name} uses the isolated shared browser setup`, () => {
    const workflow = read(`.github/workflows/${name}`);
    assert.equal((workflow.match(/uses: \.\/\.github\/actions\/setup-headless-chromium/g) || []).length, 1);
    assert.ok(workflow.includes(".github/actions/setup-headless-chromium/**"));
    assert.ok(workflow.includes("tests/ci/browser-setup-contract.test.cjs"));
    assert.ok(workflow.includes("${{ runner.temp }}/m2d-browser-tools/node_modules"));
    assert.doesNotMatch(workflow, /playwright install --with-deps chromium/);
  });
}
