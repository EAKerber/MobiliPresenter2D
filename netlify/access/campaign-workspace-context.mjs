import campaign from "../../app/core/campaign-contract.js";
import publicCampaign from "../../app/core/campaign-public.js";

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
