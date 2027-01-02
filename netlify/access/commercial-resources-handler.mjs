import { canManageAdministration } from "./identity-policy.mjs";
import { hasSameOrigin, jsonResponse, readJson } from "./http.mjs";
import commercial from "../../app/core/commercial-resources.js";
import campaign from "../../app/core/campaign-publication.js";

export function createCommercialResourcesHandler({ getUser, storeFor }) {
return async function handler(request, context) {
  if (!["GET", "PUT"].includes(request.method)) return jsonResponse({ error:"method_not_allowed" },405,{Allow:"GET, PUT"});
  if (new URL(request.url).search) return jsonResponse({ error:"unsupported_query" },400);
  if (request.method === "PUT" && !hasSameOrigin(request)) return jsonResponse({error:"invalid_origin"},403);
  let user;
  try { user=await getUser(); } catch { return jsonResponse({error:"identity_unavailable"},503); }
  if (!canManageAdministration(user)) return jsonResponse({error:user?"forbidden":"unauthorized"},user?403:401);
  let input;
  if (request.method === "PUT") {
    const body=await readJson(request, 1024*1024);
    if (!body.ok) return jsonResponse({error:body.status===413?"payload_too_large":"invalid_json"},body.status);
    input=body.value;
  }
  try {
    const store=storeFor(context,"commercial-resources-v1");
    const [current, publication]=await Promise.all([
      commercial.readCommercialResources(store),
      campaign.readCampaignPublication(storeFor(context,"campaign-catalog-v1"))
    ]);
    if (current.kind==="invalid" || publication.kind==="invalid") return jsonResponse({error:"stored_data_invalid"},409);
    const catalog=publication.kind==="valid"?publication.value.catalog:null;
    const choices={
      campaigns:(catalog?.campaigns || []).map(({id,name})=>({id,name})),
      collections:(catalog?.collections || []).map(({id,revision})=>({id,revision}))
    };
    if (request.method==="GET") return jsonResponse({revision:current.revision,resources:current.value?.resources || null,choices});
    if (input.expectedRevision!==current.revision) return jsonResponse({error:"revision_conflict"},409);
    if (!input.resources || typeof input.resources!=="object") return jsonResponse({error:"invalid_resources"},422);
    const resources=structuredClone(input.resources);
    const at=new Date().toISOString();
    const previous=current.value?.resources || {clients:[],sellers:[],policies:[],templates:[]};
    const reviewed=input.reviewedTemplates;
    if (reviewed!==undefined && (!Array.isArray(reviewed) || reviewed.some(r=>!r || typeof r.id!=="string" || !Number.isSafeInteger(r.revision))))
      return jsonResponse({error:"template_review_required"},422);
    const reviewKeys=new Set((reviewed || []).map(r=>JSON.stringify([r.id,r.revision])));
    for (const kind of ["clients","sellers","policies","templates"]) {
      if (!Array.isArray(resources[kind])) return jsonResponse({error:"invalid_resources"},422);
      for (const row of resources[kind]) {
        if (!row || typeof row!=="object") return jsonResponse({error:"invalid_resources"},422);
        const exists=previous[kind].some(old=>old.id===row.id && old.revision===row.revision);
        if (!exists && row.status==="approved") {
          if (kind==="templates" && !reviewKeys.has(JSON.stringify([row.id,row.revision])))
            return jsonResponse({error:"template_review_required"},422);
          if (row.approval!==null) return jsonResponse({error:"approval_actor_mismatch"},422);
          row.approval={actorId:user.id,at};
        }
      }
    }
    for (const row of resources.policies) {
      if (!choices.collections.some(c=>c.id===row.collectionId && c.revision===row.collectionRevision))
        return jsonResponse({error:"unknown_collection"},422);
    }
    const result=await commercial.saveCommercialResources({store,expectedRevision:input.expectedRevision,
      resources,actorId:user.id,at,campaignIds:choices.campaigns.map(c=>c.id),campaignCatalog:catalog});
    if (!result.ok) return jsonResponse({error:result.code},result.status);
    return jsonResponse({revision:result.value.revision,resources:result.value.resources,choices});
  } catch { return jsonResponse({error:request.method==="PUT"?"resources_outcome_unknown":"resources_unavailable"},503); }
}
}
