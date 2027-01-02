import { hasCapability, identityRoles } from "./identity-policy.mjs";
import assignments from "../../app/core/commercial-assignments.js";
import domain from "../../app/core/commercial-contract.js";
import persistence from "../../app/core/commercial-store.js";
import preflight from "../../app/tools/v5-publication-preflight.js";
import { randomUUID, createHash } from "node:crypto";

const id = value => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value);
const failure = (code, status) => ({ ok: false, code, status });
const actions = new Set(["create", "read", "list", "revise", "issue", "reopen", "confirm"]);

function projectConfiguration(value) {
  const c = value.context, s = value.state;
  return {
    schemaVersion: value.schemaVersion, digest: value.digest,
    context: { campaignId: c.campaignId, campaignRevision: c.campaignRevision, collectionId: c.collectionId,
      collectionRevision: c.collectionRevision, sceneId: c.sceneId, sceneVersion: c.sceneVersion,
      priceBookRevision: c.priceBookRevision, administrationRevision: c.administrationRevision ?? null,
      roomId: c.roomId, unitId: c.unitId, date: c.date, campaignStatus: c.campaignStatus },
    state: { schemaVersion: s.schemaVersion, visibilityByEntity: { ...s.visibilityByEntity },
      globalSelections: { finishId: s.globalSelections.finishId, handleId: s.globalSelections.handleId,
        stonePackageId: s.globalSelections.stonePackageId, serviceIds: [...s.globalSelections.serviceIds] },
      localSelections: { finishByEntityId: { ...s.localSelections.finishByEntityId } } },
    modules: value.modules.map(m => ({ id: m.id, revision: m.revision, priceKind: m.priceKind,
      baseCents: m.baseCents, finishCents: m.finishCents, handleCents: m.handleCents,
      localCents: m.localCents, totalCents: m.totalCents })),
    globalItems: value.globalItems.map(item => ({ id: item.id, scope: item.scope, cents: item.cents })),
    globalCents: value.globalCents, totalCents: value.totalCents
  };
}

function projectDocument(document) {
  return { id: document.id, revision: document.revision, sections: document.sections.map(section => ({
    id: section.id, title: section.title, clauses: section.clauses.map(clause => ({ id: clause.id, text: clause.text }))
  })) };
}

// A new calendar day alone does not invalidate an otherwise identical quote.
// Revisions, effective status, selections and all amounts must still match.
function configurationSourceDigest(snapshot) {
  const { digest, context, ...body } = snapshot;
  return preflight.digestJson({ ...body, context: { ...context, date: null } });
}

