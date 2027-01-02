"use strict";

const { readRawPublished } = require("./published-configuration.js");
const { digestJson } = require("../tools/v5-publication-preflight.js");
const commercial = require("./commercial-contract.js");
const productCatalog = require("../data/catalog-data.js");
const physicalScene = require("../data/scene-data.js");
const sceneBindings = require("./campaign-scene-bindings.js");
const { readCampaignPublication } = require("./campaign-publication.js");
const SCHEMA = "CommercialResources 1.0";
const kinds = ["clients", "sellers", "policies", "templates"];
const id = value => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value);
const rev = value => Number.isSafeInteger(value) && value > 0;
const money = value => Number.isSafeInteger(value) && value >= 0;
const bps = value => Number.isSafeInteger(value) && value >= 0 && value <= 10000;
const text = value => typeof value === "string" && value.trim().length > 0 && value.length <= 8192;
const instant = value => typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const keys = (value, allowed) => record(value) && Object.keys(value).every(key => allowed.includes(key));
const ids = value => Array.isArray(value) && value.every(id) && new Set(value).size === value.length;
const same = (a, b) => digestJson(a) === digestJson(b);
const ref = row => JSON.stringify([row.id, row.revision]);
const moneyMap = value => record(value) && Object.entries(value).every(([key, amount]) => id(key) && money(amount));
const status = value => ["draft", "approved", "retired"].includes(value);

function approvalValid(row) {
  return row.status === "approved"
    ? keys(row.approval, ["actorId", "at"]) && id(row.approval.actorId) && instant(row.approval.at)
    : row.approval === null;
}

function validTemplate(row) {
  if (!keys(row, ["id", "revision", "campaignId", "status", "approval", "sections"])
    || !id(row.campaignId) || !status(row.status) || !approvalValid(row)
    || !Array.isArray(row.sections) || !row.sections.length) return false;
  const sections = new Set(), clauses = new Set();
  for (const section of row.sections) {
    if (!keys(section, ["id", "title", "clauses"]) || !id(section.id) || sections.has(section.id)
      || !text(section.title) || !Array.isArray(section.clauses)) return false;
    sections.add(section.id);
    for (const clause of section.clauses) {
      if (!keys(clause, ["id", "text", "when"]) || !id(clause.id) || clauses.has(clause.id) || !text(clause.text)) return false;
      clauses.add(clause.id);
      const stripped = clause.text.replace(/\{\{(clientName|campaignId|totalBRL)\}\}/g, "");
      if (stripped.includes("{{") || stripped.includes("}}")) return false;
      if (clause.when !== null && clause.when !== undefined
        && (!keys(clause.when, ["kind", "id", "present"]) || !["module", "service"].includes(clause.when.kind)
          || !id(clause.when.id) || typeof clause.when.present !== "boolean")) return false;
    }
  }
  return true;
}

// Approval uses the server-read campaign publication and the reviewed physical
// scene mapping. Historical reads deliberately retain their original validation.
function validTemplateConditionReferences(row, catalog) {
  const conditions = row.sections.flatMap(section => section.clauses.map(clause => clause.when).filter(Boolean));
  if (!conditions.length) return true;
  if (!catalog || !Array.isArray(catalog.bindings) || !Array.isArray(catalog.collections)) return false;
  const modules = new Set(), services = new Set();
  const knownModules = new Set(productCatalog.modules.map(module => module.entityId));
  const sceneModules = new Set(physicalScene.entities.filter(entity => entity.kind === "module").map(entity => entity.id));
  for (const binding of catalog.bindings) {
    if (binding.campaignId !== row.campaignId) continue;
    const collection = catalog.collections.find(item => item.id === binding.collectionId
      && item.revision === binding.collectionRevision);
    if (!collection || !Array.isArray(collection.modules)) continue;
    const scene = sceneBindings.resolve(collection.id, collection.revision, collection.sceneId, collection.sceneVersion);
    if (!scene || scene.sceneId !== physicalScene.id || scene.manifestVersion !== physicalScene.manifestVersion) continue;
    for (const module of collection.modules) {
      if (knownModules.has(module.id) && sceneModules.has(module.id)) modules.add(module.id);
    }
    for (const service of productCatalog.services) services.add(service.id);
    for (const entity of physicalScene.entities) if (entity.kind === "lighting") services.add(entity.id);
  }
  return conditions.every(condition => (condition.kind === "module" ? modules : services).has(condition.id));
}

