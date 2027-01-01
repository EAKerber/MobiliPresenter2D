"use strict";

const { digestJson } = require("../tools/v5-publication-preflight.js");
const SCHEMA = "CommercialNegotiation 1.0";
const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);
const id = value => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value);
const revision = value => Number.isSafeInteger(value) && value > 0;
const money = value => Number.isSafeInteger(value) && value >= 0;
const bps = value => Number.isSafeInteger(value) && value >= 0 && value <= 10000;
const text = value => typeof value === "string" && value.trim().length > 0;
const instant = value => typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const date = value => typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value)
  && instant(value + "T00:00:00.000Z");
const clone = value => structuredClone(value);
const same = (a, b) => digestJson(a) === digestJson(b);

class CommercialError extends Error {
  constructor(code) { super(code); this.name = "CommercialError"; this.code = code; }
}
function requireValue(condition, code) { if (!condition) throw new CommercialError(code); }
function freeze(value) {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}
function sum(values) {
  const total = values.reduce((a, b) => a + b, 0);
  requireValue(values.every(money) && money(total), "invalid_amount");
  return total;
}
function percentage(amount, rate) {
  requireValue(money(amount) && bps(rate) && Number.isSafeInteger(amount * rate), "invalid_percentage");
  return Math.round(amount * rate / 10000);
}
function idList(values) {
  return Array.isArray(values) && values.every(id) && new Set(values).size === values.length;
}
function idMap(value, predicate) {
  return isRecord(value) && Object.entries(value).every(([key, item]) => id(key) && predicate(item));
}

// Call only with the server-resolved campaign, validated V5 state and
// calculateCampaignEstimate output. Never use a browser-supplied total.
function captureConfiguration(context, state, estimate) {
  requireValue(context?.ok && id(context.campaignId) && revision(context.campaignRevision)
    && id(context.collectionId) && revision(context.collectionRevision) && id(context.sceneId)
    && revision(context.sceneVersion) && revision(context.priceBookRevision) && id(context.roomId)
    && (context.unitId === null || id(context.unitId)) && date(context.date)
    && ["upcoming", "active", "ended"].includes(context.campaignStatus) && Array.isArray(context.modules), "invalid_context");
  requireValue(isRecord(state) && text(state.schemaVersion)
    && idMap(state.visibilityByEntity, value => typeof value === "boolean")
    && id(state.globalSelections?.finishId) && id(state.globalSelections?.handleId)
    && id(state.globalSelections?.stonePackageId) && idList(state.globalSelections?.serviceIds)
    && idMap(state.localSelections?.finishByEntityId, id), "invalid_configuration");
  requireValue(estimate?.status === "estimate" && money(estimate.totalCents)
    && Array.isArray(estimate.moduleEstimates) && Array.isArray(estimate.global?.items), "estimate_unavailable");
  const contextModules = new Map(context.modules.map(module => [module.id, module]));
  requireValue(contextModules.size === context.modules.length, "duplicate_module");
  const seen = new Set();
  const modules = estimate.moduleEstimates.map(({ item, estimate: row }) => {
    const module = contextModules.get(item?.entityId);
    requireValue(module?.status === "available" && revision(module.revision) && !seen.has(module.id)
      && ["base", "post_campaign"].includes(module.priceKind)
      && row?.status === "ready", "invalid_estimate_module");
    seen.add(module.id);
    const components = [row.baseCents, row.finishCents, row.handleCents, row.localCents];
    requireValue(sum(components) === row.totalCents, "estimate_mismatch");
    return { id: module.id, revision: module.revision, priceKind: module.priceKind, baseCents: row.baseCents,
      finishCents: row.finishCents, handleCents: row.handleCents, localCents: row.localCents, totalCents: row.totalCents };
  });
  const globalItems = estimate.global.items.map(row => {
    requireValue(id(row?.id) && id(row.scope) && money(row.cents), "invalid_estimate_adjustment");
    return { id: row.id, scope: row.scope, cents: row.cents };
  });
  const globalCents = sum(globalItems.map(row => row.cents));
  requireValue(globalCents === estimate.global.totalCents
    && sum([...modules.map(row => row.totalCents), globalCents]) === estimate.totalCents, "estimate_mismatch");
  const snapshot = {
    schemaVersion: "CommercialConfigurationSnapshot 1.0",
    context: { campaignId: context.campaignId, campaignRevision: context.campaignRevision,
      collectionId: context.collectionId, collectionRevision: context.collectionRevision, sceneId: context.sceneId,
      sceneVersion: context.sceneVersion, priceBookRevision: context.priceBookRevision, roomId: context.roomId, unitId: context.unitId,
      date: context.date, campaignStatus: context.campaignStatus,
      administrationRevision: context.administrationRevision ?? null },
    state: { schemaVersion: state.schemaVersion, visibilityByEntity: clone(state.visibilityByEntity),
      globalSelections: { finishId: state.globalSelections.finishId, handleId: state.globalSelections.handleId,
        stonePackageId: state.globalSelections.stonePackageId, serviceIds: [...state.globalSelections.serviceIds] },
      localSelections: { finishByEntityId: clone(state.localSelections.finishByEntityId) } },
    modules, globalItems, globalCents, totalCents: estimate.totalCents
  };
  return freeze({ ...snapshot, digest: digestJson(snapshot) });
}

