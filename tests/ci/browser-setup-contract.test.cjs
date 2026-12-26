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


test("full browser captures require an explicit review dispatch", () => {
  for (const [name, script] of [
    ["keyboard-browser", "keyboard-browser.cjs"],
    ["stone-browser", "stone-browser.cjs"],
    ["summary-pricing-browser", "summary-pricing-browser.cjs"]
  ]) {
    const workflow = read(".github/workflows/" + name + ".yml");
    assert.match(workflow, /M2D_CAPTURE_REVIEW: .*github.event_name == 'workflow_dispatch'.*inputs.publish_review/);
    assert.match(workflow, /if: .* !cancelled\(\) && github.event_name == 'workflow_dispatch' && inputs.publish_review/);
    assert.match(read("tests/" + script), /process.env.M2D_CAPTURE_REVIEW/);
  }
});

test("local browser fixtures stop even after failure and mobile uses its resolved URL", () => {
  for (const name of ["flow-layout-browser", "keyboard-browser", "mobile-browser", "stone-browser", "summary-pricing-browser"]) {
    const workflow = read(".github/workflows/" + name + ".yml");
    assert.match(workflow, /if: always\(\)[\s\S]*run: bash tests\/ci\/stop-local-v5-browser\.sh/);
  }
  const mobile = read(".github/workflows/mobile-browser.yml");
  assert.match(mobile, /EXPOSED_SIDES_GLASS_URL="\$MOBILE_INTERACTIONS_URL" node tests\/exposed-sides-glass\.cjs/);
  assert.doesNotMatch(mobile, /EXPOSED_SIDES_GLASS_URL: http:\/\/127\.0\.0\.1:8123/);
});

test("requested visual captures record context without replacing approved references", async () => {
  const os = require("node:os");
  const {createVisualReview} = require("./visual-review.cjs");
  const output = fs.mkdtempSync(path.join(os.tmpdir(), "m2d-review-contract-"));
  const calls = [];
  const page = {
    evaluate: async () => ({path: "/config/", viewport: {width: 1366, height: 900, dpr: 1},
      theme: "light", reducedMotion: false}),
    screenshot: async options => { calls.push(options); }
  };
  const browser = {version: () => "test-version"};
  try {
    await createVisualReview(browser, output, false, "local")(page, "ignored.png", "ignored");
    assert.deepEqual(fs.readdirSync(output), []);
    assert.deepEqual(calls, []);
    const capture = createVisualReview(browser, output, true, "local");
    await assert.rejects(capture(page, "../escape.png", "invalid"), /Invalid visual capture/);
    await capture(page, "stage.png", "Selected stage");
    const [record] = JSON.parse(fs.readFileSync(path.join(output, "visual-captures.json"), "utf8"));
    assert.equal(record.contract, "Selected stage");
    assert.equal(record.browserVersion, "test-version");
    assert.equal(record.path, "/config/");
    assert.equal(calls.length, 1);
    assert.match(record.interpretation, /approval are separate/);
  } finally {
    fs.rmSync(output, {recursive: true, force: true});
  }
});