function validPolicy(row) {
  if (!keys(row, ["id", "revision", "campaignId", "collectionId", "collectionRevision", "status", "approval",
    "discount", "cost", "commission", "bonus"]) || !id(row.campaignId) || !id(row.collectionId)
    || !rev(row.collectionRevision) || !status(row.status) || !approvalValid(row)) return false;
  if (!keys(row.discount, ["basis", "maxBps"]) || row.discount.basis !== "configuration-total" || !bps(row.discount.maxBps)) return false;
  if (!keys(row.cost, ["basis", "moduleCents", "globalCents"]) || row.cost.basis !== "module-and-global"
    || !moneyMap(row.cost.moduleCents) || !record(row.cost.globalCents)
    || !Object.entries(row.cost.globalCents).every(([scope, amounts]) => id(scope) && moneyMap(amounts))) return false;
  if (!keys(row.commission, ["basis", "bps"]) || !["gross-sale", "net-sale"].includes(row.commission.basis)
    || !bps(row.commission.bps)) return false;
  if (!record(row.bonus) || !["fixed", "gross-sale", "net-sale"].includes(row.bonus.basis)) return false;
  return row.bonus.basis === "fixed"
    ? keys(row.bonus, ["basis", "cents"]) && money(row.bonus.cents)
    : keys(row.bonus, ["basis", "bps"]) && bps(row.bonus.bps);
}

function validResources(resources) {
  if (!keys(resources, kinds) || kinds.some(kind => !Array.isArray(resources[kind]))) return false;
  for (const kind of kinds) {
    const versions = new Map();
    for (const row of resources[kind]) {
      if (!record(row) || !id(row.id) || !rev(row.revision)) return false;
      if (!versions.has(row.id)) versions.set(row.id, new Map());
      const byRevision = versions.get(row.id);
      if (byRevision.has(row.revision)) return false;
      byRevision.set(row.revision, row);
      if (kind === "clients" || kind === "sellers") {
        if (!keys(row, ["id", "revision", "name", "active", "campaignIds"]) || !text(row.name)
          || typeof row.active !== "boolean" || !ids(row.campaignIds) || (row.active && !row.campaignIds.length)) return false;
      } else if (kind === "policies" ? !validPolicy(row) : !validTemplate(row)) return false;
    }
    for (const byRevision of versions.values()) {
      for (let revision = 1; revision <= byRevision.size; revision++) if (!byRevision.has(revision)) return false;
      const first = byRevision.get(1);
      if (kind === "policies" || kind === "templates") {
        for (const row of byRevision.values()) {
          if (row.campaignId !== first.campaignId || (kind === "policies"
            && (row.collectionId !== first.collectionId || row.collectionRevision !== first.collectionRevision))) return false;
        }
      }
    }
  }
  const scopes = new Set();
  for (const row of effectivePolicies(resources.policies)) {
    if (row.status !== "approved") continue;
    const scope = JSON.stringify([row.campaignId, row.collectionId, row.collectionRevision]);
    if (scopes.has(scope)) return false;
    scopes.add(scope);
  }
  return true;
}

function latest(rows) {
  const byId = new Map();
  for (const row of rows) if (!byId.has(row.id) || byId.get(row.id).revision < row.revision) byId.set(row.id, row);
  return [...byId.values()];
}

// Draft revisions do not withdraw an approved policy. A retired revision does.
function effectivePolicies(rows) {
  return latest(rows.filter(row => row.status !== "draft"));
}

