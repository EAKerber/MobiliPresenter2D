import { getDeployStore, getStore } from "@netlify/blobs";
import { getUser } from "@netlify/identity";
import { canManageAdministration } from "../access/identity-policy.mjs";
import configCore from "../../app/core/configuration.js";
import administrationV5 from "../../app/core/administration-v5.js";
import publishedReader from "../../app/core/published-configuration.js";
import v5NormalSave from "../../app/core/v5-normal-save.js";
import legacyStageRepair from "../../app/core/legacy-stage-repair.js";
import publicationPreflight from "../../app/tools/v5-publication-preflight.js";
import defaults from "../../app/data/configurator-settings.js";
import catalog from "../../app/data/catalog-data.js";
import priceBook from "../../app/data/mock-price-book.js";
import scene from "../../app/data/scene-data.js";

// CP-SD-06L1b: publication already occurred; the live API no longer has an activation flag.
// The deterministic migration service remains available in offline replay only.

const cacheHeaders = {
  "Cache-Control": "no-store, max-age=0",
  "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff"
};
const respond = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: cacheHeaders });

function getConfigurationStore(context) {
  const options = { name: "configurator-settings", consistency: "strong" };
  return context?.deploy?.context === "production" ? getStore(options) : getDeployStore(options);
}

async function readPublished(store) {
  const raw = await publishedReader.readRawPublished(store);
  const inspected = publishedReader.inspectPublishedRaw(raw, {
    configuration: configCore, administrationV5, catalog, priceBook, scene
  });
  if (inspected.kind === "valid") return inspected;
  // Preserve the approved Admin-only fallback for missing/invalid legacy V3.
  // Never turn unsupported or invalid V5 storage into plausible defaults.
  if (inspected.kind === "missing" || inspected.code === "invalid_v3") {
    return {
      kind: "fallback", schema: configCore.SCHEMA,
      code: inspected.kind === "missing" ? "published_configuration_missing" : inspected.code,
      value: configCore.createDefaultAdministration(defaults, catalog, priceBook, scene)
    };
  }
  return { kind: "invalid", code: inspected.code };
}

