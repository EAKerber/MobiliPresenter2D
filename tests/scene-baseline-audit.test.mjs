import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { auditKitchen, auditSceneBaseline } from "../tools/audit-scene-baseline.mjs";

const require = createRequire(import.meta.url);
const scene = require("../app/data/scene-data.js");
const catalog = require("../app/data/catalog-data.js");
const baseline = require("../app/data/technical-data.json");
const read = path => readFileSync(new URL("../app/" + path, import.meta.url));

test("local kitchen audit binds scene assets to the existing baseline", () => {
  const result = auditKitchen();
  assert.deepEqual(result.errors, []);
  assert.ok(result.verifiedAssets.includes(scene.baseAsset));
  for (const entity of scene.entities) assert.ok(result.verifiedAssets.includes(entity.asset));
  // The baseline does not pin these newer masks. Existence is not provenance.
  assert.ok(result.unpinnedMasks.includes("assets/kitchen/masks/structure-01-shadow.png"));
});

test("changed bytes, incorrect bounds and unsafe paths fail the local audit", () => {
  const changed = structuredClone(scene);
  changed.entities[0].alphaBounds.x++;
  changed.entities[1].asset = "../outside.png";
  const result = auditSceneBaseline(changed, catalog, baseline, path =>
    path === scene.baseAsset ? Buffer.from("changed") : read(path));
  assert.ok(result.errors.includes("asset-hash-mismatch:" + scene.baseAsset));
  assert.ok(result.errors.includes("bounds-mismatch:" + changed.entities[0].id));
  assert.ok(result.errors.includes("invalid-asset-path:../outside.png"));
});

test("missing baseline records and incorrect dimensions are not treated as proof", () => {
  const altered = structuredClone(baseline);
  delete altered.files[scene.entities[0].asset];
  const products = structuredClone(catalog);
  products.modules[0].dimensions.geometryMm.width = -1;
  const result = auditSceneBaseline(scene, products, altered, read);
  assert.ok(result.errors.includes("baseline-record-missing:" + scene.entities[0].asset));
  assert.ok(result.errors.includes("invalid-dimensions:" + products.modules[0].entityId + ":geometryMm"));
});
