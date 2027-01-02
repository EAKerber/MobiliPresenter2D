import { getDeployStore, getStore } from "@netlify/blobs";
import publication from "../../app/core/campaign-publication.js";
import projection from "../../app/core/campaign-public.js";
import campaignContext from "../../app/core/public-campaign-context.js";

const headers = { "Cache-Control": "no-store, max-age=0", "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff" };
const respond = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });

export default async (request, context) => {
  if (request.method !== "GET") return respond({ error: "method_not_allowed" }, 405);
  const params = new URL(request.url).searchParams;
  const allowed = new Set(["q", "campaignId", "roomId", "unitId", "collectionId", "collectionRevision"]);
  if ([...params.keys()].some(key => !allowed.has(key) || params.getAll(key).length !== 1)) {
    return respond({ error: "invalid_query" }, 400);
  }
  let selection;
  try { selection = campaignContext.selection(params.toString()); }
  catch { return respond({ error: "invalid_query" }, 400); }
  if (selection && params.has("q")) return respond({ error: "invalid_query" }, 400);
  const query = params.get("q") || "";
  if (query.length > 160) return respond({ error: "query_too_long" }, 400);
  try {
    const options = { name: "campaign-catalog-v1", consistency: "strong" };
    const store = context?.deploy?.context === "production" ? getStore(options) : getDeployStore(options);
    const current = await publication.readCampaignPublication(store);
    if (current.kind === "missing") return selection
      ? respond({ error: "context_unavailable" }, 404) : respond({ campaigns: [] });
    if (current.kind !== "valid") return respond({ error: "publication_unavailable" }, 503);
    const result = selection ? projection.publicCampaignContext(current.value.catalog, selection, new Date().toISOString())
      : projection.projectPublicCampaigns(current.value.catalog, query, new Date().toISOString());
    return result.ok ? respond(result) : respond({ error: "context_unavailable" }, 404);
  } catch { return respond({ error: "publication_unavailable" }, 503); }
};
