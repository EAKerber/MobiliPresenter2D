import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve, relative, isAbsolute } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const appRoot = fileURLToPath(new URL("../app/", import.meta.url));

export function auditSceneBaseline(scene, catalog, baseline, readAsset) {
  const errors = [];
  const unpinnedMasks = new Set();
  const verifiedAssets = new Set();
  const canvas = scene?.canvas;
  if (baseline?.schemaVersion !== "AssetBaseline2D 1.0" || !baseline.files ||
      !Number.isSafeInteger(canvas?.width) || !Number.isSafeInteger(canvas?.height) ||
      canvas.width <= 0 || canvas.height <= 0 ||
      baseline.canvas?.width !== canvas.width || baseline.canvas?.height !== canvas.height) {
    return { errors: ["baseline-or-canvas-invalid"], verifiedAssets: [], unpinnedMasks: [] };
  }
  function verify(path, required) {
    if (typeof path !== "string" || !/^assets\/[a-zA-Z0-9_./-]+\.png$/.test(path) ||
        path.split("/").includes("..") || path.includes("//")) {
      errors.push("invalid-asset-path:" + path); return;
    }
    const record = baseline.files[path];
    if (!record && required) errors.push("baseline-record-missing:" + path);
    if (!record && !required) unpinnedMasks.add(path);
    let bytes;
    try { bytes = readAsset(path); } catch { errors.push("asset-unreadable:" + path); return; }
    if (record) {
      const hash = createHash("sha256").update(bytes).digest("hex");
      if (hash !== record.sha256) errors.push("asset-hash-mismatch:" + path);
      else verifiedAssets.add(path);
      if (bytes.length < 24 || bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
          bytes.toString("ascii", 12, 16) !== "IHDR" ||
          bytes.readUInt32BE(16) !== canvas.width || bytes.readUInt32BE(20) !== canvas.height) {
        errors.push("asset-canvas-mismatch:" + path);
      }
    }
  }
  verify(scene.baseAsset, true);
  if (scene.goldenAsset) verify(scene.goldenAsset, true);
  const entities = new Map();
  for (const entity of scene.entities || []) {
    if (entities.has(entity.id)) errors.push("duplicate-entity:" + entity.id);
    entities.set(entity.id, entity);
    verify(entity.asset, true);
    const bounds = entity.alphaBounds;
    const expected = bounds && [bounds.x, bounds.y, bounds.x + bounds.width, bounds.y + bounds.height];
    const recorded = baseline.files[entity.asset]?.alphaBounds;
    if (!bounds || ![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isSafeInteger) ||
        bounds.x < 0 || bounds.y < 0 || bounds.width <= 0 || bounds.height <= 0 ||
        expected[2] > canvas.width || expected[3] > canvas.height ||
        JSON.stringify(expected) !== JSON.stringify(recorded)) errors.push("bounds-mismatch:" + entity.id);
    for (const mask of [entity.maskAsset, ...(entity.finishMaskVariants || []).map(v => v.maskAsset),
      ...Object.values(entity.structureMasks || {})].filter(Boolean)) verify(mask, false);
  }
  for (const product of catalog?.modules || []) {
    if (entities.get(product.entityId)?.kind !== "module") errors.push("catalog-entity-missing:" + product.entityId);
    const dimensions = product.dimensions;
    for (const field of ["nominalMm", "geometryMm"]) {
      if (dimensions?.[field] && !["width", "height", "depth"].every(
        axis => Number.isFinite(dimensions[field][axis]) && dimensions[field][axis] > 0
      )) errors.push("invalid-dimensions:" + product.entityId + ":" + field);
    }
    for (const evidence of dimensions?.evidence || []) {
      if (typeof evidence.source !== "string" || !evidence.source ||
          typeof evidence.reference !== "string" || !evidence.reference) {
        errors.push("invalid-dimension-evidence:" + product.entityId);
      }
    }
  }
  return { errors, verifiedAssets: [...verifiedAssets].sort(), unpinnedMasks: [...unpinnedMasks].sort() };
}

export function auditKitchen() {
  return auditSceneBaseline(require("../app/data/scene-data.js"), require("../app/data/catalog-data.js"),
    require("../app/data/technical-data.json"), path => {
      const full = resolve(appRoot, path);
      const rel = relative(appRoot, full);
      if (rel.startsWith("..") || isAbsolute(rel)) throw new Error("Unsafe asset");
      return readFileSync(full);
    });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = auditKitchen();
  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length) process.exitCode = 1;
}
