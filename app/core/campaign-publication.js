"use strict";

const { readRawPublished } = require("./published-configuration.js");
const { digestJson } = require("../tools/v5-publication-preflight.js");
const campaign = require("./campaign-contract.js");
const { disclosuresRequiringReview } = require("./campaign-disclosure-review.js");

const SCHEMA = "CampaignPublication 1.0";
const fail = (code, status = 422) => ({ ok: false, code, status });
const same = (a, b) => digestJson(a) === digestJson(b);
const bookKey = book => JSON.stringify([book.campaignId, book.collectionId, book.collectionRevision, book.revision]);
const collectionKey = collection => JSON.stringify([collection.id, collection.revision]);

// A bound collection must have an explicit rule and base amount for each
// module. Runtime resolution already rejects missing prices, but accepting
// such a publication leaves its advertised workspace unusable.
function hasBoundPriceCoverage(catalog) {
  const collections = new Map(catalog.collections.map(row => [collectionKey(row), row]));
  const books = new Map(catalog.priceBooks.map(row => [bookKey(row), row]));
  return catalog.bindings.every(binding => {
    const collection = collections.get(JSON.stringify([binding.collectionId, binding.collectionRevision]));
    const book = books.get(JSON.stringify([binding.campaignId, binding.collectionId,
      binding.collectionRevision, binding.priceBookRevision]));
    return collection && book && collection.modules.every(module => {
      const rule = Object.hasOwn(book.moduleRules, module.id) ? book.moduleRules[module.id] : null;
      const amount = Object.hasOwn(book.pricing.roles.itemBase, module.priceKey)
        ? book.pricing.roles.itemBase[module.priceKey] : null;
      return rule?.moduleRevision === module.revision && amount?.type === "amount";
    });
  });
}

// Previously published versions are immutable. A campaign can change only
// through a new revision; its original period and change history survive.
function preservesHistory(previous, candidate) {
  for (const old of previous.campaigns) {
    const next = candidate.campaigns.find(row => row.id === old.id);
    if (!next || !same(old.originalPeriod, next.originalPeriod)
      || next.changes.length < old.changes.length
      || !same(old.changes, next.changes.slice(0, old.changes.length))) return false;
    if (same(old, next)) continue;
    if (next.revision !== old.revision + 1) return false;
  }
  for (const next of candidate.campaigns) {
    if (!previous.campaigns.some(old => old.id === next.id) && next.revision !== 1) return false;
  }
  for (const [field, getKey] of [["collections", collectionKey], ["priceBooks", bookKey]]) {
    const next = new Map(candidate[field].map(row => [getKey(row), row]));
    for (const old of previous[field]) {
      if (!next.has(getKey(old)) || !same(old, next.get(getKey(old)))) return false;
    }
  }
  return true;
}

// Older catalogs remain readable for explicit repair, without inferring an
// address or permitting their use as a new publication.
const validHistoricalCatalog = catalog => !campaign.validateCatalog(catalog, { allowLegacyDevelopmentAddress: true }).length;

function validEnvelope(value) {
  if (!value || value.schemaVersion !== SCHEMA || !Number.isSafeInteger(value.revision) || value.revision < 1
    || !Array.isArray(value.history) || value.history.length !== value.revision - 1
    || !validHistoricalCatalog(value.catalog)) return false;
  let previous = null;
  for (let i = 0; i < value.history.length; i++) {
    const row = value.history[i];
    if (!row || row.revision !== i + 1 || !validHistoricalCatalog(row.catalog)
      || (previous && !preservesHistory(previous, row.catalog))) return false;
    previous = row.catalog;
  }
  return !previous || preservesHistory(previous, value.catalog);
}

// Return a single authorized snapshot. History stays inside the stored envelope.
function selectPublicationSnapshot(value, params) {
  if ([...params.keys()].some(key => key !== "revision") || params.getAll("revision").length > 1) {
    return { ok: false, status: 400, code: "invalid_revision" };
  }
  if (!params.has("revision")) {
    return { ok: true, value: value ? { revision: value.revision, catalog: value.catalog } : { revision: 0, catalog: null } };
  }
  const raw = params.get("revision");
  const revision = Number(raw);
  if (!/^[1-9][0-9]*$/.test(raw) || !Number.isSafeInteger(revision)) {
    return { ok: false, status: 400, code: "invalid_revision" };
  }
  const snapshot = value && (revision === value.revision ? value : value.history.find(row => row.revision === revision));
  return snapshot ? { ok: true, value: { revision: snapshot.revision, catalog: snapshot.catalog } }
    : { ok: false, status: 404, code: "revision_not_found" };
}

// Store is a dedicated campaign store, never the V5 configuration store.
// Caller MUST authorize the operation server-side before invoking this API.
// Missing storage is a distinct state, and onlyIfNew/onlyIfMatch are mandatory.
async function readCampaignPublication(store) {
  const raw = await readRawPublished(store);
  if (raw.kind === "missing") return { kind: "missing" };
  if (raw.kind !== "stored" || !validEnvelope(raw.value)) return { kind: "invalid" };
  return { kind: "valid", value: raw.value, etag: raw.etag };
}

async function publishCampaignCatalog({ store, expectedRevision, catalog, disclosureApproved }) {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) return fail("revision_required");
  if (campaign.validateCatalog(catalog).length) return fail("invalid_campaign_catalog");
  if (!hasBoundPriceCoverage(catalog)) return fail("campaign_price_coverage_missing");
  let current;
  try { current = await readCampaignPublication(store); }
  catch { return fail("publication_read_unavailable", 503); }
  if (current.kind === "invalid") return fail("stored_publication_invalid", 409);
  if ((current.kind === "missing" ? 0 : current.value.revision) !== expectedRevision) return fail("revision_conflict", 409);
  if (current.kind === "valid" && !preservesHistory(current.value.catalog, catalog)) return fail("history_conflict", 409);
  if (current.kind === "missing" && catalog.campaigns.some(campaign => campaign.revision !== 1)) return fail("history_conflict", 409);
  if (disclosuresRequiringReview(current.kind === "valid" ? current.value.catalog : null, catalog).length
    && disclosureApproved !== true) return fail("disclosure_review_required", 409);
  const revision = expectedRevision + 1;
  if (!Number.isSafeInteger(revision)) return fail("revision_overflow", 409);
  const history = current.kind === "valid"
    ? [...current.value.history, { revision: current.value.revision, catalog: current.value.catalog }] : [];
  const candidate = structuredClone({ schemaVersion: SCHEMA, revision, catalog, history });
  let write;
  try {
    write = await store.setJSON("published", candidate, current.kind === "valid"
      ? { onlyIfMatch: current.etag } : { onlyIfNew: true });
  } catch {
    // The provider might have committed before losing the response. No retry.
    return fail("publication_outcome_unknown", 503);
  }
  if (write?.modified !== true) return fail("source_etag_conflict", 409);
  if (typeof write.etag !== "string" || !write.etag) return fail("write_etag_missing", 502);
  let readback;
  try { readback = await readCampaignPublication(store); }
  catch { return fail("publication_outcome_unknown", 503); }
  if (readback.kind !== "valid") return fail("readback_invalid", 502);
  if (readback.etag !== write.etag) return fail("readback_etag_conflict", 409);
  if (!same(candidate, readback.value)) return fail("readback_digest_mismatch", 502);
  return { ok: true, status: 200, code: "published_verified", value: readback.value };
}

module.exports = Object.freeze({ SCHEMA, validEnvelope, preservesHistory, selectPublicationSnapshot, readCampaignPublication, publishCampaignCatalog });
