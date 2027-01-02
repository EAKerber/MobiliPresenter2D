import campaign from "../../app/core/campaign-contract.js";
import publicCampaign from "../../app/core/campaign-public.js";
import sceneBindings from "../../app/core/campaign-scene-bindings.js";

// canNegotiate must be derived from the authenticated user's campaign grant.
// Staff without that grant remain limited to the public disclosure projection.
export function resolveWorkspaceContext(catalog, selection, at, canNegotiate) {
  const resolved = canNegotiate
    ? campaign.resolveCampaignContext(catalog, selection, at)
    : publicCampaign.publicCampaignContext(catalog, selection, at);
  if (!resolved.ok) return { ok: false, code: resolved.code };
  // Never send pricing rules, costs, margins or price keys to this workspace.
  const { campaignId, campaignRevision, campaignStatus, roomId, unitId,
    collectionId, collectionRevision, sceneId, sceneVersion } = resolved;
  return { ok: true, campaignId, campaignRevision, campaignStatus, roomId, unitId,
    collectionId, collectionRevision, sceneId, sceneVersion,
    modules: resolved.modules.map(({ id, status }) => ({ id, status })) };
}

// Only return bindings in the caller's independently authorized campaigns.
export function listWorkspaceBindings(catalog, permitted, offset = 0, limit = 25) {
  if (campaign.validateCatalog(catalog).length || !Number.isSafeInteger(offset) || offset < 0
    || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) return { ok: false };
  const rows = [];
  for (const binding of catalog.bindings) {
    if (!permitted(binding.campaignId)) continue;
    const collection = catalog.collections.find(row => row.id === binding.collectionId
      && row.revision === binding.collectionRevision);
    if (!collection || !sceneBindings.resolve(collection.id, collection.revision, collection.sceneId, collection.sceneVersion)) continue;
    const campaign = catalog.campaigns.find(row => row.id === binding.campaignId);
    rows.push({ campaignId: binding.campaignId, campaignName: campaign.name, roomId: binding.roomId,
      unitId: binding.unitId, collectionId: binding.collectionId, collectionRevision: binding.collectionRevision });
  }
  rows.sort((a, b) => JSON.stringify([a.campaignId, a.roomId, a.unitId, a.collectionId, a.collectionRevision])
    .localeCompare(JSON.stringify([b.campaignId, b.roomId, b.unitId, b.collectionId, b.collectionRevision]), "en"));
  return { ok: true, workspaces: rows.slice(offset, offset + limit), nextOffset: offset + limit < rows.length ? offset + limit : null };
}
