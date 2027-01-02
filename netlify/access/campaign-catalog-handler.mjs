import { canManageAdministration } from "./identity-policy.mjs";
import { readBoundedText, hasSameOrigin } from "./http.mjs";
import publication from "../../app/core/campaign-publication.js";

const headers = { "Cache-Control": "no-store, max-age=0", "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff" };
const respond = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });

// Dependencies are supplied by the function entry point. Authorization always
// precedes opening the store, including historical reads.
export function campaignCatalogHandler({ getUser, campaignStore, clock }) {
  return async (request, context) => {
  if (!["GET", "PUT"].includes(request.method)) return respond({ error: "method_not_allowed" }, 405);
  if (request.method === "PUT" && !hasSameOrigin(request) && !request.headers.get("authorization")?.startsWith("Bearer ")) {
    return respond({ error: "origin_not_allowed" }, 403);
  }
  let user;
  try { user = await getUser(); }
  catch { return respond({ error: "identity_unavailable" }, 503); }
  if (!canManageAdministration(user)) {
    return respond({ error: user ? "forbidden" : "unauthorized" }, user ? 403 : 401);
  }
  if (request.method === "GET") {
    try {
      const current = await publication.readCampaignPublication(campaignStore(context));
      if (current.kind === "invalid") return respond({ error: "stored_publication_invalid" }, 409);
      const params = new URL(request.url).searchParams;
      const select = params.has("audit") || params.has("before")
        ? publication.selectPublicationAudit : publication.selectPublicationSnapshot;
      const snapshot = select(current.kind === "valid" ? current.value : null, params);
      return snapshot.ok ? respond(snapshot.value) : respond({ error: snapshot.code }, snapshot.status);
    } catch { return respond({ error: "publication_read_unavailable" }, 503); }
  }
  const body = await readBoundedText(request, 256 * 1024);
  if (!body.ok) return respond({ error: "invalid_body" }, body.status);
  let payload;
  try { payload = JSON.parse(body.text); }
  catch { return respond({ error: "invalid_json" }, 400); }
  try {
    const result = await publication.publishCampaignCatalog({
      store: campaignStore(context), expectedRevision: payload?.expectedRevision, catalog: payload?.catalog,
      disclosureApproved: payload?.disclosureApproved, actorId: user.id, clock
    });
    if (!result.ok) return respond({ error: result.code }, result.status);
    return respond(publication.selectPublicationSnapshot(result.value, new URLSearchParams()).value);
  } catch { return respond({ error: "publication_outcome_unknown" }, 503); }
};
}
