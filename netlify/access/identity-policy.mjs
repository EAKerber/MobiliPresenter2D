import { ACCESS_SCOPE } from "./constants.mjs";

export function identityRoles(user) {
  const roles = [
    ...(Array.isArray(user?.roles) ? user.roles : []),
    ...(Array.isArray(user?.app_metadata?.roles) ? user.app_metadata.roles : []),
  ];
  return new Set(roles.filter((role) => typeof role === "string"));
}

// Roles come from verified Identity claims. Staff retains its existing access;
// commercial authority requires a separate, server-resolved assignment.
const roleCapabilities = Object.freeze({
  admin: Object.freeze(["administration.manage", "access.grants.manage", "internal.pages", "configurator.use",
    "campaign.manage", "commercial.financial.manage", "commercial.documents.manage"]),
  staff: Object.freeze(["access.grants.manage", "internal.pages", "configurator.use"]),
  seller: Object.freeze([]),
});
const negotiationCapabilities = new Set([
  "commercial.negotiation.read", "commercial.negotiation.write", "commercial.sale.confirm",
]);

// sellerAssignments must come from the server's authority, never request data.
// resource is the persisted negotiation (or the server-validated creation scope).
export function hasCapability({ user, capability, resource, sellerAssignments = [], now = Date.now() } = {}) {
  if (!user?.id || typeof capability !== "string") return false;
  const roles = identityRoles(user);
  if (negotiationCapabilities.has(capability)) {
    if (!resource?.campaignId || !resource?.ownerSellerId) return false;
    if (roles.has("admin")) return true;
    if (!roles.has("seller") || resource.ownerSellerId !== user.id || !Array.isArray(sellerAssignments)) return false;
    return sellerAssignments.some((assignment) => {
      if (!assignment || assignment.active !== true || assignment.identityId !== user.id
        || assignment.campaignId !== resource.campaignId
        || !Array.isArray(assignment.capabilities) || !assignment.capabilities.includes(capability)) return false;
      if (assignment.expiresAt == null) return true;
      const expiry = Date.parse(assignment.expiresAt);
      return Number.isFinite(expiry) && Number.isFinite(now) && expiry > now;
    });
  }
  return [...roles].some((role) => Object.hasOwn(roleCapabilities, role)
    && roleCapabilities[role].includes(capability));
}

export function canIssueOrRevokeGrants(user) {
  return hasCapability({ user, capability: "access.grants.manage" });
}

export function canManageAdministration(user) {
  return hasCapability({ user, capability: "administration.manage" });
}

export function canUseInternalPages(user) {
  return hasCapability({ user, capability: "internal.pages" });
}

export function canUseConfigurator({ user, temporarySession } = {}) {
  // The session is resolved and checked for expiry/revocation by findActiveSession.
  return hasCapability({ user, capability: "configurator.use" })
    || Boolean(temporarySession?.id && temporarySession?.grant_id && temporarySession?.expires_at && temporarySession.scope === ACCESS_SCOPE);
}
