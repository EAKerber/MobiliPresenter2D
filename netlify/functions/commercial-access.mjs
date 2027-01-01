import { getUser } from "@netlify/identity";
import { privateStore } from "../access/commercial-stores.mjs";
import { identityRoles, hasCapability } from "../access/identity-policy.mjs";
import { jsonResponse } from "../access/http.mjs";
import assignments from "../../app/core/commercial-assignments.js";

export default async (request, context) => {
  if (request.method !== "GET" || new URL(request.url).search) return jsonResponse({ error: "unsupported_request" }, 400);
  try {
    const user = await getUser();
    if (!user?.id) return jsonResponse({ allowed: false }, 401);
    const roles = identityRoles(user);
    if (roles.has("admin")) return jsonResponse({ allowed: true });
    if (!roles.has("seller")) return jsonResponse({ allowed: false });
    const grants = await assignments.readAssignments(privateStore(context, "commercial-assignments-v1"));
    if (grants.kind === "missing") return jsonResponse({ allowed: false });
    if (grants.kind !== "valid") return jsonResponse({ allowed: false }, 503);
    const allowed = grants.assignments.some(row => ["commercial.negotiation.read", "commercial.negotiation.write"]
      .some(capability => hasCapability({ user, capability, sellerAssignments: grants.assignments,
        resource: { campaignId: row.campaignId, ownerSellerId: user.id } })));
    return jsonResponse({ allowed });
  } catch { return jsonResponse({ allowed: false }, 503); }
};
