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
    locator: selector => ({selector}),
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
    assert.equal(calls[0].mask.length, 1);
    const masked = calls[0].mask[0].selector;
    for (const selector of ['input[type="password"]', 'input[autocomplete*="password" i]', 'input[type="email"]', "textarea", '[contenteditable="true"]'])
      assert.ok(masked.includes(selector), selector);
    assert.match(record.interpretation, /approval are separate/);
    page.locator = selector => ({selector, screenshot: async options => calls.push({...options, selector})});
    await capture(page, "overview.png", "Selected overview", {selector: ".block-overview", engine: "webkit"});
    const cropped = JSON.parse(fs.readFileSync(path.join(output, "visual-captures.json"), "utf8"))[1];
    assert.equal(cropped.selector, ".block-overview");
    assert.equal(cropped.engine, "webkit");
    assert.equal(cropped.fullPage, false);
    assert.equal(calls[1].selector, ".block-overview");
    assert.equal(calls[1].mask.length, 1);

  } finally {
    fs.rmSync(output, {recursive: true, force: true});
  }
});


test("keyboard browser watches the Configurator shell and its loaded resources", () => {
  const workflow = read(".github/workflows/keyboard-browser.yml");
  const html = read("app/config/index.html");
  const generatedSources = JSON.parse(read("docs/architecture/cmp-001-component-inventory.json")).generatedBundles;
  assert.ok(html.includes('<base href="/"'));
  const resources = new Set(["app/config/index.html"]);
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const url = new URL(match[1].replaceAll("&amp;", "&"), "https://local.invalid/");
    if (url.origin !== "https://local.invalid" || !/\.(js|css)$/.test(url.pathname)) continue;
    const resource = "app" + url.pathname;
    const source = generatedSources[resource] || resource.replace(/\.bundle\.js$/, ".js");
    assert.ok(fs.existsSync(path.join(root, source)), source);
    resources.add(source);
  }
  for (const source of resources) {
    const trigger = "      - '" + source + "'";
    assert.equal(workflow.split(trigger).length - 1, 2, source + " must trigger PR and push");
  }
});


test("local Buyer browser consumers watch and stop the shared ephemeral fixture", () => {
  for (const name of [
    "flow-layout-browser", "keyboard-browser", "mobile-browser",
    "stone-browser", "summary-pricing-browser"
  ]) {
    const workflow = read(`.github/workflows/${name}.yml`);
    for (const file of [
      "tests/ci/local-buyer-config-fixture.mjs",
      "tests/ci/local-buyer-config-server.mjs",
      "tests/ci/prepare-local-v5-browser.sh",
      "tests/ci/stop-local-v5-browser.sh"
    ]) {
      assert.equal(workflow.split(`      - '${file}'`).length - 1, 2, `${name}: ${file}`);
    }
    assert.match(workflow, /if: always\(\)[\s\S]*run: bash tests\/ci\/stop-local-v5-browser\.sh/);
  }
  const mobile = read(".github/workflows/mobile-browser.yml");
  assert.match(mobile, /EXPOSED_SIDES_GLASS_URL="\$MOBILE_INTERACTIONS_URL" node tests\/exposed-sides-glass\.cjs/);
  assert.doesNotMatch(mobile, /EXPOSED_SIDES_GLASS_URL: http:\/\/127\.0\.0\.1:8123/);
});

test("mobile hero geometry checks both canonical page sources on push and pull request", () => {
  const workflow = read(".github/workflows/mobile-browser.yml");
  for (const source of ["architecture/pages/root.page.html", "architecture/pages/how-it-works.page.html"]) {
    assert.equal(workflow.split("      - '" + source + "'").length - 1, 2,
      source + " must trigger both integration paths");
  }
  assert.match(workflow, /run: node tests\/home-hero-phone-geometry-browser\.cjs /);
});


test("optional browser captures mask sensitive fields through the shared helper", () => {
  const {sensitiveFields} = require("./visual-review.cjs");
  const selector = sensitiveFields({locator: value => value});
  for (const field of ['input[type="password"]', 'input[type="email"]', 'input[type="tel"]',
    'input[autocomplete*="password" i]', 'textarea', '[contenteditable="true"]', '[data-sensitive]'])
    assert.ok(selector.includes(field), field);
  const helper = read("tests/ci/visual-review.cjs");
  assert.match(helper, /mask: \[sensitive\]/);
  for (const [script, workflow] of [
    ["flow-layout-browser", "flow-layout-browser"], ["mobile-pip-main-browser", "mobile-browser"],
    ["stone-browser", "stone-browser"], ["summary-pricing-browser", "summary-pricing-browser"]
  ]) {
    const source = read("tests/" + script + ".cjs");
    const calls = source.match(/\.screenshot\([^\n]+/g) || [];
    if (calls.length) {
      for (const call of calls) assert.match(call, /mask: \[sensitiveFields\(/, script);
    } else {
      assert.match(source, /createVisualReview/, script);
      assert.match(source, /captureReview\(/, script);
    }
    const yaml = read(".github/workflows/" + workflow + ".yml");
    assert.equal(yaml.split("      - 'tests/ci/visual-review.cjs'").length - 1, 2, workflow);
  }
});
