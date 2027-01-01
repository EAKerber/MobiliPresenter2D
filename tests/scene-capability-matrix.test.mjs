import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const root = new URL("../", import.meta.url);
const matrix = JSON.parse(readFileSync(new URL("../docs/architecture/scene-v10-capability-matrix.json", import.meta.url)));
globalThis.window = globalThis;
require("../app/data/laundry-study.js");
const keys = ["render","selection","visibility","finishes","pricing","public","seller"].sort();

test("each scene declares owners, reproducible tests and a next step for gaps", () => {
  assert.equal(matrix.schema, 1);
  for (const scene of Object.values(matrix.scenes)) {
    assert.ok(existsSync(new URL(scene.source, root)));
    assert.deepEqual(Object.keys(scene.capabilities).sort(), keys);
    for (const item of Object.values(scene.capabilities)) {
      assert.equal(typeof item.available, "boolean");
      assert.ok(item.owner && existsSync(new URL(item.test, root)));
      if (!item.available) assert.ok(item.next);
    }
  }
});

test("kitchen matrix matches the local lab and scene revision", () => {
  require("../app/data/scene-data.js");
  const scene = globalThis.CASA_EM_MODULOS_SCENE;
  const record = matrix.scenes[scene.id];
  const lab = readFileSync(new URL(record.source, root), "utf8");
  const declaration = lab.match(/capabilities:\s*\{([^}]+)\}/)?.[1];
  assert.ok(declaration);
  assert.equal(scene.manifestVersion, record.revision);
  for (const key of keys) {
    const value = declaration.match(new RegExp("\\b" + key + ":\\s*(true|false)"));
    assert.ok(value, key);
    assert.equal(record.capabilities[key].available, value[1] === "true", key);
  }
});

test("study matrix matches runtime capabilities and revision", () => {
  const study = globalThis.CASA_LAUNDRY_STUDY;
  const record = matrix.scenes[study.scene.id];
  assert.ok(study.scene.manifestVersion === record.revision);
  for (const key of keys) assert.equal(record.capabilities[key].available, study.capabilities[key], key);
});
