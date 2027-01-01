import test from "node:test";
import assert from "node:assert/strict";
import { draftEventAction } from "../app/admin/event-draft.mjs";

const modules = ["module-07", "module-04"].map(entityId => ({
  entityId, dimensions: { nominalMm: { depth: 400, width: 800, height: 700 } }
}));
const targets = ["module-07", "module-04", "service"];
const seed = { id: "event-1", triggerId: "module-04", when: "disabled" };

test("new dimension events choose an unused axis including legacy depth", () => {
  const existing = [{ id: "legacy", action: "set-depth", targetId: "module-07", valueMm: 400 }];
  const next = draftEventAction(seed, "set-dimension", existing, modules, targets);
  assert.deepEqual(next, { ...seed, action: "set-dimension", targetId: "module-07", dimension: "width", valueMm: 800 });
  assert.equal(existing.length, 1);
});

test("action changes initialize required values and remove stale action fields", () => {
  const state = draftEventAction(seed, "set-enabled", [], modules, targets);
  assert.equal(state.targetId, "module-07");
  assert.equal(state.enabled, false);
  const dimension = draftEventAction(state, "set-dimension", [state], modules, targets);
  assert.equal(dimension.valueMm, 400);
  assert.equal(Object.hasOwn(dimension, "enabled"), false);
  const legacy = draftEventAction(dimension, "set-depth", [dimension], modules, targets);
  assert.deepEqual(legacy, { ...seed, action: "set-depth", targetId: "module-07", valueMm: 400 });
});

test("full target space returns no draft and never changes existing rules", () => {
  const occupied = targets.map((targetId, index) => ({ id: "other-" + index, action: "set-enabled", targetId }));
  const before = structuredClone(occupied);
  assert.equal(draftEventAction(seed, "set-enabled", occupied, modules, targets), null);
  assert.equal(draftEventAction(seed, "unknown", occupied, modules, targets), null);
  assert.deepEqual(occupied, before);
});

test("legacy depth cannot duplicate a dimension event or target a different module", () => {
  const occupied = [{ id: "other", action: "set-dimension", targetId: "module-07", dimension: "depth" }];
  assert.equal(draftEventAction(seed, "set-depth", occupied, modules, targets), null);
  assert.equal(draftEventAction(seed, "set-depth", [], modules, targets).targetId, "module-07");
});
