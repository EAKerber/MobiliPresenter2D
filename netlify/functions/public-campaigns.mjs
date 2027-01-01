import { getDeployStore, getStore } from "@netlify/blobs";
import publication from "../../app/core/campaign-publication.js";
import projection from "../../app/core/campaign-public.js";

const headers = { "Cache-Control": "no-store, max-age=0", "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff" };
const respond = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });

export default async (request, context) => {
  if (request.method !== "GET") return respond({ error: "method_not_allowed" }, 405);
  const params = new URL(request.url).searchParams;
  const selection = params.has("campaignId") || params.has("roomId") || params.has("unitId");
  const query = params.get("q") || "";
  if (query.length > 160) return respond({ error: "query_too_long" }, 400);
  try {
    const options = { name: "campaign-catalog-v1", consistency: "strong" };
    const store = context?.deploy?.context === "production" ? getStore(options) : getDeployStore(options);
    const current = await publication.readCampaignPublication(store);
    if (current.kind === "missing") return selection
      ? respond({ error: "context_unavailable" }, 404) : respond({ campaigns: [] });
    if (current.kind !== "valid") return respond({ error: "publication_unavailable" }, 503);
    const result = selection ? projection.publicCampaignContext(current.value.catalog, {
      campaignId: params.get("campaignId"), roomId: params.get("roomId"), unitId: params.get("unitId")
    }, new Date().toISOString()) : projection.projectPublicCampaigns(current.value.catalog, query);
    return result.ok ? respond(result) : respond({ error: "context_unavailable" }, 404);
  } catch { return respond({ error: "publication_unavailable" }, 503); }
};
