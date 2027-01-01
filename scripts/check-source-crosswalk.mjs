import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, relative, isAbsolute } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const pinManifests = [
  "docs/architecture/arc13/v10-source-revalidation.json",
  "tools/arc13/target-line-revalidation.json",
  "tools/arc13/error-line-revalidation.json",
];

// Match ARC-13's CRLF normalization. This only diagnoses drift, never rewrites pins.
export function checkPins(root) {
  const errors = [];
  for (const manifest of pinManifests) {
    let pins;
    try {
      pins = JSON.parse(readFileSync(resolve(root, manifest), "utf8")).sourcePins;
      if (!pins || typeof pins !== "object" || Array.isArray(pins) || !Object.keys(pins).length)
        throw Error("missing sourcePins");
    } catch (error) {
      errors.push(manifest + ": " + error.message);
      continue;
    }
    for (const [source, expected] of Object.entries(pins)) {
      const path = resolve(root, source);
      const rel = relative(resolve(root), path);
      if (!rel || rel.startsWith("..") || isAbsolute(rel)) {
        errors.push(manifest + ": invalid source " + source);
        continue;
      }
      try {
        const actual = createHash("sha256").update(readFileSync(path, "utf8").replace(/\r\n/g, "\n")).digest("hex");
        if (actual !== expected) errors.push(manifest + ": " + source + " changed; revalidate before updating the pin");
      } catch (error) {
        errors.push(manifest + ": " + source + ": " + error.message);
      }
    }
  }
  return errors;
}

export function main(args = process.argv.slice(2), root = process.cwd()) {
  if (args.some(arg => arg !== "--pins-only")) {
    console.error("Usage: node scripts/check-source-crosswalk.mjs [--pins-only]");
    return 2;
  }
  const errors = checkPins(root);
  if (errors.length) {
    for (const error of errors) console.error(error);
    return 1;
  }
  console.log("ARC-13 source pins match.");
  if (args.includes("--pins-only")) return 0;
  // Reuse the CI contract, including its historical Git objects and workflow checks.
  const result = spawnSync(process.execPath, ["--test", "tests/ci/test-impact-selector.test.mjs"],
    { cwd: root, stdio: "inherit" });
  if (result.error) console.error(result.error.message);
  return result.status ?? 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = main();
