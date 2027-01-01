import { getDeployStore, getStore } from "@netlify/blobs";
import { getUser } from "@netlify/identity";
import { hasCapability } from "../access/identity-policy.mjs";
import { readBoundedText, hasSameOrigin } from "../access/http.mjs";
import assignments from "../../app/core/commercial-assignments.js";
import { checkAssignmentCampaigns } from "../access/assignment-campaign-scope.mjs";

const headers = { "Cache-Control": "no-store, max-age=0", "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff" };
const respond = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });

export default async (request, context) => {
  if (!["GET", "PUT"].includes(request.method)) return respond({ error: "method_not_allowed" }, 405);
  if (request.method === "PUT" && !hasSameOrigin(request) && !request.headers.get("authorization")?.startsWith("Bearer ")) {
    return respond({ error: "origin_not_allowed" }, 403);
  }
  let user;
  try { user = await getUser(); }
  catch { return respond({ error: "identity_unavailable" }, 503); }
  if (!hasCapability({ user, capability: "commercial.financial.manage" })) {
    return respond({ error: user ? "forbidden" : "unauthorized" }, user ? 403 : 401);
  }
  const options = { name: "commercial-assignments-v1", consistency: "strong" };
  const store = context?.deploy?.context === "production" ? getStore(options) : getDeployStore(options);
  if (request.method === "GET") {
    try {
      const current = await assignments.readAssignments(store);
      if (current.kind === "invalid") return respond({ error: "stored_assignments_invalid" }, 409);
      return respond(current.value || { revision: 0, assignments: [] });
    } catch { return respond({ error: "assignment_read_unavailable" }, 503); }
  }
  const body = await readBoundedText(request, 128 * 1024);
  if (!body.ok) return respond({ error: "invalid_body" }, body.status);
  let payload;
  try { payload = JSON.parse(body.text); } catch { return respond({ error: "invalid_json" }, 400); }
  try {
    const campaignOptions = { name: "campaign-catalog-v1", consistency: "strong" };
    const campaignStore = context?.deploy?.context === "production" ? getStore(campaignOptions) : getDeployStore(campaignOptions);
    const scope = await checkAssignmentCampaigns(payload?.assignments, campaignStore);
    if (!scope.ok) return respond({ error: scope.code }, scope.status);
    const result = await assignments.saveAssignments({ store, expectedRevision: payload?.expectedRevision,
      assignments: payload?.assignments, actorId: user.id, at: new Date().toISOString() });
    return result.ok ? respond(result.value) : respond({ error: result.code }, result.status);
  } catch { return respond({ error: "assignment_outcome_unknown" }, 503); }
};
