import assert from "node:assert/strict";
import { canUseCampaignConfigurator as allowed } from "../netlify/access/campaign-configurator-policy.mjs";
import { canUseConfigurator } from "../netlify/access/identity-policy.mjs";
import { projectWorkspaceRules } from "../netlify/access/campaign-workspace-projection.mjs";
import campaignContext from "../app/core/public-campaign-context.js";
import { readFileSync } from "node:fs";
import test from "node:test";
import { canUseCampaignConfigurator } from "../netlify/access/campaign-configurator-policy.mjs";
import { hasCapability, identityRoles } from "../netlify/access/identity-policy.mjs";
const temporarySession={id:"session",grant_id:"grant",expires_at:"2099-01-01",scope:"config"};
assert.equal(canUseConfigurator({temporarySession}),true,"legacy route retains generic grant");
assert.equal(allowed({temporarySession}),false,"generic grant cannot access a campaign");
assert.equal(allowed({user:{id:"admin",roles:["admin"]}}),true);
assert.equal(allowed({user:{id:"staff",roles:["staff"]}}),true);
assert.equal(allowed({user:{id:"seller",roles:["seller"]}}),false);
assert.equal(allowed({user:{id:"seller",roles:["seller"]},canNegotiate:true}),true);
assert.equal(allowed({canNegotiate:true}),false);
console.log("Campaign configurator scope PASS");

test("campaign workspace projects only applicable rules and rejects cross-scope inputs", () => {
  const input = { objects: { "module-01": { title: "A" }, "module-02": { title: "B" } },
    services: [], lightingAvailable: false,
    dependencies: [
      { id: "dep", dependentId: "module-01", requires: ["module-02"], privateNote: "internal" },
      { id: "unrelated", dependentId: "module-09", requires: ["module-10"] }],
    events: [
      { id: "event", triggerId: "module-01", when: "enabled", action: "set-enabled", targetId: "module-02", enabled: true, privateNote: "internal" },
      { id: "other", triggerId: "module-09", when: "disabled", action: "set-depth", targetId: "module-10", valueMm: 400 }] };
  assert.deepEqual(projectWorkspaceRules(input), {
    dependencies: [{ id: "dep", dependentId: "module-01", requires: ["module-02"] }],
    events: [{ id: "event", triggerId: "module-01", when: "enabled", action: "set-enabled", targetId: "module-02", enabled: true }] });
  assert.equal(projectWorkspaceRules({ ...input, dependencies: [{ id: "dep", dependentId: "module-01", requires: ["module-09"] }] }), null);
  assert.equal(projectWorkspaceRules({ ...input, events: [{ id: "event", triggerId: "module-09", targetId: "module-01" }] }), null);
});

test("private workspace authority comes from the authenticated campaign grant", async () => {
  const source = readFileSync(new URL("../netlify/functions/campaign-configurator.mjs", import.meta.url), "utf8")
    .replace(/^import .*;\r?$/gm, "").replace("export default async", "return async");
  let user = null, seen = [];
  const bindings = {
    canUseCampaignConfigurator, hasCapability, identityRoles, getUser: async () => user,
    privateStore: () => ({}), jsonResponse: (body, status) => new Response(JSON.stringify(body), { status }),
    assignments: { readAssignments: async () => ({ kind: "valid", assignments: [{
      identityId: "seller", campaignId: "alpha", active: true, capabilities: ["commercial.negotiation.write"]
    }] }) },
    publication: { readCampaignPublication: async () => ({ kind: "valid", value: { catalog: {} } }) },
    published: { readRawPublished: async () => ({}) },
    campaignContext: (await import("../app/core/public-campaign-context.js")).default,
    resolveWorkspaceContext: (_, selection, time, canNegotiate) => { seen.push([selection.campaignId, canNegotiate]); return { ok: false }; },
    sceneBindings: {}, configuration: {}, administrationV5: {}, catalog: {}, priceBook: {}, scene: {}, flow: {}, hierarchy: {}
  };
  const handler = new Function(...Object.keys(bindings), source)(...Object.values(bindings));
  const request = campaignId => handler(new Request("https://site.test/api/campaign-configurator?campaignId=" + campaignId + "&roomId=r"), {});
  assert.equal((await request("alpha")).status, 401);
  user = { id: "seller", roles: ["seller"] };
  assert.equal((await request("other")).status, 403);
  assert.equal((await request("alpha")).status, 404);
  user = { id: "staff", roles: ["staff"] };
  assert.equal((await request("alpha")).status, 404);
  user = { id: "admin", roles: ["admin"] };
  assert.equal((await request("other")).status, 404);
  assert.deepEqual(seen, [["alpha", true], ["alpha", false], ["other", true]]);
});