export default async (request, context) => {
  if (request.method !== "GET" && request.method !== "PUT") {
    return respond({ error: "method_not_allowed" }, 405);
  }

  // CP-SD-06L1a: the one-time v3 production preflight is retired following
  // verified v5 cutover. Explicitly reject even authenticated old requests
  // before opening a site-wide store; never reinterpret these URLs as
  // public configuration GETs or leak historical raw source ETags.
  if (request.method === "GET") {
    const inspection = new URL(request.url).searchParams.get("inspection");
    if (inspection) {
      return inspection === "v5-preflight"
        ? respond({ error: "v5_preflight_retired" }, 410)
        : respond({ error: "unsupported_inspection" }, 422);
    }
  }

  if (request.method === "GET") {
    let user;
    try {
      user = await getUser();
    } catch {
      return respond({ error: "identity_unavailable" }, 503);
    }
    if (!canManageAdministration(user)) {
      return respond({ error: user ? "forbidden" : "unauthorized" }, user ? 403 : 401);
    }
    try {
      const store = getConfigurationStore(context);
      const published = await readPublished(store);
      return published.kind === "invalid"
        ? respond({ error: "stored_configuration_invalid", code: published.code }, 422)
        : respond(published.value);
    } catch {
      return respond({ error: "published_configuration_unavailable" }, 503);
    }
  }

  let user;
  try {
    user = await getUser();
  } catch {
    return respond({ error: "identity_unavailable" }, 503);
  }
  if (!canManageAdministration(user)) {
    return respond({ error: user ? "forbidden" : "unauthorized" }, user ? 403 : 401);
  }
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > 64 * 1024) return respond({ error: "payload_too_large" }, 413);

  let payload;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > 64 * 1024) return respond({ error: "payload_too_large" }, 413);
    payload = JSON.parse(text);
  } catch {
    return respond({ error: "invalid_json" }, 400);
  }

  const operation = request.headers.get("x-configuration-operation") || "";
  // The authenticated one-time migration finished in production at v5 rev7.
  // Reject its historical operation rather than keeping an activatable switch.
  if (operation === "publish-v5-migration") {
    return respond({ error: "v5_migration_retired" }, 410);
  }

  let store, currentRead;
  try {
    store = getConfigurationStore(context);
    currentRead = await readPublished(store);
  } catch {
    return respond({ error: "published_configuration_unavailable" }, 503);
  }
  if (currentRead.kind === "fallback") {
    return currentRead.code === "published_configuration_missing"
      ? respond({ error: "published_configuration_missing" }, 409)
      : respond({ error: "stored_configuration_invalid", code: currentRead.code }, 409);
  }
  if (currentRead.kind === "invalid") {
    return respond({ error: "stored_configuration_invalid", code: currentRead.code }, 409);
  }
  // Existing v5 is editable by an admin with native v5 validation and
  // conditional storage; this does not enable an initial v3->v5 migration.
  if (currentRead.schema === administrationV5.SCHEMA) {
    if (operation) return respond({ error: "unsupported_configuration_operation" }, 422);
    let saved;
    try {
      saved = await v5NormalSave.savePublishedV5({
        store, payload,
        runtime: { configuration: configCore, v5Core: administrationV5, catalog, priceBook, scene }
      });
    } catch {
      return respond({ error: "publication_outcome_unknown" }, 503);
    }
    if (!saved.ok) return respond({ error: saved.code }, saved.status);
    return respond(saved.value);
  }
  const current = currentRead.value;
  if (payload?.revision !== current.revision) return respond({ error: "revision_conflict", currentRevision: current.revision }, 409);

  if (operation === "persist-handles-all") {
    const delta = legacyStageRepair.verifyHandlesOnlyDelta(current, payload, configCore.SCHEMA);
    if (!delta.ok) {
      return respond({
        error: "invalid_handles_assignment",
        code: delta.code,
        message: delta.message || "Only the handles-all assignment to finishes is allowed for this operation."
      }, 422);
    }
  } else if (operation) {
    return respond({ error: "unsupported_configuration_operation" }, 422);
  }

  if (["ConfiguratorAdministration2D 4.0", "ConfiguratorAdministration2D 5.0"].includes(payload?.schemaVersion)) {
    return respond({
      error: "hierarchy_publication_required",
      message: "Hierarchy publication is disabled until the authenticated hierarchy migration checkpoint."
    }, 422);
  }

  let normalized;
  try {
    normalized = configCore.normalizeConfiguratorSettings(payload, catalog, priceBook, scene);
    normalized.revision = current.revision + 1;
    if (!Number.isSafeInteger(normalized.revision)) return respond({ error: "revision_overflow" }, 409);
  } catch (error) {
    return respond({ error: "invalid_configuration", message: error instanceof TypeError ? error.message : "Invalid configuration" }, 422);
  }

  // A legacy request may race a migration or another editor. The raw source
  // ETag is the authority for this write, including across schema changes.
  let write;
  try {
    write = await store.setJSON("published", normalized, { onlyIfMatch: currentRead.etag });
  } catch {
    return respond({ error: "publication_outcome_unknown" }, 503);
  }
  if (write?.modified !== true) return respond({ error: "source_etag_conflict" }, 409);
  if (typeof write.etag !== "string" || !write.etag) return respond({ error: "write_etag_missing" }, 502);
  let readback;
  try {
    readback = await publishedReader.readRawPublished(store);
  } catch {
    return respond({ error: "publication_outcome_unknown" }, 503);
  }
  if (readback.kind !== "stored") return respond({ error: "readback_missing_or_invalid" }, 502);
  if (readback.etag !== write.etag) return respond({ error: "readback_etag_mismatch" }, 409);
  if (publicationPreflight.digestJson(readback.value) !== publicationPreflight.digestJson(normalized)) {
    return respond({ error: "readback_digest_mismatch" }, 502);
  }
  return respond(normalized);
};
