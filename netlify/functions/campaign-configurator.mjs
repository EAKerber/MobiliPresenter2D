import { canUseCampaignConfigurator } from "../access/campaign-configurator-policy.mjs";
import { projectWorkspaceRules } from "../access/campaign-workspace-projection.mjs";
import { getUser } from "@netlify/identity";
import { privateStore } from "../access/commercial-stores.mjs";
import { hasCapability, identityRoles } from "../access/identity-policy.mjs";
import { jsonResponse } from "../access/http.mjs";
import assignments from "../../app/core/commercial-assignments.js";
import publication from "../../app/core/campaign-publication.js";
import publicCampaign from "../../app/core/campaign-public.js";
import campaignContext from "../../app/core/public-campaign-context.js";
import sceneBindings from "../../app/core/campaign-scene-bindings.js";
import published from "../../app/core/published-configuration.js";
import configuration from "../../app/core/configuration.js";
import administrationV5 from "../../app/core/administration-v5.js";
import catalog from "../../app/data/catalog-data.js";
import priceBook from "../../app/data/mock-price-book.js";
import scene from "../../app/data/scene-data.js";
import flow from "../../app/core/flow-model.js";
import hierarchy from "../../app/data/hierarchy-defaults.js";

// A contextual workspace receives only its approved module labels. It never
// receives the legacy buyer DTO's global pricing rules.
export default async (request, context) => {
  if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405);
  const params = new URL(request.url).searchParams;
  const keys = ["campaignId", "roomId", "unitId", "collectionId", "collectionRevision"];
  if ([...params.keys()].some(key => !keys.includes(key)) || keys.some(key => params.getAll(key).length > 1)) {
    return jsonResponse({ error: "invalid_context" }, 400);
  }
  let selection;
  try { selection = campaignContext.selection(params.toString()); }
  catch { return jsonResponse({ error: "invalid_context" }, 400); }
  if (!selection) return jsonResponse({ error: "invalid_context" }, 400);
  if (![selection.campaignId, selection.roomId].every(value => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value))
    || !(selection.unitId === null || /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(selection.unitId))) {
    return jsonResponse({ error: "invalid_context" }, 400);
  }
  try {
    const user = await getUser();
    // Legacy temporary grants have only the generic "config" scope. They
    // cannot authorize a campaign or collection without a scoped grant.
    let canNegotiate = identityRoles(user).has("admin");
    if (identityRoles(user).has("seller") && !canNegotiate) {
      const grants = await assignments.readAssignments(privateStore(context, "commercial-assignments-v1"));
      canNegotiate = grants.kind === "valid" && hasCapability({ user, capability: "commercial.negotiation.write",
        resource: { campaignId: selection.campaignId, ownerSellerId: user.id }, sellerAssignments: grants.assignments });
    }
    if (!canUseCampaignConfigurator({ user, canNegotiate })) return jsonResponse({ error: user ? "forbidden" : "unauthorized" }, user ? 403 : 401);
    const [campaign, settings] = await Promise.all([
      publication.readCampaignPublication(privateStore(context, "campaign-catalog-v1")),
      published.readRawPublished(privateStore(context, "configurator-settings"))
    ]);
    if (campaign.kind !== "valid") return jsonResponse({ error: "context_unavailable" }, 404);
    const resolved = publicCampaign.publicCampaignContext(campaign.value.catalog, selection, new Date().toISOString());
    const binding = resolved.ok && sceneBindings.resolve(resolved.collectionId, resolved.collectionRevision,
      resolved.sceneId, resolved.sceneVersion);
    if (!binding || binding.sceneId !== scene.id || binding.manifestVersion !== scene.manifestVersion) {
      return jsonResponse({ error: "context_unavailable" }, 404);
    }
    const inspected = published.inspectPublishedRaw(settings, { configuration, administrationV5, catalog, priceBook, scene });
    if (!resolved.ok || inspected.kind !== "valid" || inspected.schema !== administrationV5.SCHEMA) {
      return jsonResponse({ error: "context_unavailable" }, 404);
    }
    const objects = {};
    for (const module of resolved.modules.filter(item => item.status === "available")) {
      const title = inspected.value.objects?.[module.id]?.title;
      if (typeof title !== "string" || !title.trim()) return jsonResponse({ error: "context_unavailable" }, 503);
      objects[module.id] = { title };
    }
    const normalizedFlow = flow.normalizeFlow(inspected.value, configuration.itemRegistry(catalog), hierarchy);
    const services = catalog.services.filter(item => flow.itemAvailable(normalizedFlow, item.id))
      .map(({ id, title }) => ({ id, title }));
    const lightingIds = scene.entities.filter(entity => entity.kind === "lighting" && entity.controllable
      && flow.itemAvailable(normalizedFlow, entity.id)).map(entity => entity.id);
    const lightingAvailable = lightingIds.length > 0;
    const rules = projectWorkspaceRules({ objects, services, lightingAvailable, lightingIds,
      dependencies: inspected.value.dependencies, events: inspected.value.events });
    if (!rules) return jsonResponse({ error: "context_unavailable" }, 503);
    return jsonResponse(campaignContext.validateWorkspace({ schemaVersion: campaignContext.WORKSPACE_SCHEMA,
      context: { campaignId: resolved.campaignId, roomId: resolved.roomId, unitId: resolved.unitId,
        campaignRevision: resolved.campaignRevision, collectionId: resolved.collectionId,
        collectionRevision: resolved.collectionRevision, sceneId: resolved.sceneId, sceneVersion: resolved.sceneVersion },
      objects, canNegotiate, services, lightingAvailable, lightingIds,
      ...rules }));
  } catch { return jsonResponse({ error: "context_unavailable" }, 503); }
};