function verifyDigest(snapshot) {
  if (!isRecord(snapshot) || typeof snapshot.digest !== "string") return false;
  const { digest, ...body } = snapshot;
  return digestJson(body) === digest;
}

function validConfigurationSnapshot(value) {
  try {
    if (!verifyDigest(value) || value.schemaVersion !== "CommercialConfigurationSnapshot 1.0") return false;
    const c = value.context, state = value.state;
    if (!id(c?.campaignId) || !revision(c.campaignRevision) || !id(c.collectionId) || !revision(c.collectionRevision)
      || !id(c.sceneId) || !revision(c.sceneVersion) || !revision(c.priceBookRevision) || !id(c.roomId)
      || !(c.administrationRevision == null || revision(c.administrationRevision))
      || !(c.unitId === null || id(c.unitId)) || !date(c.date)
      || !["upcoming", "active", "ended"].includes(c.campaignStatus) || !text(state?.schemaVersion)
      || !idMap(state.visibilityByEntity, item => typeof item === "boolean")
      || !id(state.globalSelections?.finishId) || !id(state.globalSelections?.handleId)
      || !id(state.globalSelections?.stonePackageId) || !idList(state.globalSelections?.serviceIds)
      || !idMap(state.localSelections?.finishByEntityId, id) || !Array.isArray(value.modules)
      || !Array.isArray(value.globalItems)) return false;
    const ids = new Set();
    for (const module of value.modules) {
      if (!id(module?.id) || ids.has(module.id) || !revision(module.revision)
        || !["base", "post_campaign"].includes(module.priceKind)
        || sum([module.baseCents, module.finishCents, module.handleCents, module.localCents]) !== module.totalCents) return false;
      ids.add(module.id);
    }
    if (value.globalItems.some(item => !id(item?.id) || !id(item.scope) || !money(item.cents))) return false;
    return sum(value.globalItems.map(item => item.cents)) === value.globalCents
      && sum([...value.modules.map(item => item.totalCents), value.globalCents]) === value.totalCents;
  } catch { return false; }
}

// The policy must be approved and selected by the server. No default rate,
// discount authority, commission basis or cost is inferred.
function calculateCommercial(configuration, policy, discountBps) {
  requireValue(validConfigurationSnapshot(configuration), "invalid_configuration_snapshot");
  requireValue(id(policy?.id) && revision(policy.revision) && policy.status === "approved"
    && policy.discount?.basis === "configuration-total" && bps(policy.discount.maxBps)
    && policy.cost?.basis === "configuration" && money(policy.cost.cents)
    && ["gross-sale", "net-sale"].includes(policy.commission?.basis) && bps(policy.commission.bps)
    && ["fixed", "gross-sale", "net-sale"].includes(policy.bonus?.basis)
    && (policy.bonus.basis === "fixed" ? money(policy.bonus.cents) : bps(policy.bonus.bps)), "invalid_financial_policy");
  requireValue(bps(discountBps) && discountBps <= policy.discount.maxBps, "discount_not_allowed");
  const grossCents = configuration.totalCents;
  const discountCents = percentage(grossCents, discountBps);
  const netCents = grossCents - discountCents;
  const basis = value => value === "gross-sale" ? grossCents : netCents;
  const commissionCents = percentage(basis(policy.commission.basis), policy.commission.bps);
  const bonusCents = policy.bonus.basis === "fixed" ? policy.bonus.cents : percentage(basis(policy.bonus.basis), policy.bonus.bps);
  return freeze({ policy: clone(policy), grossCents, discountBps, discountCents, netCents,
    costCents: policy.cost.cents, commissionCents, bonusCents });
}

