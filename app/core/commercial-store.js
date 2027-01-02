"use strict";

const domain = require("./commercial-contract.js");
const { digestJson } = require("../tools/v5-publication-preflight.js");

const fail = (code, status = 409) => ({ ok: false, code, status });
const keyFor = id => "negotiations/" + id;
const validId = value => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value);

// Dedicated private store. The caller must authorize the actor and read/write
// scope on the server before using this boundary. Never accept a candidate
// negotiation directly from a client.
async function readNegotiation(store, id) {
  if (!validId(id)) return { kind: "invalid" };
  const entry = await store.getWithMetadata(keyFor(id), { type: "text", consistency: "strong" });
  if (entry === null) return { kind: "missing" };
  if (typeof entry?.data !== "string" || typeof entry.etag !== "string" || !entry.etag) return { kind: "invalid" };
  try {
    const value = JSON.parse(entry.data);
    domain.validateNegotiation(value);
    if (value.id !== id) return { kind: "invalid" };
    return { kind: "valid", value, etag: entry.etag };
  } catch { return { kind: "invalid" }; }
}

// Read records in stable ID order. Authorization is applied by the service
// before any cursor or summary leaves the server.
async function* iterateNegotiations(store, { after = null } = {}) {
  if (after !== null && !validId(after)) throw new Error("invalid_cursor");
  const listing = await store.list({ prefix: "negotiations/" });
  if (!Array.isArray(listing?.blobs)) throw new Error("negotiation_listing_unavailable");
  const ids = listing.blobs.map(blob => typeof blob.key === "string" && blob.key.startsWith("negotiations/")
    ? blob.key.slice("negotiations/".length) : null);
  if (ids.some(id => !validId(id)) || new Set(ids).size !== ids.length) throw new Error("negotiation_listing_invalid");
  const remaining = ids.filter(id => after === null || id > after).sort();
  for (let i = 0; i < remaining.length; i += 12) {
    const batch = await Promise.all(remaining.slice(i, i + 12).map(id => readNegotiation(store, id)));
    if (batch.some(current => current.kind !== "valid")) throw new Error("negotiation_listing_invalid");
    for (const current of batch) yield current.value;
  }
}

// Compatibility helper for internal callers that need the complete list.
async function listNegotiations(store) {
  try {
    const values = [];
    for await (const value of iterateNegotiations(store)) values.push(value);
    return { kind: "valid", values };
  } catch { return { kind: "invalid" }; }
}

function preservesHistory(previous, next) {
  if (previous.id !== next.id || previous.ownerSellerId !== next.ownerSellerId || previous.campaignId !== next.campaignId
    || next.events.length !== previous.events.length + 1 || next.contracts.length < previous.contracts.length) return false;
  const same = (a, b) => digestJson(a) === digestJson(b);
  return same(previous.events, next.events.slice(0, previous.events.length))
    && same(previous.contracts, next.contracts.slice(0, previous.contracts.length));
}

async function saveNegotiation({ store, expectedRevision, negotiation }) {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) return fail("revision_required", 422);
  try { domain.validateNegotiation(negotiation); } catch { return fail("invalid_negotiation", 422); }
  if (negotiation.revision !== expectedRevision + 1) return fail("revision_conflict");
  let current;
  try { current = await readNegotiation(store, negotiation.id); } catch { return fail("negotiation_read_unavailable", 503); }
  if (current.kind === "invalid") return fail("stored_negotiation_invalid");
  if ((current.kind === "missing" ? 0 : current.value.revision) !== expectedRevision) return fail("revision_conflict");
  if (current.kind === "valid" && !preservesHistory(current.value, negotiation)) return fail("history_conflict");
  let write;
  try {
    write = await store.setJSON(keyFor(negotiation.id), negotiation, current.kind === "valid"
      ? { onlyIfMatch: current.etag } : { onlyIfNew: true });
  } catch { return fail("negotiation_outcome_unknown", 503); }
  if (write?.modified !== true) return fail("source_etag_conflict");
  if (typeof write.etag !== "string" || !write.etag) return fail("write_etag_missing", 502);
  let readback;
  try { readback = await readNegotiation(store, negotiation.id); } catch { return fail("negotiation_outcome_unknown", 503); }
  if (readback.kind !== "valid") return fail("readback_invalid", 502);
  if (readback.etag !== write.etag) return fail("readback_etag_conflict");
  if (digestJson(readback.value) !== digestJson(negotiation)) return fail("readback_digest_mismatch", 502);
  return { ok: true, status: 200, code: "negotiation_saved", value: readback.value };
}

module.exports = Object.freeze({ readNegotiation, listNegotiations, iterateNegotiations, saveNegotiation });
