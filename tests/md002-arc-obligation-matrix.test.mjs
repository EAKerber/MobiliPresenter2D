import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const matrix = JSON.parse(readFileSync(
  new URL("../docs/architecture/inventories/md-002-arc-obligation-matrix-2026-12-03.json", import.meta.url),
  "utf8"
));

test("MD-002 ARC matrix is unique and its evidence paths match the checked-out tree", () => {
  const expectedIds = Array.from({ length: 16 }, (_, index) => `ARC-${String(index + 1).padStart(2, "0")}`);
  const actualIds = matrix.entries.map(entry => entry.id).sort();
  assert.deepEqual(actualIds, expectedIds);
  assert.equal(new Set(actualIds).size, 16);
  assert.equal(matrix.entries.find(entry => entry.id === "ARC-09")?.state, "unknown");

  const pins = new Map();
  let pinReferences = 0;
  for (const entry of matrix.entries) {
    for (const group of ["sources", "consumers", "tests", "workflows"]) {
      for (const item of entry[group]) {
        if (!item.path) continue;
        pinReferences += 1;
        assert.match(item.blobSha, /^[a-f0-9]{40}$/, `${entry.id}: ${item.path} has a full blob pin`);
        const previous = pins.get(item.path);
        assert.ok(!previous || previous === item.blobSha, `${item.path} has one consistent blob pin`);
        pins.set(item.path, item.blobSha);
      }
    }
  }

  const sceneEntry = matrix.entries.find(entry => entry.id === "ARC-01");
  const consumerRows = sceneEntry?.consumerObligations || [];
  assert.deepEqual(consumerRows.map(row => row.id).sort(), ["ARC-01-configurator", "ARC-01-viewer"]);
  for (const row of consumerRows) {
    assert.ok(pins.has(row.consumer.path), `${row.id}: consumer path is pinned`);
    assert.ok(pins.has(row.adapter.path), `${row.id}: adapter path is pinned`);
    assert.ok(row.runtimeOwner.trim() && row.variant.trim(), `${row.id}: ownership and variant are explicit`);
    for (const item of [...row.editableSources, ...row.assertions]) {
      assert.equal(pins.get(item.path), item.blobSha, `${row.id}: ${item.path} is an exact matrix pin`);
    }
  }
  assert.equal(matrix.denominatorDisposition.canonicalPlanIdsChanged, false);
  const priceSlices = matrix.entries.find(entry => entry.id === "ARC-11")?.obligationSlices || [];
  assert.deepEqual(priceSlices.map(row => row.id), ["ARC-11-admin-v5-viewer-price"]);
  for (const row of priceSlices) {
    assert.equal(row.canonicalDenominator, false);
    assert.ok(row.acceptanceGranularity.includes("One end-to-end consumer criterion"));
    for (const item of [...row.steps, ...row.assertions]) {
      assert.equal(pins.get(item.path), item.blobSha, `${row.id}: ${item.path} has an exact evidence pin`);
    }
    assert.ok(row.hostedEvidence.previewHead && row.hostedEvidence.limitations);
  }


  const adminSaveSlices = matrix.entries.find(entry => entry.id === "ARC-12")?.obligationSlices || [];
  assert.deepEqual(adminSaveSlices.map(row => row.id), ["ARC-12-admin-v5-save-readback"]);
  for (const row of adminSaveSlices) {
    assert.equal(row.canonicalDenominator, false);
    assert.ok(row.acceptanceGranularity.includes("does not include a real hosted Identity/Blob provider"));
    for (const item of [...row.steps, ...row.assertions]) {
      assert.equal(pins.get(item.path), item.blobSha, `${row.id}: ${item.path} has an exact evidence pin`);
    }
    assert.ok(row.assertions.some(item => item.path === "app/tools/test-v5-normal-save.js"));
    assert.ok(row.assertions.some(item => item.path === "tests/admin-v5-save-browser.cjs"));
  }

  assert.ok(pins.size >= 80, "the ARC matrix covers at least 80 distinct evidence paths");
  assert.ok(pinReferences >= 200, "the ARC matrix maps at least 200 source, consumer, test, and workflow references");

  for (const [path, expectedBlob] of pins) {
    const actualBlob = execFileSync("git", ["-c", `safe.directory=${process.cwd()}`, "rev-parse", `HEAD:${path}`], { encoding: "utf8" }).trim();
    assert.equal(actualBlob, expectedBlob, `${path} changed; refresh the MD-002 crosswalk before merging`);
  }
  assert.equal(matrix.matrixValidation.test.path, "tests/md002-arc-obligation-matrix.test.mjs");
  assert.equal(
    matrix.matrixValidation.test.identity,
    "executed from exact workflow checkout HEAD; content hash omitted because a file cannot pin its own blob hash"
  );
  const item = matrix.matrixValidation.workflow;
  assert.match(item.blobSha, /^[a-f0-9]{40}$/, `${item.path} has a full blob pin`);
  const actualBlob = execFileSync("git", ["-c", `safe.directory=${process.cwd()}`, "rev-parse", `HEAD:${item.path}`], { encoding: "utf8" }).trim();
  assert.equal(actualBlob, item.blobSha, `${item.path} changed; refresh the MD-002 validation pin`);

});