function renderTemplate(template, configuration, client, financial) {
  requireValue(id(template?.id) && revision(template.revision) && template.status === "approved"
    && Array.isArray(template.sections) && template.sections.length > 0
    && id(client?.id) && text(client.name), "invalid_template");
  const modules = new Set(configuration.modules.map(row => row.id));
  // Lighting is selected through scene visibility and priced as a service,
  // while ordinary services are selected through serviceIds.
  const services = new Set([...configuration.state.globalSelections.serviceIds,
    ...(configuration.globalItems || []).filter(item => item.scope === "service").map(item => item.id)]);
  const values = { clientName: client.name, campaignId: configuration.context.campaignId,
    totalBRL: new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(financial.netCents / 100) };
  const sectionIds = new Set(), clauseIds = new Set();
  const sections = template.sections.map(section => {
    requireValue(id(section?.id) && !sectionIds.has(section.id) && text(section.title)
      && Array.isArray(section.clauses), "invalid_template");
    sectionIds.add(section.id);
    const clauses = [];
    for (const clause of section.clauses) {
      requireValue(id(clause?.id) && !clauseIds.has(clause.id) && text(clause.text), "invalid_template");
      clauseIds.add(clause.id);
      // Validate every clause, including branches not selected for this contract.
      const stripped = clause.text.replace(/\{\{[a-zA-Z][a-zA-Z0-9]*\}\}/g, "");
      requireValue(!stripped.includes("{{") && !stripped.includes("}}"), "unknown_template_variable");
      const rendered = clause.text.replace(/\{\{([a-zA-Z][a-zA-Z0-9]*)\}\}/g, (_, name) => {
        requireValue(Object.hasOwn(values, name), "unknown_template_variable");
        return values[name];
      });
      const condition = clause.when;
      if (condition !== null && condition !== undefined) {
        requireValue(["module", "service"].includes(condition.kind) && id(condition.id)
          && typeof condition.present === "boolean", "invalid_clause_condition");
        const present = (condition.kind === "module" ? modules : services).has(condition.id);
        if (present !== condition.present) continue;
      }
      clauses.push({ id: clause.id, text: rendered });
    }
    return { id: section.id, title: section.title, clauses };
  });
  return { id: template.id, revision: template.revision, sections };
}

function createNegotiation({ id: negotiationId, sellerId, client, configuration, actorId, at }) {
  requireValue(id(negotiationId) && id(sellerId) && id(client?.id) && text(client.name)
    && id(actorId) && instant(at) && validConfigurationSnapshot(configuration), "invalid_negotiation");
  return freeze({ schemaVersion: SCHEMA, id: negotiationId, revision: 1, ownerSellerId: sellerId,
    client: { id: client.id, name: client.name }, campaignId: configuration.context.campaignId,
    state: "draft", configuration: clone(configuration), contracts: [], currentContractId: null, sale: null,
    events: [{ type: "created", actorId, at, revision: 1 }] });
}

// Digest integrity alone does not establish a printable document shape.
function validDocumentSnapshot(document) {
  if (!id(document?.id) || !revision(document.revision)
    || !Array.isArray(document.sections) || !document.sections.length) return false;
  const sections = new Set(), clauses = new Set();
  for (const section of document.sections) {
    if (!id(section?.id) || sections.has(section.id) || !text(section.title)
      || !Array.isArray(section.clauses)) return false;
    sections.add(section.id);
    for (const clause of section.clauses) {
      if (!id(clause?.id) || clauses.has(clause.id) || !text(clause.text)) return false;
      clauses.add(clause.id);
    }
  }
  return true;
}

function validateNegotiation(value) {
  requireValue(value?.schemaVersion === SCHEMA && id(value.id) && revision(value.revision)
    && id(value.ownerSellerId) && id(value.client?.id) && text(value.client.name)
    && id(value.campaignId) && validConfigurationSnapshot(value.configuration)
    && value.configuration.context?.campaignId === value.campaignId
    && ["draft", "issued", "sold"].includes(value.state) && Array.isArray(value.contracts)
    && Array.isArray(value.events) && value.events.length === value.revision, "invalid_negotiation");
  const ids = new Set();
  for (const contract of value.contracts) {
    requireValue(contract?.schemaVersion === "CommercialContractSnapshot 1.0"
      && id(contract.id) && !ids.has(contract.id) && verifyDigest(contract)
      && contract.negotiationId === value.id && contract.campaignId === value.campaignId
      && contract.ownerSellerId === value.ownerSellerId && id(contract.client?.id) && text(contract.client.name)
      && validConfigurationSnapshot(contract.configuration) && contract.configuration.context.campaignId === value.campaignId
      && validDocumentSnapshot(contract.document),
      "invalid_contract_snapshot");
    const financial = calculateCommercial(contract.configuration, contract.financial?.policy, contract.financial?.discountBps);
    requireValue(same(financial, contract.financial), "invalid_contract_snapshot");
    ids.add(contract.id);
  }
  let state = null, current = null, issued = 0;
  for (const [index, event] of value.events.entries()) {
    requireValue(event?.revision === index + 1 && id(event.actorId) && instant(event.at), "invalid_event_history");
    if (index === 0 && event.type === "created") state = "draft";
    else if (state === "draft" && event.type === "revised") continue;
    else if (state === "draft" && event.type === "issued") {
      const contract = value.contracts[issued++];
      requireValue(contract?.negotiationRevision === index && contract.issuedAt === event.at, "invalid_event_history");
      state = "issued"; current = contract.id;
    } else if (state === "issued" && event.type === "reopened") { state = "draft"; current = null; }
    else if (state === "issued" && event.type === "sold") state = "sold";
    else throw new CommercialError("invalid_event_history");
  }
  requireValue(state === value.state && current === value.currentContractId && issued === value.contracts.length,
    "invalid_event_history");
  requireValue(value.state === "draft" ? value.currentContractId === null && value.sale === null
    : ids.has(value.currentContractId), "invalid_negotiation_state");
  const currentContract = value.contracts.find(contract => contract.id === value.currentContractId);
  requireValue(value.state === "sold" ? id(value.sale?.id) && id(value.sale.idempotencyKey)
    && value.sale.contractId === value.currentContractId && value.sale.contractDigest === currentContract?.digest
    && value.sale.confirmedAt === value.events.at(-1).at : value.sale === null,
    "invalid_sale_state");
  if (value.state !== "draft") requireValue(same(currentContract.configuration, value.configuration)
    && same(currentContract.client, value.client), "invalid_contract_snapshot");
  return true;
}

