"use strict";
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const manifest = read("docs/architecture/arc13/v10-source-revalidation.json");
const errors = read("tools/arc13/error-line-revalidation.json");
const targets = read("tools/arc13/target-line-revalidation.json");
function currentId(overlay, id) {
  const record = manifest.overlays[overlay];
  if (!record) throw Error("Missing historical overlay " + overlay);
  if (!(id in record.items)) throw Error("Missing historical occurrence " + id);
  return record.items[id];
}
function sourceLine(source, baselineLine) {
  if (!errors.sourcePins[source]) return baselineLine;
  const matches = Object.entries(errors.lines[source]).filter(([, v]) => v.baselineLine === baselineLine);
  if (matches.length !== 1) throw Error("Missing or ambiguous source line " + source + ":" + baselineLine);
  return Number(matches[0][0]);
}
function targetLine(source, baselineLine) {
  const matches = targets.moves.filter(m => m[0] === source && m[1] === baselineLine);
  const lines = [...new Set(matches.map(m => m[4]))];
  if (lines.length > 1) throw Error("Ambiguous target " + source + ":" + baselineLine);
  return lines.length ? lines[0] : baselineLine;
}
module.exports = { read, currentId, sourceLine, targetLine, manifest };
