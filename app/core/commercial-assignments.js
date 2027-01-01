"use strict";

const { digestJson } = require("../tools/v5-publication-preflight.js");
const { readRawPublished } = require("./published-configuration.js");
const SCHEMA = "CommercialAssignments 1.0";
const CAPABILITIES = Object.freeze(["commercial.negotiation.read", "commercial.negotiation.write", "commercial.sale.confirm"]);
const id = value => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value);
const instant = value => typeof value === "string" && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString() === value;

function validAssignments(rows) {
  if (!Array.isArray(rows) || rows.length > 500) return false;
  const keys = new Set();
  for (const row of rows) {
    if (!row || !id(row.identityId) || !id(row.campaignId) || typeof row.active !== "boolean"
      || !(row.expiresAt === null || instant(row.expiresAt)) || !Array.isArray(row.capabilities)
      || !row.capabilities.length || new Set(row.capabilities).size !== row.capabilities.length
      || row.capabilities.some(capability => !CAPABILITIES.includes(capability))) return false;
    const key = JSON.stringify([row.identityId, row.campaignId]);
    if (keys.has(key)) return false;
    keys.add(key);
  }
  return true;
}

function validRecord(value) {
  return value?.schemaVersion === SCHEMA && Number.isSafeInteger(value.revision) && value.revision > 0
    && validAssignments(value.assignments) && Array.isArray(value.events) && value.events.length === value.revision
    && value.events.every((event, index) => event?.revision === index + 1 && id(event.actorId)
      && instant(event.at) && validAssignments(event.assignments))
    && digestJson(value.events.at(-1).assignments) === digestJson(value.assignments);
}

async function readAssignments(store) {
  const raw = await readRawPublished(store);
  if (raw.kind === "missing") return { kind: "missing", revision: 0, assignments: [] };
  if (raw.kind !== "stored" || !validRecord(raw.value)) return { kind: "invalid" };
  return { kind: "valid", value: raw.value, etag: raw.etag, revision: raw.value.revision,
    assignments: raw.value.assignments };
}

// The caller must authorize administration and supply the verified actor ID.
async function saveAssignments({ store, expectedRevision, assignments, actorId, at }) {
  const fail = (code, status = 422) => ({ ok: false, code, status });
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || !validAssignments(assignments)
    || !id(actorId) || !instant(at)) return fail("invalid_assignment_request");
  let current;
  try { current = await readAssignments(store); }
  catch { return fail("assignment_read_unavailable", 503); }
  if (current.kind === "invalid") return fail("stored_assignments_invalid", 409);
  if (current.revision !== expectedRevision) return fail("revision_conflict", 409);
  const revision = expectedRevision + 1;
  if (!Number.isSafeInteger(revision)) return fail("revision_overflow", 409);
  // Store only the authorized fields, even if the caller supplied extras.
  const clean = assignments.map(({ identityId, campaignId, active, expiresAt, capabilities }) =>
    ({ identityId, campaignId, active, expiresAt, capabilities: [...capabilities] }));
  const value = { schemaVersion: SCHEMA, revision, assignments: clean,
    events: [...(current.value?.events || []), { revision, actorId, at, assignments: clean }] };
  let write;
  try { write = await store.setJSON("published", value, current.kind === "valid"
    ? { onlyIfMatch: current.etag } : { onlyIfNew: true }); }
  catch { return fail("assignment_outcome_unknown", 503); }
  if (write?.modified !== true) return fail("source_etag_conflict", 409);
  if (typeof write.etag !== "string" || !write.etag) return fail("write_etag_missing", 502);
  let readback;
  try { readback = await readAssignments(store); }
  catch { return fail("assignment_outcome_unknown", 503); }
  if (readback.kind !== "valid" || readback.etag !== write.etag
    || digestJson(readback.value) !== digestJson(value)) return fail("assignment_readback_conflict", 409);
  return { ok: true, value: readback.value };
}

module.exports = Object.freeze({ SCHEMA, CAPABILITIES, validAssignments, readAssignments, saveAssignments });
