import campaign from "../../app/core/campaign-publication.js";

// The Identity ID is an opaque provider subject. Existence is verified by the
// identity provider when the assignee authenticates; this check covers campaigns.
export async function checkAssignmentCampaigns(assignments, store) {
  if (!Array.isArray(assignments)) return {ok:false,status:422,code:"invalid_assignments"};
  let publication;
  try { publication=await campaign.readCampaignPublication(store); }
  catch { return {ok:false,status:503,code:"campaign_read_unavailable"}; }
  if (publication.kind==="invalid") return {ok:false,status:409,code:"stored_campaign_invalid"};
  const ids=new Set(publication.kind==="valid"?publication.value.catalog.campaigns.map(row=>row.id):[]);
  if (assignments.some(row=>!row || !ids.has(row.campaignId)))
    return {ok:false,status:422,code:"unknown_campaign"};
  return {ok:true};
}
