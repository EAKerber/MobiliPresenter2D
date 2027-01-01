import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";
import { checkPins, pinManifests } from "../scripts/check-source-crosswalk.mjs";

test("reports source drift without changing manifests and accepts CRLF", t => {
  const root = mkdtempSync(join(tmpdir(), "m2d-pins-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const hash = createHash("sha256").update("one\ntwo\n").digest("hex");
  mkdirSync(join(root, "app"), { recursive: true });
  writeFileSync(join(root, "app/sample.js"), "one\r\ntwo\r\n");
  for (const name of pinManifests) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), JSON.stringify({ sourcePins: { "app/sample.js": hash } }));
  }
  assert.deepEqual(checkPins(root), []);
  const before = readFileSync(join(root, pinManifests[0]), "utf8");
  writeFileSync(join(root, "app/sample.js"), "changed\n");
  assert.equal(checkPins(root).length, pinManifests.length);
  assert.equal(readFileSync(join(root, pinManifests[0]), "utf8"), before);
});

test("missing manifests and escaping paths fail closed", t => {
  const root = mkdtempSync(join(tmpdir(), "m2d-pins-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(checkPins(root).length, pinManifests.length);
  for (const name of pinManifests) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), JSON.stringify({ sourcePins: { "../outside": "bad" } }));
  }
  assert(checkPins(root).every(message => message.includes("invalid source")));
});
