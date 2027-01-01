import test from "node:test";
import assert from "node:assert/strict";
import { recoverConfigurationDraft as recover } from "../app/admin/configuration-draft-recovery.mjs";

const base = () => ({ schemaVersion: "v5", revision: 4, stages: [
  { id: "a", label: "A", enabled: true }, { id: "b", label: "B", enabled: true }
], pricing: { value: 10 }, flags: [1, 2] });

test("merges independent edits into a local candidate at the current revision", () => {
  const b = base(), l = structuredClone(b), r = structuredClone(b);
  l.stages[0].label = "Local"; r.stages[1].enabled = false; r.revision++;
  const result = recover(b, l, r);
  assert.equal(result.ok, true);
  assert.equal(result.candidate.stages[0].label, "Local");
  assert.equal(result.candidate.stages[1].enabled, false);
  assert.equal(result.candidate.revision, 5);
  result.candidate.stages[0].label = "Changed";
  assert.equal(l.stages[0].label, "Local");
  assert.equal(r.stages[0].label, "A");
  assert.equal(b.stages[1].enabled, true);
});

test("overlapping edits, concurrent ordering and unkeyed arrays require manual review", () => {
  for (const edit of [
    (l, r) => { l.stages[0].label = "L"; r.stages[0].label = "R"; },
    (l, r) => { l.stages.reverse(); r.stages[0].label = "R"; },
    (l, r) => { l.flags.push(3); r.flags.push(4); },
    (l, r) => { l.stages.pop(); r.stages[1].label = "R"; },
  ]) {
    const b = base(), l = structuredClone(b), r = structuredClone(b);
    r.revision++; edit(l, r);
    const result = recover(b, l, r);
    assert.equal(result.ok, false);
    assert.ok(result.conflicts.length);
    assert.equal(result.candidate, undefined);
  }
});

test("rejects incompatible schema and non-advancing or invalid revisions", () => {
  for (const change of [{ schemaVersion: "v6", revision: 5 }, { revision: 4 }, { revision: NaN }]) {
    const b = base(), r = { ...structuredClone(b), ...change };
    assert.deepEqual(recover(b, b, r), { ok: false, conflicts: ["revision"] });
  }
  const b = base(), r = { ...b, revision: 5 };
  assert.equal(recover(b, { ...b, revision: 3 }, r).ok, false);
});

test("identical concurrent edits and one-sided structural changes are preserved", () => {
  const b = base(), l = structuredClone(b), r = structuredClone(b);
  l.pricing.value = r.pricing.value = 12; l.stages.reverse(); r.revision++;
  const result = recover(b, l, r);
  assert.equal(result.ok, true);
  assert.deepEqual(result.candidate.stages.map(x => x.id), ["b", "a"]);
  assert.equal(result.candidate.pricing.value, 12);
});
