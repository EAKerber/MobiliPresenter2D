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

import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";

test("CSS-01 painted readback covers the historical selectors and their visible descendants", () => {
  const bytes = readFileSync(new URL("../docs/architecture/evidence/css-01-painted-readback-2026-12-30.json.gz", import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), "766d69623ed7a1d1b4805e84bf8823d7e1b446162febec6c5d42e45251ba9ab2");
  const report = JSON.parse(gunzipSync(bytes));
  assert.equal(report.source.commit, "a8d789c8bb8b904c4f002f6a1adc88282b280d37");
  assert.equal(report.states.length, 160);
  const all = report.states.flatMap(state => state.measured);
  assert.equal(all.length, 1664);
  assert.ok(all.every(row => row.samples > 0 && row.min >= row.threshold));
  const normalize = text => text.replace(/\s/g, "").toLowerCase();
  for (const historical of inventory.entries) {
    const states = report.states.filter(state => state.width === historical.state.width &&
      state.theme === historical.theme && state.policy === "default" && state.step === "modules");
    assert.equal(states.length, 2, historical.id + " viewport and scroll coverage");
    const matches = states.some(state => {
      const rows = state.measured.filter(row => row.selector === historical.selector);
      if (historical.textRelation.includes("composite")) {
        return rows.some(number => /^\d$/.test(number.semanticText) &&
          rows.some(label => normalize(number.semanticText + label.semanticText) === normalize(historical.text)));
      }
      return rows.some(row => normalize(row.semanticText) === normalize(historical.text));
    });
    assert.ok(matches, historical.id + " selector and semantic text");
    if (historical.selector === "#mobileSceneRepin") {
      assert.ok(states.some(state => state.presence?.mobileSceneRepin.visible), historical.id + " visible repin");
    }
  }
});
