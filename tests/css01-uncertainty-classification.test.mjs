import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const inventory = JSON.parse(readFileSync(new URL("../docs/architecture/css-01-uncertain-cases-2026-12-02.json", import.meta.url), "utf8"));

test("CSS-01 preserves and classifies every historical painted observation", () => {
  assert.equal(inventory.schema, "M2D.CSS01.UncertainPairClassification/1");
  assert.equal(inventory.historicalSource.sha256, "aad1f18832d988d13ed635216a91db2eeeb3f5f1cb8fce9bb004131828bb1291");
  assert.equal(inventory.classification.rawObservationCount, 98);
  assert.equal(inventory.entries.length, 98);
  assert.equal(new Set(inventory.entries.map(row => row.id)).size, 98);
  assert.equal(new Set(inventory.entries.map(row => row.sourceRecordRef)).size, 98);

  let index = 0;
  for (const [stateIndex, state] of inventory.historicalSource.states.entries()) {
    const count = inventory.classification.perState[stateIndex].records;
    for (let rowIndex = 0; rowIndex < count; rowIndex++) {
      const row = inventory.entries[index++];
      assert.equal(row.sourceRecordRef, "states[" + stateIndex + "].uncertain[" + rowIndex + "]");
      assert.equal(row.state.width, state.width);
      assert.equal(row.theme, state.theme);
      assert.equal(row.observationIndex, rowIndex + 1);
      assert.equal(row.uncertaintyClass, "U3");
      assert.equal(row.backgroundModel.filter, "blur(10px)");
      assert.ok([".flow-nav", ".flow-actions[data-bottom-dock-enabled=true]"].includes(row.backgroundModel.filterAncestor));
      assert.equal(row.computed.uncertain, true);
      assert.equal(row.computed.fail, false, "uncertainty is not a measured failure");
      assert.deepEqual(row.affectedPackages, ["CSS-01"]);
      assert.deepEqual(row.unaffectedPlannedPackages, ["CSS-03", "CSS-04"]);
      assert.match(row.requiredProof, /pixel|paint|pintura/i);
      assert.ok(row.packageAssessment.length > 0);
    }
  }
  assert.equal(index, inventory.entries.length);
});
