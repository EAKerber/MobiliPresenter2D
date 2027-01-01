import { getDeployStore, getStore } from "@netlify/blobs";
import { getUser } from "@netlify/identity";
import { hasCapability } from "../access/identity-policy.mjs";
import { readBoundedText, hasSameOrigin } from "../access/http.mjs";
import publication from "../../app/core/campaign-publication.js";

const headers = { "Cache-Control": "no-store, max-age=0", "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff" };
const respond = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });

export function campaignStore(context) {
  const options = { name: "campaign-catalog-v1", consistency: "strong" };
  return context?.deploy?.context === "production" ? getStore(options) : getDeployStore(options);
}

export default async (request, context) => {
  if (!["GET", "PUT"].includes(request.method)) return respond({ error: "method_not_allowed" }, 405);
  if (request.method === "PUT" && !hasSameOrigin(request) && !request.headers.get("authorization")?.startsWith("Bearer ")) {
    return respond({ error: "origin_not_allowed" }, 403);
  }
  let user;
  try { user = await getUser(); }
  catch { return respond({ error: "identity_unavailable" }, 503); }
  if (!hasCapability({ user, capability: "campaign.manage" })) {
    return respond({ error: user ? "forbidden" : "unauthorized" }, user ? 403 : 401);
  }
  if (request.method === "GET") {
    try {
      const current = await publication.readCampaignPublication(campaignStore(context));
      if (current.kind === "missing") return respond({ revision: 0, catalog: null });
      if (current.kind !== "valid") return respond({ error: "stored_publication_invalid" }, 409);
      return respond(current.value);
    } catch { return respond({ error: "publication_read_unavailable" }, 503); }
  }
  const body = await readBoundedText(request, 256 * 1024);
  if (!body.ok) return respond({ error: "invalid_body" }, body.status);
  let payload;
  try { payload = JSON.parse(body.text); }
  catch { return respond({ error: "invalid_json" }, 400); }
  try {
    const result = await publication.publishCampaignCatalog({
      store: campaignStore(context), expectedRevision: payload?.expectedRevision, catalog: payload?.catalog
    });
    return result.ok ? respond(result.value) : respond({ error: result.code }, result.status);
  } catch { return respond({ error: "publication_outcome_unknown" }, 503); }
};
