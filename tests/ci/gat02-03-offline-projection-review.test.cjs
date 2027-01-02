"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");
const root = path.resolve(__dirname, "../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
const sha = text => crypto.createHash("sha256").update(text).digest("hex");
const review = JSON.parse(read("docs/architecture/ci/gat-02-03-offline-projection-review.json"));

// Deliberately limited to the simple job and run forms in the pinned workflows.
function jobRunCommands(yaml, job) {
  const lines = yaml.split("\n");
  const start = lines.findIndex(line => line === "  " + job + ":");
  if (start < 0) return [];
  let end = start + 1;
  while (end < lines.length && (!lines[end].trim() || /^ {4}/.test(lines[end]))) end++;
  const commands = [];
  for (let i = start + 1; i < end; i++) {
    const match = lines[i].match(/^(\s*)run: (.*)$/);
    if (!match) continue;
    if (match[2] !== "|") commands.push(match[2]);
    else {
      for (let j = i + 1; j < end && (!lines[j].trim() || lines[j].search(/\S/) > match[1].length); j++) {
        if (lines[j].trim()) commands.push(lines[j].trim());
      }
    }
  }
  return commands;
}
function matchesEvidence(source, assertion, workflowText, job) {
  return sha(source) === assertion.sha256
    && assertion.anchors.every(anchor => source.includes(anchor))
    && assertion.command === "node " + assertion.source
    && jobRunCommands(workflowText, job).includes(assertion.command);
}

test("GAT-02/03 reviewed offline assertions are present in each pinned workflow job", () => {
  assert.equal(review.schema, "M2DGatAssertionReview/1");
  for (const workflow of review.workflows) assert.equal(sha(read(workflow.path)), workflow.sha256, workflow.path);
  for (const assertion of review.assertions) {
    assert.equal(assertion.decision, "repeated-exact-script-assertions-only");
    for (const index of assertion.workflows) {
      const workflow = review.workflows[index];
      assert.ok(workflow?.context);
      assert.ok(matchesEvidence(read(assertion.source), assertion, read(workflow.path), workflow.job),
        assertion.source + " in " + workflow.path + "/" + workflow.job);
    }
  }
});

test("GAT-03 rejects command lookalikes, different jobs and changed assertion sources", () => {
  const assertion = review.assertions[0], workflow = review.workflows[0];
  const source = read(assertion.source), yaml = read(workflow.path);
  assert.equal(matchesEvidence(source, assertion, yaml, "missing-job"), false);
  assert.equal(matchesEvidence(source + "\n// changed", assertion, yaml, workflow.job), false);
  const syntaxOnly = yaml.split(assertion.command).join("node --check " + assertion.source);
  assert.equal(matchesEvidence(source, assertion, syntaxOnly, workflow.job), false);
  const onlyPath = yaml.split(assertion.command).join(assertion.source);
  assert.equal(matchesEvidence(source, assertion, onlyPath, workflow.job), false);
  assert.equal(matchesEvidence(source, { ...assertion, anchors: ["missing assertion"] }, yaml, workflow.job), false);
});