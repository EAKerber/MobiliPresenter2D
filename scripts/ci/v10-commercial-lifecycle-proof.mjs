// Synthetic storage proof. No Identity users, grants, or production stores.
import assert from "node:assert/strict";
import { validateEnvironment as validatePreview, prepareCampaigns } from "./v10-access-campaign-preview-fixture.mjs";
import { prepareFixture } from "./dom010-preview-v5-fixture.mjs";
import publication from "../../app/core/campaign-publication.js";
import resolver from "../../app/core/campaign-configuration-resolver.js";
import commercial from "../../app/core/commercial-contract.js";
import persistence from "../../app/core/commercial-store.js";
import scene from "../../app/data/scene-data.js";
import { createCommercialService } from "../../netlify/access/commercial-service.mjs";
import { TARGET } from "./v10-commercial-lifecycle-target.mjs";
export { TARGET, isCandidate } from "./v10-commercial-lifecycle-target.mjs";

export const STORE = "v10com";
export const MARKER = "M2DCommercialLifecycleProof/1";

// Call only after exact deploy validation. All mutations remain in this one
// dedicated deploy store. A failed/uncertain write is never retried.
export async function writeProof({ env, store, target = TARGET }) {
  const identity = validatePreview(env, target);
  assert.ok(store?.getWithMetadata && store?.setJSON, "LIFECYCLE_STORE_REQUIRED");
  for (const key of ["published", "negotiations/neg-alpha", "negotiations/neg-beta", "negotiations/neg-alpha-new"]) {
    assert.equal(await store.getWithMetadata(key, { type: "text", consistency: "strong" }), null, "LIFECYCLE_EXISTING_RECORD");
  }
  const at = "2027-01-15T12:00:00.000Z";
  const catalog = prepareCampaigns();
  const first = await publication.publishCampaignCatalog({ actorId: "synthetic-fixture", store, expectedRevision: 0, catalog, disclosureApproved: true });
  assert.equal(first.code, "published_verified");
  const published = prepareFixture().value;
  const state = { schemaVersion: "ViewerState2D 2.2",
    visibilityByEntity: Object.fromEntries(scene.entities.map(e => [e.id, scene.defaultConfiguration.visible.includes(e.id)])),
    globalSelections: { finishId: published.initialState.finishId, handleId: "none", stonePackageId: "stone-existing", serviceIds: [] },
    localSelections: { finishByEntityId: {} } };
  const policy = { id: "synthetic-policy", revision: 1, status: "approved", discount: { basis: "configuration-total", maxBps: 1000 },
    cost: { basis: "configuration", cents: 0 }, commission: { basis: "net-sale", bps: 500 }, bonus: { basis: "fixed", cents: 0 } };
  const template = { id: "synthetic-template", revision: 1, status: "approved", sections: [{ id: "terms", title: "Teste",
    clauses: [{ id: "text", text: "Documento sintético {{totalBRL}}" }] }] };
  async function issue(campaignCatalog, campaignId, roomId, id, contractId) {
    const result = resolver.resolveConfiguration({ campaignCatalog, published, state,
      selection: { campaignId, roomId }, at });
    assert.equal(result.ok, true, "LIFECYCLE_CONFIGURATION");
    const configuration = commercial.captureConfiguration(result.context, result.state, result.estimate);
    const draft = commercial.createNegotiation({ id, sellerId: "synthetic-seller", client: { id: "synthetic-client", name: "Cliente sintético" },
      configuration, actorId: "synthetic-actor", at });
    assert.equal((await persistence.saveNegotiation({ store, expectedRevision: 0, negotiation: draft })).ok, true);
    const issued = commercial.issueContract(draft, { expectedRevision: 1, actorId: "synthetic-actor", at, contractId,
      policy, discountBps: 500, template });
    assert.equal((await persistence.saveNegotiation({ store, expectedRevision: 1, negotiation: issued })).ok, true);
    return issued;
  }
  const alpha = await issue(catalog, "v10-synthetic-alpha", "room-0", "neg-alpha", "contract-alpha");
  const candidates = ["one", "two"].map(name => {
    const next = structuredClone(catalog);
    next.campaigns[0].name = "Campanha sintética " + name;
    next.campaigns[0].revision++;
    next.campaigns[0].changes.push({ kind: "extended", recordedAt: at, reason: "Extensão sintética",
      period: { start: "2000-01-01", end: "2100-01-31" } });
    return next;
  });
  const race = await Promise.all(candidates.map(candidate => publication.publishCampaignCatalog({ actorId: "synthetic-fixture",
    store, expectedRevision: 1, catalog: candidate, disclosureApproved: true
  })));
  assert.equal(race.filter(r => r.ok).length, 1, "LIFECYCLE_CAMPAIGN_CAS");
  assert.ok(race.some(r => ["revision_conflict", "source_etag_conflict"].includes(r.code)), "LIFECYCLE_CAMPAIGN_CONFLICT");
  const current = await publication.readCampaignPublication(store);
  assert.equal(current.value.revision, 2);
  assert.deepEqual(current.value.history[0].catalog, catalog);

  const beta = await issue(current.value.catalog, "v10-synthetic-beta", "room-1", "neg-beta", "contract-beta");
  const revised = await issue(current.value.catalog, "v10-synthetic-alpha", "room-0", "neg-alpha-new", "contract-alpha-new");
  assert.equal(alpha.configuration.context.campaignRevision, 1);
  assert.equal(revised.configuration.context.campaignRevision, 2);
  assert.deepEqual((await persistence.readNegotiation(store, "neg-alpha")).value.contracts[0], alpha.contracts[0]);
  assert.equal(resolver.resolveConfiguration({ campaignCatalog: current.value.catalog, published, state,
    selection: { campaignId: "v10-synthetic-alpha", roomId: "room-1" }, at }).ok, false);
  const a = alpha.configuration.modules, b = beta.configuration.modules;
  assert.ok(a.some(m => b.some(n => n.id === m.id && n.baseCents !== m.baseCents)), "LIFECYCLE_DISTINCT_CAMPAIGN_PRICES");
  // Exercise the service's conflict/retry path with synthetic claims only.
  // This does not establish hosted Identity authentication or seller grants.
  const unused = () => { throw Error("LIFECYCLE_UNEXPECTED_RESOLUTION"); };
  const service = createCommercialService({ negotiationStore: store,
    assignmentStore: { getWithMetadata: async () => null }, resolveConfiguration: unused, resolveClient: unused,
    resolveSeller: unused, resolvePolicy: unused, resolveTemplate: unused, clock: () => at, makeId: () => "sale-alpha" });
  const confirm = idempotencyKey => service.execute({ action: "confirm", user: { id: "synthetic-actor", roles: ["admin"] },
    input: { negotiationId: "neg-alpha", expectedRevision: 2, contractId: "contract-alpha", idempotencyKey } });
  const sales = await Promise.all(["confirm-one", "confirm-two"].map(confirm));
  assert.equal(sales.filter(r => r.ok).length, 1, "LIFECYCLE_SALE_CAS");
  assert.ok(sales.some(r => ["revision_conflict", "source_etag_conflict", "sale_already_confirmed"].includes(r.code)), "LIFECYCLE_SALE_CONFLICT");
  const sold = await persistence.readNegotiation(store, "neg-alpha");
  assert.equal(sold.value.state, "sold");
  assert.deepEqual(sold.value.contracts[0], alpha.contracts[0]);
  assert.equal((await confirm(sold.value.sale.idempotencyKey)).ok, true, "LIFECYCLE_SALE_RETRY");
  assert.equal((await persistence.readNegotiation(store, "neg-alpha")).value.revision, sold.value.revision);
  assert.equal((await persistence.readNegotiation(store, "neg-beta")).value.state, "issued");
  return Object.freeze({ schema: MARKER, ...identity, checks: { campaignCas: true, saleCas: true,
    saleRetry: true, twoCampaigns: true, periodRevision: true, missingBinding: true,
    newProposal: true, immutableContract: true }, scope: "synthetic-deploy-store-only" });
}
