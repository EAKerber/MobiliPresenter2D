import assert from "node:assert/strict";
import {
  canIssueOrRevokeGrants,
  canManageAdministration,
  canUseConfigurator,
  canUseInternalPages,
  isActiveConfiguratorSession,
} from "../../netlify/access/identity-policy.mjs";
import {
  ACCESS_COOKIE_NAME,
  ACCESS_TTL_SECONDS,
  clearSessionCookie,
  cookieForSession,
  createOpaqueToken,
  hashOpaqueToken,
  normalizeRecipientEmail,
} from "../../netlify/access/tokens.mjs";

const admin = { id: "admin-1", app_metadata: { roles: ["admin"] } };
const staff = { id: "staff-1", roles: ["staff"] };
const buyer = { id: "buyer-1", roles: ["user"] };

assert.equal(canManageAdministration(admin), true);
assert.equal(canManageAdministration(staff), false);
assert.equal(canIssueOrRevokeGrants(admin), true);
assert.equal(canIssueOrRevokeGrants(staff), true);
assert.equal(canIssueOrRevokeGrants(buyer), false);
assert.equal(canUseInternalPages(admin), true);
assert.equal(canUseInternalPages(staff), true);
assert.equal(canUseInternalPages(buyer), false);
assert.equal(canUseConfigurator({ user: staff }), true);
assert.equal(canUseConfigurator({ user: buyer }), false);
assert.equal(canUseConfigurator({ temporarySession: { id: "s1", grant_id: "g1", expires_at: new Date(Date.now() + 60_000).toISOString(), scope: "config" } }), true);
assert.equal(canUseConfigurator({ temporarySession: { id: "s1", grant_id: "g1", expires_at: new Date(Date.now() + 60_000).toISOString() } }), false);
assert.equal(canUseConfigurator({ temporarySession: { id: "s1", grant_id: "g1", expires_at: new Date(Date.now() + 60_000).toISOString(), scope: "other" } }), false);
const sessionAtBoundary = { id: "s1", grant_id: "g1", scope: "config", expires_at: new Date(1000) };
assert.equal(isActiveConfiguratorSession(sessionAtBoundary, 999), true);
assert.equal(isActiveConfiguratorSession(sessionAtBoundary, 1000), false);
assert.equal(isActiveConfiguratorSession({ ...sessionAtBoundary, expires_at: "invalid" }, 999), false);
assert.equal(isActiveConfiguratorSession(sessionAtBoundary, NaN), false);
assert.equal(canUseConfigurator({ user: staff, temporarySession: { ...sessionAtBoundary, scope: "other" } }), true);

const token = createOpaqueToken();
assert.match(token, /^[A-Za-z0-9_-]{43}$/);
assert.equal(hashOpaqueToken(token).length, 64);
assert.equal(hashOpaqueToken("malformed"), null);
assert.equal(normalizeRecipientEmail("  Cliente@Example.com "), "cliente@example.com");
assert.equal(normalizeRecipientEmail("not-an-email"), null);
assert.equal(ACCESS_TTL_SECONDS, 3 * 60 * 60);
assert.match(cookieForSession(token), new RegExp(`^${ACCESS_COOKIE_NAME}=`));
assert.match(cookieForSession(token), /; Path=\//);
assert.match(cookieForSession(token), /; HttpOnly/);
assert.match(cookieForSession(token), /; Secure/);
assert.match(cookieForSession(token), /; SameSite=Lax/);
assert.match(clearSessionCookie(), /Max-Age=0/);

console.log("temporary access roles, tokens and cookie contract: PASS");

import { hasCapability } from "../../netlify/access/identity-policy.mjs";
const seller = { id: "seller-1", app_metadata: { roles: ["seller"] } };
const scope = { campaignId: "campaign-a", ownerSellerId: "seller-1" };
const assignment = { identityId: "seller-1", campaignId: "campaign-a", active: true,
  capabilities: ["commercial.negotiation.read"], expiresAt: "2030-01-01T00:00:00Z" };
const read = (overrides = {}) => hasCapability({ user: seller, capability: "commercial.negotiation.read",
  resource: scope, sellerAssignments: [assignment], now: Date.parse("2029-01-01T00:00:00Z"), ...overrides });
assert.equal(read(), true);
assert.equal(read({ sellerAssignments: [] }), false);
assert.equal(read({ resource: { ...scope, ownerSellerId: "seller-2" } }), false);
assert.equal(read({ resource: { ...scope, campaignId: "campaign-b" } }), false);
assert.equal(read({ sellerAssignments: [{ ...assignment, active: false }] }), false);
assert.equal(read({ sellerAssignments: [{ ...assignment, identityId: "seller-2" }] }), false);
assert.equal(read({ now: Date.parse("2030-01-01T00:00:00Z") }), false);
assert.equal(read({ sellerAssignments: [{ ...assignment, expiresAt: "invalid" }] }), false);
assert.equal(read({ capability: "commercial.negotiation.write" }), false);
assert.equal(read({ user: staff }), false);
assert.equal(read({ user: buyer }), false);
assert.equal(read({ user: null }), false);
assert.equal(read({ user: admin, resource: null }), false);
assert.equal(read({ user: admin }), true);
assert.equal(hasCapability({ user: admin, capability: "unknown" }), false);
assert.equal(hasCapability({ user: staff, capability: "commercial.financial.manage" }), false);
assert.equal(hasCapability({ user: seller, capability: "internal.pages" }), false);
console.log("scoped commercial authorization and deny-by-default: PASS");
