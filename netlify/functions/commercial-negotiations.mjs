import { getUser } from "@netlify/identity";
import { jsonResponse, readBoundedText, hasSameOrigin } from "../access/http.mjs";
import { privateStore } from "../access/commercial-stores.mjs";
import { createCommercialService } from "../access/commercial-service.mjs";
import { createResourceResolvers } from "../access/commercial-resources.mjs";
import publication from "../../app/core/campaign-publication.js";
import published from "../../app/core/published-configuration.js";
import resolver from "../../app/core/campaign-configuration-resolver.js";

export default async (request, context) => {
  if (!["GET", "POST"].includes(request.method)) return jsonResponse({ error: "method_not_allowed" }, 405);
  if (request.method === "POST" && (!hasSameOrigin(request) && !request.headers.get("authorization")?.startsWith("Bearer "))) {
    return jsonResponse({ error: "origin_not_allowed" }, 403);
  }
  let user;
  try { user = await getUser(); } catch { return jsonResponse({ error: "identity_unavailable" }, 503); }
  if (!user?.id) return jsonResponse({ error: "unauthorized" }, 401);
  let action, input;
  if (request.method === "GET") {
    const params = new URL(request.url).searchParams;
    const allowed = ["id", "campaignId", "clientId", "state", "contractId", "saleId", "after"];
    if ([...params.keys()].some(key => !allowed.includes(key)) || allowed.some(key => params.getAll(key).length > 1)
      || (params.has("id") && [...params.keys()].some(key => key !== "id"))) return jsonResponse({ error: "unsupported_query" }, 400);
    if (params.has("id")) { action = "read"; input = { negotiationId: params.get("id") }; }
    else { action = "list"; input = Object.fromEntries(params); }
  } else {
    const body = await readBoundedText(request, 64 * 1024);
    if (!body.ok) return jsonResponse({ error: "invalid_body" }, body.status);
    try { ({ action, input } = JSON.parse(body.text)); }
    catch { return jsonResponse({ error: "invalid_json" }, 400); }
  }
  const store = name => privateStore(context, name);
  const resources = createResourceResolvers(store("commercial-resources-v1"), store("campaign-catalog-v1"));
  const service = createCommercialService({
    negotiationStore: store("commercial-negotiations-v1"), assignmentStore: store("commercial-assignments-v1"),
    ...resources,
    resolveConfiguration: async ({ selection, at }) => {
      const [campaign, settings] = await Promise.all([
        publication.readCampaignPublication(store("campaign-catalog-v1")),
        published.readRawPublished(store("configurator-settings"))
      ]);
      if (campaign.kind !== "valid" || settings.kind !== "stored") return null;
      const resolved = resolver.resolveConfiguration({ campaignCatalog: campaign.value.catalog, selection,
        state: selection?.state, at, published: settings.value });
      return resolved.ok ? resolved : null;
    }
  });
  const result = await service.execute({ action, user, input: input || {} });
  return result.ok ? jsonResponse(result.data, result.status) : jsonResponse({ error: result.code }, result.status);
};