function references(resources) {
  return kinds.flatMap(kind => resources[kind].map(row => ({ kind, id: row.id, revision: row.revision })));
}
function refKey(row) { return JSON.stringify([row.kind, row.id, row.revision]); }
function validRecord(value) {
  if (!keys(value, ["schemaVersion", "revision", "resources", "events"]) || value.schemaVersion !== SCHEMA
    || !rev(value.revision) || !validResources(value.resources) || !Array.isArray(value.events)
    || value.events.length !== value.revision) return false;
  const expected = new Set(references(value.resources).map(refKey)), seen = new Set();
  for (const [index, event] of value.events.entries()) {
    if (!keys(event, ["revision", "actorId", "at", "added"]) || event.revision !== index + 1
      || !id(event.actorId) || !instant(event.at) || !Array.isArray(event.added) || !event.added.length) return false;
    for (const row of event.added) {
      if (!keys(row, ["kind", "id", "revision"]) || !kinds.includes(row.kind) || !id(row.id) || !rev(row.revision)) return false;
      const key = refKey(row);
      if (!expected.has(key) || seen.has(key)) return false;
      const resource = value.resources[row.kind].find(item => item.id === row.id && item.revision === row.revision);
      if (resource.status === "approved" && (resource.approval.actorId !== event.actorId || resource.approval.at !== event.at)) return false;
      seen.add(key);
    }
  }
  return seen.size === expected.size;
}

async function readCommercialResources(store) {
  const raw = await readRawPublished(store);
  if (raw.kind === "missing") return { kind: "missing", revision: 0 };
  if (raw.kind !== "stored" || !validRecord(raw.value)) return { kind: "invalid" };
  return { kind: "valid", revision: raw.value.revision, value: raw.value, etag: raw.etag };
}

// Only an authorized server-side administrator may call this function. The
// campaign IDs must come from the validated server campaign publication.
async function saveCommercialResources({ store, expectedRevision, resources, actorId, at, campaignIds, campaignCatalog }) {
  const fail = (code, status = 422) => ({ ok: false, code, status });
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || !validResources(resources)
    || !id(actorId) || !instant(at) || !ids(campaignIds)) return fail("invalid_resources");
  let current;
  try { current = await readCommercialResources(store); } catch { return fail("resources_read_unavailable", 503); }
  if (current.kind === "invalid") return fail("stored_resources_invalid", 409);
  if (current.revision !== expectedRevision) return fail("revision_conflict", 409);
  const previous = current.value?.resources || Object.fromEntries(kinds.map(kind => [kind, []]));
  const added = [];
  for (const kind of kinds) {
    const next = new Map(resources[kind].map(row => [ref(row), row]));
    const old = new Map(previous[kind].map(row => [ref(row), row]));
    const changedIds = new Set();
    for (const [key, row] of old) if (!next.has(key) || !same(row, next.get(key))) return fail("history_conflict", 409);
    for (const [key, row] of next) {
      if (old.has(key)) continue;
      if (changedIds.has(row.id)) return fail("multiple_versions_in_one_change", 409);
      changedIds.add(row.id);
      const campaigns = kind === "clients" || kind === "sellers" ? row.campaignIds : [row.campaignId];
      if (campaigns.some(campaignId => !campaignIds.includes(campaignId))) return fail("unknown_campaign");
      if (kind === "policies" && row.commission.basis !== "net-sale") return fail("commission_basis_not_allowed");
      if (row.status === "approved" && (row.approval.actorId !== actorId || row.approval.at !== at)) return fail("approval_actor_mismatch");
      if (kind === "templates" && row.status === "approved" && !validTemplateConditionReferences(row, campaignCatalog))
        return fail("unknown_template_condition");
      added.push({ kind, id: row.id, revision: row.revision });
    }
  }
  if (!added.length) return fail("no_resource_changes", 409);
  const revision = expectedRevision + 1;
  if (!rev(revision)) return fail("revision_overflow", 409);
  const value = structuredClone({ schemaVersion: SCHEMA, revision, resources,
    events: [...(current.value?.events || []), { revision, actorId, at, added }] });
  if (!validRecord(value)) return fail("invalid_resources");
  let write;
  try { write = await store.setJSON("published", value, current.kind === "valid" ? { onlyIfMatch: current.etag } : { onlyIfNew: true }); }
  catch { return fail("resources_outcome_unknown", 503); }
  if (write?.modified !== true) return fail("source_etag_conflict", 409);
  if (typeof write.etag !== "string" || !write.etag) return fail("write_etag_missing", 502);
  let readback;
  try { readback = await readCommercialResources(store); } catch { return fail("resources_outcome_unknown", 503); }
  if (readback.kind !== "valid" || readback.etag !== write.etag || !same(value, readback.value)) return fail("resources_readback_conflict", 409);
  return { ok: true, status: 200, value: readback.value };
}

