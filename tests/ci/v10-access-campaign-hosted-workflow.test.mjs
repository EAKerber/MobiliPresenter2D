import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../../.github/workflows/v10-access-campaign-hosted-proof.yml", import.meta.url), "utf8");

test("hosted workflow is limited to same-repository ready PRs targeting development", () => {
  assert.match(workflow, /pull_request:\s+branches: \[development\]/);
  assert.match(workflow, /github\.event\.pull_request\.head\.ref == 'codex\/v10-access-campaign-proof-20270101'/);
  assert.match(workflow, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/);
  assert.match(workflow, /github\.event\.pull_request\.draft == false/);
  assert.doesNotMatch(workflow, /pull_request_target|workflow_dispatch|push:/);
});

test("hosted workflow has read-only permissions and binds resolver and attestor to PR head", () => {
  assert.match(workflow, /permissions:\s+contents: read\s+checks: read\s+pull-requests: read/);
  assert.doesNotMatch(workflow, /: write|secrets\.(?!GITHUB_TOKEN)/);
  assert.match(workflow, /ref: \$\{\{ github\.event\.pull_request\.head\.sha \}\}/);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /M2D_PUBLIC_HEAD_SHA: \$\{\{ github\.event\.pull_request\.head\.sha \}\}/);
  assert.match(workflow, /M2D_PUBLIC_PR_NUMBER: \$\{\{ github\.event\.pull_request\.number \}\}/);
  assert.match(workflow, /M2D_PUBLIC_BASE_REF: development/);
  assert.match(workflow, /V10_SOURCE_SHA: \$\{\{ github\.event\.pull_request\.head\.sha \}\}/);
  assert.match(workflow, /V10_IMMUTABLE_PREVIEW_URL: \$\{\{ steps\.preview\.outputs\.base_url \}\}/);
  assert.match(workflow, /node tests\/ci\/resolve-exact-netlify-preview\.mjs/);
  assert.match(workflow, /node scripts\/ci\/v10-access-campaign-preview-attest\.mjs/);
});