// All inputs except user and dependencies are untrusted selectors. The caller
// supplies a verified Identity user. Never pass a request body as a user.
export function createCommercialService({
  negotiationStore, assignmentStore, resolveConfiguration, resolveClient, resolveSeller,
  resolvePolicy, resolveTemplate, clock = () => new Date().toISOString(), makeId = () => randomUUID()
}) {
  for (const dependency of [resolveConfiguration, resolveClient, resolveSeller, resolvePolicy, resolveTemplate, clock, makeId]) {
    if (typeof dependency !== "function") throw new TypeError("Commercial service dependency required.");
  }
  if (!negotiationStore || !assignmentStore) throw new TypeError("Commercial stores required.");

  function project(value, user, grants, at) {
    const resource = { campaignId: value.campaignId, ownerSellerId: value.ownerSellerId };
    const can = capability => hasCapability({ user, capability, resource, sellerAssignments: grants, now: Date.parse(at) });
    if (!can("commercial.negotiation.read")) {
      return { id: value.id, revision: value.revision, state: value.state,
        currentContractId: value.currentContractId, saleId: value.sale?.id || null };
    }
    const financialAccess = hasCapability({ user, capability: "commercial.financial.manage" });
    return {
      id: value.id, revision: value.revision, ownerSellerId: value.ownerSellerId,
      campaignId: value.campaignId, client: { id: value.client.id, name: value.client.name }, state: value.state,
      configuration: projectConfiguration(value.configuration),
      currentContractId: value.currentContractId,
      contracts: value.contracts.map(contract => ({
        id: contract.id, issuedAt: contract.issuedAt, negotiationRevision: contract.negotiationRevision,
        client: { id: contract.client.id, name: contract.client.name },
        configuration: projectConfiguration(contract.configuration), document: projectDocument(contract.document),
        financial: {
          grossCents: contract.financial.grossCents, discountBps: contract.financial.discountBps,
          discountCents: contract.financial.discountCents, netCents: contract.financial.netCents,
          ...(financialAccess ? { policyId: contract.financial.policy.id, policyRevision: contract.financial.policy.revision,
            costCents: contract.financial.costCents, commissionCents: contract.financial.commissionCents,
            bonusCents: contract.financial.bonusCents } : {})
        }
      })),
      sale: value.sale ? { id: value.sale.id, contractId: value.sale.contractId, confirmedAt: value.sale.confirmedAt } : null,
      events: value.events.map(event => ({ type: event.type, revision: event.revision, at: event.at, ...(identityRoles(user).has("admin") ? { actorId: event.actorId } : {}) }))
    };
  }

  async function execute({ action, user, input = {} }) {
    if (!user?.id || !id(user.id)) return failure("unauthorized", 401);
    if (!actions.has(action)) return failure("unsupported_action", 422);
    const roles = identityRoles(user);
    if (!roles.has("admin") && !roles.has("seller")) return failure("forbidden", 403);
    const at = clock(), now = Date.parse(at);
    if (!Number.isFinite(now)) return failure("clock_unavailable", 503);
    let grants;
    try {
      const result = await assignments.readAssignments(assignmentStore);
      if (result.kind === "invalid") return failure("assignments_unavailable", 503);
      grants = result.assignments;
    } catch { return failure("assignments_unavailable", 503); }
    const can = (capability, resource) => hasCapability({ user, capability, resource, sellerAssignments: grants, now });
    const capability = ["read", "list"].includes(action) ? "commercial.negotiation.read"
      : action === "confirm" ? "commercial.sale.confirm" : "commercial.negotiation.write";
    try {
      let value, expectedRevision;
      if (action === "list") {
        if (Object.keys(input).some(key => !["campaignId", "clientId", "state", "contractId", "saleId", "after"].includes(key))
          || (input.campaignId && !id(input.campaignId)) || (input.clientId && !id(input.clientId))
          || (input.contractId !== undefined && !id(input.contractId)) || (input.saleId !== undefined && !id(input.saleId)) || (input.after !== undefined && !id(input.after))
          || (input.state && !["draft", "issued", "sold"].includes(input.state))) return failure("invalid_filter", 422);
        if (!roles.has("admin") && !grants.some(grant => can(capability, { campaignId: grant.campaignId, ownerSellerId: user.id }))) {
          return failure("forbidden", 403);
        }
        const rows = [];
        try {
          for await (const row of persistence.iterateNegotiations(negotiationStore, { after: input.after ?? null })) {
            if (!can(capability, { campaignId: row.campaignId, ownerSellerId: row.ownerSellerId })
              || (input.campaignId && row.campaignId !== input.campaignId) || (input.clientId && row.client.id !== input.clientId)
              || (input.state && row.state !== input.state)
              || (input.contractId && !row.contracts.some(contract => contract.id === input.contractId))
              || (input.saleId && row.sale?.id !== input.saleId)) continue;
            rows.push(row);
            if (rows.length > 50) break;
          }
        } catch { return failure("negotiation_listing_unavailable", 503); }
        const nextAfter = rows.length > 50 ? rows[49].id : null;
        return { ok: true, status: 200, data: { nextAfter, negotiations: rows.slice(0, 50).map(row => ({ id: row.id, revision: row.revision,
          campaignId: row.campaignId, client: { id: row.client.id, name: row.client.name }, state: row.state,
          contracts: row.contracts.map(contract => ({ id: contract.id, issuedAt: contract.issuedAt })),
          saleId: row.sale?.id || null })) } };
      }
      if (action === "create") {
        if (input.creationKey !== undefined && !id(input.creationKey)) return failure("invalid_creation_key", 422);
        const campaignId = input.selection?.campaignId;
        const ownerSellerId = roles.has("admin") ? input.ownerSellerId : user.id;
        const resource = { campaignId, ownerSellerId };
        if (!id(campaignId) || !id(ownerSellerId) || !can(capability, resource)) return failure("forbidden", 403);
        const seller = await resolveSeller({ sellerId: ownerSellerId, campaignId });
        if (!seller || seller.id !== ownerSellerId) return failure("seller_unavailable", 422);
        const resolved = await resolveConfiguration({ selection: input.selection, user, at });
        if (!resolved?.context?.ok || resolved.context.campaignId !== campaignId) return failure("configuration_unavailable", 422);
        const configuration = domain.captureConfiguration(resolved.context, resolved.state, resolved.estimate);
        const client = await resolveClient({ clientId: input.clientId, resource, user });
        if (!client || client.id !== input.clientId) return failure("client_unavailable", 422);
        const negotiationId = input.creationKey === undefined ? makeId("negotiation")
          : "neg-" + createHash("sha256").update(JSON.stringify([user.id, input.creationKey])).digest("hex");
        value = domain.createNegotiation({ id: negotiationId, sellerId: ownerSellerId,
          client, configuration, actorId: user.id, at });
        expectedRevision = 0;
      } else {
        if (!id(input.negotiationId)) return failure("negotiation_unavailable", 404);
        const current = await persistence.readNegotiation(negotiationStore, input.negotiationId);
        if (current.kind !== "valid") return failure("negotiation_unavailable", 404);
        value = current.value;
        // Authorization is based on persisted ownership and campaign only.
        const resource = { campaignId: value.campaignId, ownerSellerId: value.ownerSellerId };
        if (!can(capability, resource)) return failure("negotiation_unavailable", 404);
        if (action === "read") return { ok: true, status: 200, data: project(value, user, grants, at) };
        expectedRevision = input.expectedRevision;
        const common = { expectedRevision, actorId: user.id, at };
        if (action === "revise") {
          const resolved = await resolveConfiguration({ selection: input.selection, user, at });
          if (!resolved?.context?.ok || resolved.context.campaignId !== value.campaignId) return failure("configuration_unavailable", 422);
          const configuration = domain.captureConfiguration(resolved.context, resolved.state, resolved.estimate);
          const client = await resolveClient({ clientId: input.clientId, resource, user });
          if (!client || client.id !== input.clientId) return failure("client_unavailable", 422);
          value = domain.reviseNegotiation(value, { ...common, client, configuration });
        } else if (action === "issue") {
          if (value.state !== "draft") return failure("contract_not_issuable", 409);
          if (expectedRevision !== value.revision) return failure("revision_conflict", 409);
          const { campaignId, roomId, unitId, collectionId, collectionRevision } = value.configuration.context;
          // Resolve only the persisted selectors and state. A client-supplied
          // selection or total must never influence an existing draft's issue.
          const resolved = await resolveConfiguration({ selection: {
            campaignId, roomId, unitId, collectionId, collectionRevision, state: value.configuration.state
          }, user, at });
          if (!resolved?.context?.ok || resolved.context.campaignId !== campaignId) {
            return failure("configuration_stale", 409);
          }
          let currentConfiguration;
          try { currentConfiguration = domain.captureConfiguration(resolved.context, resolved.state, resolved.estimate); }
          catch (error) {
            if (error instanceof domain.CommercialError) return failure("configuration_stale", 409);
            throw error;
          }
          if (configurationSourceDigest(currentConfiguration) !== configurationSourceDigest(value.configuration)) {
            return failure("configuration_stale", 409);
          }
          const policy = await resolvePolicy({ resource, negotiation: value, user, at });
          const template = await resolveTemplate({ templateId: input.templateId, resource, user, at });
          if (!template || template.id !== input.templateId) return failure("template_unavailable", 422);
          value = domain.issueContract(value, { ...common, contractId: makeId("contract"), policy,
            discountBps: input.discountBps, template });
        } else if (action === "reopen") value = domain.reopenNegotiation(value, common);
        else if (action === "confirm") {
          value = domain.confirmSale(value, { ...common, contractId: input.contractId, idempotencyKey: input.idempotencyKey,
            saleId: value.sale?.id || makeId("sale") });
          if (current.value.state === "sold") {
            return { ok: true, status: 200, data: project(value, user, grants, at) };
          }
        }
      }
      // Recheck after potentially slow resolution and immediately before the
      // conditional write. Assignment and negotiation stores are independent;
      // their provider cannot make revocation and this write one transaction.
      const refreshed = await assignments.readAssignments(assignmentStore);
      if (refreshed.kind === "invalid") return failure("assignments_unavailable", 503);
      grants = refreshed.assignments;
      const resource = { campaignId: value.campaignId, ownerSellerId: value.ownerSellerId };
      if (!hasCapability({ user, capability, resource, sellerAssignments: grants, now: Date.parse(clock()) })) {
        return failure("negotiation_unavailable", 404);
      }
      const saved = await persistence.saveNegotiation({ store: negotiationStore, expectedRevision, negotiation: value });
      if (!saved.ok) {
        // An identical creation may have committed before its response was lost.
        if (action === "create" && input.creationKey !== undefined
          && ["revision_conflict", "source_etag_conflict", "readback_etag_conflict"].includes(saved.code)) {
          const latest = await persistence.readNegotiation(negotiationStore, value.id);
          if (latest.kind === "valid" && can(capability, latest.value) && latest.value.revision === 1
            && latest.value.ownerSellerId === value.ownerSellerId && latest.value.campaignId === value.campaignId
            && latest.value.client.id === value.client.id
            && configurationSourceDigest(latest.value.configuration) === configurationSourceDigest(value.configuration)) {
            return { ok: true, status: 200, data: project(latest.value, user, grants, at) };
          }
        }
        // An identical confirmation racing another request may already have
        // committed. Re-read and recognize only the same idempotent operation.
        if (action === "confirm" && ["revision_conflict", "source_etag_conflict", "readback_etag_conflict"].includes(saved.code)) {
          const latest = await persistence.readNegotiation(negotiationStore, value.id);
          if (latest.kind === "valid" && can(capability, latest.value) && latest.value.state === "sold"
            && latest.value.sale.contractId === input.contractId && latest.value.sale.idempotencyKey === input.idempotencyKey) {
            return { ok: true, status: 200, data: project(latest.value, user, grants, at) };
          }
        }
        return failure(saved.code, saved.status);
      }
      return { ok: true, status: 200, data: project(saved.value, user, grants, at) };
    } catch (error) {
      if (error instanceof domain.CommercialError) {
        return failure(error.code, ["revision_conflict", "sale_already_confirmed", "contract_not_current",
          "negotiation_not_draft", "contract_not_issuable", "negotiation_not_reopenable"].includes(error.code) ? 409 : 422);
      }
      return failure("commercial_dependency_unavailable", 503);
    }
  }
  return Object.freeze({ execute });
}