test("workspace directory rejects staff and limits sellers to active campaign grants", async () => {
  const source = readFileSync(new URL("../netlify/functions/campaign-configurator.mjs", import.meta.url), "utf8")
    .replace(/^import .*;\r?$/gm, "").replace("export default async", "return async");
  let user = null, reads = 0;
  const bindings = {
    hasCapability, identityRoles, getUser: async () => user, privateStore: () => ({}),
    jsonResponse: (body, status = 200) => new Response(JSON.stringify(body), { status }),
    assignments: { readAssignments: async () => ({ kind: "valid", assignments: [{
      identityId: "seller", campaignId: "alpha", active: true, capabilities: ["commercial.negotiation.write"]
    }] }) },
    publication: { readCampaignPublication: async () => { reads++; return { kind: "valid", value: { catalog: {} } }; } },
    listWorkspaceBindings: (_, permitted) => ({ ok: true, workspaces: ["alpha", "beta"].filter(permitted), nextOffset: null })
  };
  const handler = new Function(...Object.keys(bindings), source)(...Object.values(bindings));
  const request = (query = "list=1&offset=0") => handler(new Request("https://site.test/api/campaign-configurator?" + query), {});
  assert.equal((await request()).status, 401);
  user = { id: "staff", roles: ["staff"] };
  assert.equal((await request()).status, 403);
  assert.equal(reads, 0);
  user = { id: "seller", roles: ["seller"] };
  assert.deepEqual((await (await request()).json()).workspaces, ["alpha"]);
  user = { id: "admin", roles: ["admin"] };
  assert.deepEqual((await (await request()).json()).workspaces, ["alpha", "beta"]);
  assert.equal((await request("list=1&offset=-1")).status, 400);
  assert.equal((await request("list=1&offset=0&offset=1")).status, 400);
});

test("campaign configurator consumes the scoped projection and fails closed on cross-scope rules", async () => {
  const source = readFileSync(new URL("../netlify/functions/campaign-configurator.mjs", import.meta.url), "utf8")
    .replace(/^import .*;\r?$/gm, "").replace("export default async", "return async");
  const rules = { dependencies: [{ id: "dep", dependentId: "module-01", requires: ["module-09"] }], events: [] };
  const bindings = {
    canUseCampaignConfigurator: () => true, projectWorkspaceRules, getUser: async () => ({ id: "admin" }),
    sceneBindings: { resolve: () => ({ sceneId: "scene", manifestVersion: "v1" }) },
    privateStore: () => ({}), hasCapability: () => true, identityRoles: () => new Set(["admin"]),
    jsonResponse: (body, status = 200) => new Response(JSON.stringify(body), { status }), assignments: {},
    publication: { readCampaignPublication: async () => ({ kind: "valid", value: { catalog: {} } }) },
    resolveWorkspaceContext: () => ({ ok: true, campaignId: "c", roomId: "r", unitId: null,
      campaignRevision: 1, collectionId: "collection", collectionRevision: 1, sceneId: "scene", sceneVersion: 1,
      modules: [{ id: "module-01", status: "available" }] }),
    campaignContext, published: { readRawPublished: async () => ({}), inspectPublishedRaw: () => ({ kind: "valid", schema: "v5", value: { objects: { "module-01": { title: "A" } }, ...rules } }) },
    configuration: { itemRegistry: () => new Map() }, administrationV5: { SCHEMA: "v5" },
    catalog: { services: [] }, priceBook: {}, scene: { id: "scene", manifestVersion: "v1", entities: [] }, hierarchy: {},
    flow: { normalizeFlow: () => ({}), itemAvailable: () => false }
  };
  const handler = new Function(...Object.keys(bindings), source)(...Object.values(bindings));
  const request = () => handler(new Request("https://site.test/api/campaign-configurator?campaignId=c&roomId=r"), {});
  assert.equal((await request()).status, 503);
  rules.dependencies = [];
  const response = await request();
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.dependencies, []);
  assert.equal(body.context.campaignRevision, 1);
  assert.equal(body.context.sceneId, "scene");
  bindings.sceneBindings.resolve = () => ({ sceneId: "other", manifestVersion: "v1" });
  assert.equal((await request()).status, 404, "overlapping module IDs cannot authorize another scene");
});