function transition(value, expectedRevision, actorId, at, type, patch) {
  validateNegotiation(value);
  requireValue(value.revision === expectedRevision, "revision_conflict");
  requireValue(id(actorId) && instant(at) && revision(value.revision + 1), "invalid_transition");
  const nextRevision = value.revision + 1;
  return freeze({ ...clone(value), ...patch, revision: nextRevision,
    events: [...clone(value.events), { type, actorId, at, revision: nextRevision }] });
}

function reviseNegotiation(value, { expectedRevision, actorId, at, client, configuration }) {
  requireValue(value?.state === "draft", "negotiation_not_draft");
  requireValue(id(client?.id) && text(client.name) && validConfigurationSnapshot(configuration)
    && configuration.context.campaignId === value.campaignId, "invalid_negotiation_revision");
  return transition(value, expectedRevision, actorId, at, "revised",
    { client: { id: client.id, name: client.name }, configuration: clone(configuration) });
}

function issueContract(value, { expectedRevision, actorId, at, contractId, policy, discountBps, template }) {
  requireValue(value?.state === "draft" && id(contractId)
    && !value.contracts.some(contract => contract.id === contractId), "contract_not_issuable");
  validateNegotiation(value);
  requireValue(policy?.commission?.basis === "net-sale", "invalid_financial_policy");
  const financial = calculateCommercial(value.configuration, policy, discountBps);
  const document = renderTemplate(template, value.configuration, value.client, financial);
  const body = { schemaVersion: "CommercialContractSnapshot 1.0", id: contractId, issuedAt: at,
    negotiationId: value.id, negotiationRevision: value.revision, ownerSellerId: value.ownerSellerId,
    campaignId: value.campaignId, client: clone(value.client), configuration: clone(value.configuration),
    financial: clone(financial), document };
  const contract = freeze({ ...body, digest: digestJson(body) });
  return transition(value, expectedRevision, actorId, at, "issued",
    { state: "issued", currentContractId: contractId, contracts: [...clone(value.contracts), contract] });
}

function reopenNegotiation(value, { expectedRevision, actorId, at }) {
  requireValue(value?.state === "issued", "negotiation_not_reopenable");
  return transition(value, expectedRevision, actorId, at, "reopened", { state: "draft", currentContractId: null });
}

function confirmSale(value, { expectedRevision, actorId, at, contractId, saleId, idempotencyKey }) {
  validateNegotiation(value);
  requireValue(id(saleId) && id(idempotencyKey) && id(contractId) && id(actorId) && instant(at), "invalid_sale");
  if (value.state === "sold") {
    requireValue(value.sale.idempotencyKey === idempotencyKey && value.sale.contractId === contractId
      && value.sale.id === saleId, "sale_already_confirmed");
    return value;
  }
  requireValue(value.state === "issued" && value.currentContractId === contractId, "contract_not_current");
  const contract = value.contracts.find(row => row.id === contractId);
  requireValue(contract && verifyDigest(contract), "invalid_contract_snapshot");
  const sale = freeze({ id: saleId, idempotencyKey, contractId, contractDigest: contract.digest, confirmedAt: at });
  return transition(value, expectedRevision, actorId, at, "sold", { state: "sold", sale });
}

// Internal/private only. The authorized server boundary must derive actor,
// seller scope, financial policy, prices and idempotency key before calling.
module.exports = Object.freeze({ SCHEMA, CommercialError, captureConfiguration, verifyDigest, validConfigurationSnapshot,
  calculateCommercial, renderTemplate, createNegotiation, validateNegotiation, reviseNegotiation,
  issueContract, reopenNegotiation, confirmSale });