function resolveSeller(resources, { sellerId, campaignId }) {
  if (!validResources(resources)) return null;
  const row = latest(resources.sellers).find(item => item.id === sellerId && item.active && item.campaignIds.includes(campaignId));
  return row ? { id: row.id, name: row.name } : null;
}
function resolveClient(resources, { clientId, resource }) {
  if (!validResources(resources)) return null;
  const row = latest(resources.clients).find(item => item.id === clientId && item.active && item.campaignIds.includes(resource?.campaignId));
  return row ? { id: row.id, name: row.name } : null;
}
function resolveTemplate(resources, { templateId, resource }) {
  if (!validResources(resources)) return null;
  // A draft must not withdraw the last approved text. Retirement does.
  const row = latest(resources.templates.filter(item => item.status !== "draft"))
    .find(item => item.id === templateId && item.campaignId === resource?.campaignId && item.status === "approved");
  return row ? structuredClone({ id: row.id, revision: row.revision, status: row.status, sections: row.sections }) : null;
}
function resolvePolicy(resources, { resource, negotiation }) {
  if (!validResources(resources) || !commercial.validConfigurationSnapshot(negotiation?.configuration)) return null;
  const config = negotiation.configuration, c = config.context;
  if (c.campaignId !== resource?.campaignId) return null;
  const rows = effectivePolicies(resources.policies).filter(item => item.status === "approved" && item.campaignId === c.campaignId
    && item.collectionId === c.collectionId && item.collectionRevision === c.collectionRevision);
  if (rows.length !== 1) return null;
  const row = rows[0], costs = [];
  if (row.commission.basis !== "net-sale") return null;
  for (const module of config.modules) {
    if (!Object.hasOwn(row.cost.moduleCents, module.id)) return null;
    costs.push(row.cost.moduleCents[module.id]);
  }
  for (const item of config.globalItems) {
    if (!Object.hasOwn(row.cost.globalCents, item.scope) || !Object.hasOwn(row.cost.globalCents[item.scope], item.id)) return null;
    costs.push(row.cost.globalCents[item.scope][item.id]);
  }
  const cents = costs.reduce((a, b) => a + b, 0);
  if (!money(cents)) return null;
  return { id: row.id, revision: row.revision, status: "approved", discount: structuredClone(row.discount),
    cost: { basis: "configuration", cents }, commission: structuredClone(row.commission), bonus: structuredClone(row.bonus) };
}

function createCommercialResourceResolvers(store, campaignStore) {
  const load = async () => {
    const result = await readCommercialResources(store);
    return result.kind === "valid" ? result.value.resources : null;
  };
  return Object.freeze({
    resolveSeller: async args => resolveSeller(await load(), args),
    resolveClient: async args => resolveClient(await load(), args),
    resolvePolicy: async args => resolvePolicy(await load(), args),
    // This resolver is used for new issuance. Existing contract documents are
    // read from their immutable snapshots and never re-resolved here.
    resolveTemplate: async args => {
      const template = resolveTemplate(await load(), args);
      if (!template) return null;
      const scoped = { ...template, campaignId: args.resource.campaignId };
      if (validTemplateConditionReferences(scoped, null)) return template;
      if (!campaignStore) return null;
      const publication = await readCampaignPublication(campaignStore);
      return publication.kind === "valid" && validTemplateConditionReferences(scoped, publication.value.catalog)
        ? template : null;
    }
  });
}

module.exports = Object.freeze({ SCHEMA, validResources, readCommercialResources, saveCommercialResources,
  resolveSeller, resolveClient, resolvePolicy, resolveTemplate, createCommercialResourceResolvers });
