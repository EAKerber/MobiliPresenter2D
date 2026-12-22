const assert = require("node:assert/strict");
const test = require("node:test");
const core = require("../app/core/configuration.js");

test("requirements share ordered scene and authored dependencies without mutation", () => {
  const scene = { entities: [{ id: "target", requiresVisibleIds: ["base", "shared"] }] };
  const rules = [{ dependentId: "target", requires: ["shared", "extra"] }];
  const before = structuredClone({ scene, rules });
  assert.deepEqual(core.requirementsForEntity(scene, "target", rules), ["base", "shared", "extra"]);
  assert.deepEqual(core.requirementsForEntity(scene, "missing", rules), []);
  assert.deepEqual({ scene, rules }, before);
});

test("dimension events apply to effective values without changing authored inputs", () => {
  const nominal = { width: 900, height: 700, depth: 500 };
  const geometry = { ...nominal };
  const state = { visibilityByEntity: { trigger: true }, globalSelections: { serviceIds: [] } };
  const events = [
    { triggerId: "trigger", when: "enabled", targetId: "target", action: "set-dimension", dimension: "width", valueMm: 1100 },
    { triggerId: "trigger", when: "disabled", targetId: "target", action: "set-dimension", dimension: "height", valueMm: 800 },
    { triggerId: "trigger", when: "enabled", targetId: "other", action: "set-dimension", dimension: "depth", valueMm: 600 }
  ];
  const before = structuredClone({ nominal, geometry, state, events });
  const result = core.resolveDimensionEvents("target", nominal, geometry, events, state);
  assert.deepEqual(result.nominalMm, { width: 1100, height: 700, depth: 500 });
  assert.deepEqual(result.geometryMm, result.nominalMm);
  assert.deepEqual(result.applied, [{ dimension: "width", valueMm: 1100 }]);
  assert.deepEqual({ nominal, geometry, state, events }, before);
  const legacy = [{ triggerId: "trigger", when: "enabled", targetId: "module-07", action: "set-depth", valueMm: 550 }];
  assert.equal(core.resolveDimensionEvents("module-07", nominal, geometry, legacy, state).nominalMm.depth, 550);
});
