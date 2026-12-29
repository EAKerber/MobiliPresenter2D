import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const head = "a".repeat(40), deploy = "b".repeat(24);
function run({ base = "main", linkedBase = base, linkedHead = head, conclusion = "success", otherConclusion = undefined, otherName = "Header rules - mobilipresenter2d", absent = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "m2d-preview-contract-"));
  try {
    const output = join(dir, "output");
    const check = { app: { slug: "netlify" }, head_sha: head, name: "Redirect rules - mobilipresenter2d",
      status: "completed", conclusion, external_id: deploy,
      details_url: "https://app.netlify.com/projects/mobilipresenter2d/deploys/" + deploy,
      pull_requests: [{ number: 1517, head: { sha: linkedHead }, base: { ref: linkedBase } }] };
    const checks = absent ? [] : [check, ...(otherConclusion === undefined ? [] : [{ ...check, name: otherName, conclusion: otherConclusion }])];
    const preload = `globalThis.fetch = async () => ({ok:true,json:async()=>({check_runs:${JSON.stringify(checks)}})});` +
      (absent ? "let t=0;Date.now=()=>t+=700000;" : "");
    const result = spawnSync(process.execPath, ["--import", "data:text/javascript;base64," + Buffer.from(preload).toString("base64"),
      "tests/ci/resolve-exact-netlify-preview.mjs"], { encoding: "utf8", timeout: 10000,
      env: { ...process.env, GITHUB_TOKEN: "synthetic", GITHUB_OUTPUT: output,
        M2D_PUBLIC_REPOSITORY: "EAKerber/MobiliPresenter2D", M2D_PUBLIC_PR_NUMBER: "1517",
        M2D_PUBLIC_HEAD_SHA: head, M2D_PUBLIC_BASE_REF: base } });
    return { status: result.status, stderr: result.stderr,
      output: result.status === 0 ? readFileSync(output, "utf8") : "" };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
test("resolves only the immutable deploy linked to the exact head and base", () => {
  for (const base of ["main", "development"]) {
    const result = run({ base });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.output, "base_url=https://" + deploy + "--mobilipresenter2d.netlify.app\n");
  }
});
test("rejects mismatched base, head, failed and missing previews", () => {
  for (const options of [{ linkedBase: "development" }, { linkedHead: "c".repeat(40) },
    { conclusion: "failure" }, { absent: true }, { base: "other" }]) {
    assert.notEqual(run(options).status, 0, JSON.stringify(options));
  }
});
test("main routing gate uses the exact-head resolver and retains hosted checks", () => {
  const workflow = readFileSync(".github/workflows/public-routing-before-clerk.yml", "utf8");
  const browser = workflow.split("\n  browser:")[1];
  assert.ok(browser.includes("github.base_ref == 'main'"));
  assert.ok(browser.includes("M2D_PUBLIC_BASE_REF: main"));
  assert.ok(browser.includes("run: node tests/ci/resolve-exact-netlify-preview.mjs"));
  assert.ok(browser.includes("steps.preview.outputs.base_url"));
  assert.ok(!browser.includes("deploy-preview-${PR_ID}"));
  assert.ok(workflow.includes("checks: read"));
});
test("development drafts retain local coverage without starting hosted validation", () => {
  const workflow = readFileSync(".github/workflows/development-public-navigation-semantic.yml", "utf8");
  const hosted = workflow.split("  hosted-public-webkit:")[1];
  assert.ok(hosted.includes("github.event.pull_request.draft == false"));
  assert.ok(hosted.includes("run: node tests/ci/resolve-exact-netlify-preview.mjs"));
  assert.ok(workflow.includes("run: node tests/ci/public-navigation-semantic-browser.mjs"));
});

test("requires successful completed checks for the resolved deploy", () => {
  assert.equal(run({ otherConclusion: "success" }).status, 0);
  assert.equal(run({ otherConclusion: "neutral" }).status, 0);
  assert.equal(run({ otherConclusion: "neutral", otherName: "Pages changed - mobilipresenter2d" }).status, 0);
  assert.notEqual(run({ otherConclusion: "neutral", otherName: "Unknown check" }).status, 0);
  for (const otherConclusion of ["failure", "skipped", "stale", null]) {
    assert.notEqual(run({ otherConclusion }).status, 0, String(otherConclusion));
  }
});
