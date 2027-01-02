(function registerCampaignContract(global) {
  "use strict";

  // Domain-only contract. Authorization, persistence and publication belong to
  // the server boundary; never accept a caller's selected price as authority.
  const pricing = typeof module !== "undefined" && module.exports
    ? require("./pricing-contract.js") : global?.CasaModulesPricingContract;
  const sceneBindings = typeof module !== "undefined" && module.exports
    ? require("./campaign-scene-bindings.js") : global?.CasaCampaignSceneBindings;
  if (!pricing) throw new Error("Typed pricing contract is required.");

  const SCHEMA = "CampaignCatalog 1.0";
  const id = value => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value)
    && !Object.hasOwn(Object.prototype, value) && value !== "prototype";
  const text = value => typeof value === "string" && value.trim().length > 0;
  const revision = value => Number.isSafeInteger(value) && value > 0;
  const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const cents = value => Number.isSafeInteger(value) && value >= 0 && value <= pricing.AMOUNT_MAX_CENTS;

  function date(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(value + "T00:00:00.000Z");
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }

  function period(value) {
    return record(value) && date(value.start) && date(value.end) && value.start <= value.end;
  }

  function instant(value) {
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
      && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
  }

  function timeZone(value) {
    if (!text(value)) return false;
    try { new Intl.DateTimeFormat("en", { timeZone: value }).format(); return true; }
    catch { return false; }
  }

  function campaignDate(at, zone) {
    if (!instant(at) || !timeZone(zone)) throw new TypeError("Valid UTC instant and campaign time zone required.");
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
      timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date(at)).map(part => [part.type, part.value]));
    return parts.year + "-" + parts.month + "-" + parts.day;
  }

  function nextDate(value) {
    if (!date(value)) throw new TypeError("Valid date required.");
    return new Date(Date.parse(value + "T00:00:00.000Z") + 86400000).toISOString().slice(0, 10);
  }

  function effectivePeriod(campaign) {
    const changes = campaign.changes || [];
    return changes.length ? changes[changes.length - 1].period : campaign.originalPeriod;
  }

  function validateCampaign(campaign) {
    const errors = [];
    if (!record(campaign)) return ["campaign_required"];
    if (!id(campaign.id) || !revision(campaign.revision) || !text(campaign.name)) errors.push("campaign_identity");
    if (!timeZone(campaign.timeZone)) errors.push("campaign_time_zone");
    if (!Array.isArray(campaign.addresses) || !campaign.addresses.length) errors.push("campaign_addresses");
    else {
      const seen = new Set();
      for (const address of campaign.addresses) {
        if (!record(address) || !id(address.id) || seen.has(address.id) ||
          ![address.street, address.number, address.city, address.region, address.postalCode].every(text)) {
          errors.push("campaign_address"); continue;
        }
        seen.add(address.id);
      }
    }
    if (!period(campaign.originalPeriod)) errors.push("campaign_original_period");
    if (!Array.isArray(campaign.changes)) errors.push("campaign_changes");
    else {
      let previous = campaign.originalPeriod;
      let recordedAt = "";
      for (const change of campaign.changes) {
        if (!record(change) || !period(change.period) || !period(previous) || !instant(change.recordedAt)
          || change.recordedAt <= recordedAt || !text(change.reason)) {
          errors.push("campaign_change"); continue;
        }
        const extendsPeriod = change.period.start <= previous.start && change.period.end >= previous.end
          && (change.period.start < previous.start || change.period.end > previous.end);
        const reducesPeriod = change.period.start >= previous.start && change.period.end <= previous.end
          && (change.period.start > previous.start || change.period.end < previous.end);
        if (!(change.kind === "extended" && extendsPeriod) && !(change.kind === "reduced" && reducesPeriod)) {
          errors.push("campaign_change_kind");
        }
        previous = change.period;
        recordedAt = change.recordedAt;
      }
    }
    return [...new Set(errors)];
  }

  function campaignStatus(campaign, at) {
    const errors = validateCampaign(campaign);
    if (errors.length) throw new TypeError(errors.join(", "));
    const today = campaignDate(at, campaign.timeZone);
    const range = effectivePeriod(campaign);
    return { date: today, status: today < range.start ? "upcoming" : today > range.end ? "ended" : "active" };
  }

  function key(...parts) { return JSON.stringify(parts); }

  function validateCatalog(catalog, { allowLegacyDevelopmentAddress = false } = {}) {
    const errors = [];
    if (!record(catalog) || catalog.schemaVersion !== SCHEMA) return ["catalog_schema"];
    const lists = ["campaigns", "developments", "towers", "floorPlans", "rooms", "units", "collections", "priceBooks", "bindings"];
    for (const list of lists) if (!Array.isArray(catalog[list])) errors.push("missing:" + list);
    if (errors.length) return errors;

    const index = (rows, getKey, name, valid) => {
      const map = new Map();
      for (const row of rows) {
        if (!record(row) || !valid(row)) { errors.push("invalid:" + name); continue; }
        const k = getKey(row);
        if (map.has(k)) errors.push("duplicate:" + name);
        else map.set(k, row);
      }
      return map;
    };
    const identity = row => id(row.id);
    const campaigns = index(catalog.campaigns, row => row.id, "campaign", row => !validateCampaign(row).length);
    const developments = index(catalog.developments, row => row.id, "development", row => {
      const campaign = campaigns.get(row.campaignId);
      // Historical publications may predate explicit address links. This
      // exception is only for reading their immutable history. Resolution and
      // new publications always use the strict default.
      return identity(row) && campaign && ((allowLegacyDevelopmentAddress && row.addressId === undefined)
        || (id(row.addressId) && campaign.addresses.some(address => address.id === row.addressId)));
    });
    const towers = index(catalog.towers, row => row.id, "tower",
      row => identity(row) && id(row.developmentId) && developments.has(row.developmentId));
    const floorPlans = index(catalog.floorPlans, row => row.id, "floorPlan",
      row => identity(row) && id(row.towerId) && towers.has(row.towerId));
    const rooms = index(catalog.rooms, row => row.id, "room",
      row => identity(row) && id(row.floorPlanId) && floorPlans.has(row.floorPlanId));
    const units = index(catalog.units, row => row.id, "unit",
      row => identity(row) && id(row.floorPlanId) && floorPlans.has(row.floorPlanId));
    const collections = index(catalog.collections, row => key(row.id, row.revision), "collection", row => {
      if (!identity(row) || !revision(row.revision) || !id(row.sceneId) || !revision(row.sceneVersion)
        || !Array.isArray(row.modules) || !row.modules.length) return false;
      const ids = new Set(), prices = new Set();
      for (const module of row.modules) {
        if (!record(module) || !id(module.id) || !revision(module.revision) || !id(module.priceKey)
          || module.id === "lighting-08" || module.priceKey === "lighting-08"
          || ids.has(module.id) || prices.has(module.priceKey)) return false;
        ids.add(module.id); prices.add(module.priceKey);
      }
      return true;
    });
    const priceBooks = index(catalog.priceBooks,
      row => key(row.campaignId, row.collectionId, row.collectionRevision, row.revision), "priceBook", row => {
        const collection = collections.get(key(row.collectionId, row.collectionRevision));
        if (!campaigns.has(row.campaignId) || !collection || !revision(row.revision)
          || pricing.validate(row.pricing).length || !record(row.moduleRules)) return false;
        const modules = new Map(collection.modules.map(module => [module.id, module]));
        for (const [moduleId, rule] of Object.entries(row.moduleRules)) {
          const module = modules.get(moduleId);
          if (!module || !record(rule) || rule.moduleRevision !== module.revision) return false;
          const post = rule.postCampaign;
          if (post !== undefined && (!record(post) || typeof post.enabled !== "boolean"
            || !cents(post.cents) || !(post.startsOn === null || date(post.startsOn)))) return false;
          const availability = rule.availability;
          if (availability !== undefined && (!record(availability) || !["campaign", "override"].includes(availability.mode)
            || (availability.mode === "override" && (typeof availability.active !== "boolean" || !period(availability.period))))) return false;
        }
        return true;
      });
    function campaignOfRoom(room) {
      return developments.get(towers.get(floorPlans.get(room.floorPlanId).towerId).developmentId).campaignId;
    }
    index(catalog.bindings, row => key(row.campaignId, row.roomId, row.unitId, row.collectionId, row.collectionRevision), "binding", row => {
      const room = rooms.get(row.roomId);
      const unit = units.get(row.unitId);
      return campaigns.has(row.campaignId) && room && campaignOfRoom(room) === row.campaignId
        && (row.unitId === null || (unit && unit.floorPlanId === room.floorPlanId))
        && Boolean(priceBooks.get(key(row.campaignId, row.collectionId, row.collectionRevision, row.priceBookRevision)));
    });
    // Disclosure is opt-in, by campaign and collection revision.
    if (catalog.disclosures !== undefined) {
      if (!Array.isArray(catalog.disclosures)) errors.push("invalid:disclosures");
      else {
        const seen = new Set();
        for (const policy of catalog.disclosures) {
          const k = record(policy) ? key(policy.campaignId, policy.collectionId, policy.collectionRevision) : "";
          if (!record(policy) || !campaigns.has(policy.campaignId)
            || !collections.has(key(policy.collectionId, policy.collectionRevision))
            || typeof policy.enabled !== "boolean" || typeof policy.approved !== "boolean"
            || !(policy.showPrices === undefined || typeof policy.showPrices === "boolean") || seen.has(k)) {
            errors.push("invalid:disclosure"); continue;
          }
          seen.add(k);
        }
      }
    }
    return [...new Set(errors)];
  }

  // Returns internal typed V5 pricing for the selected context. Do not expose
  // this object through a public endpoint; use the existing public projection.
  function resolveCampaignContext(catalog, selection, at) {
    const errors = validateCatalog(catalog);
    if (errors.length) return { ok: false, code: "invalid_catalog", errors };
    if (!record(selection)) return { ok: false, code: "context_required" };
    const campaign = catalog.campaigns.find(row => row.id === selection.campaignId);
    const room = catalog.rooms.find(row => row.id === selection.roomId);
    const unit = selection.unitId == null ? null : catalog.units.find(row => row.id === selection.unitId);
    if (!campaign || !room || (selection.unitId != null && (!unit || unit.floorPlanId !== room.floorPlanId))) {
      return { ok: false, code: "invalid_context" };
    }
    // A floor-plan room binding does not enroll every apartment on that plan.
    // Unit access requires an explicit, independently versioned binding.
    const explicitCollection = selection.collectionId != null || selection.collectionRevision != null;
    if (explicitCollection && (!id(selection.collectionId) || !revision(selection.collectionRevision))) {
      return { ok: false, code: "invalid_context" };
    }
    const matches = catalog.bindings.filter(row => row.campaignId === campaign.id && row.roomId === room.id
      && row.unitId === (unit?.id || null) && (!explicitCollection ||
        (row.collectionId === selection.collectionId && row.collectionRevision === selection.collectionRevision)));
    if (matches.length !== 1) return { ok: false, code: matches.length ? "ambiguous_binding" : "binding_unavailable" };
    const binding = matches[0];
    const collection = catalog.collections.find(row => row.id === binding.collectionId && row.revision === binding.collectionRevision);
    const book = catalog.priceBooks.find(row => row.campaignId === campaign.id && row.collectionId === collection.id
      && row.collectionRevision === collection.revision && row.revision === binding.priceBookRevision);
    let timing;
    try { timing = campaignStatus(campaign, at); }
    catch { return { ok: false, code: "invalid_time" }; }
    const range = effectivePeriod(campaign);
    const rules = pricing.normalize(book.pricing);
    const modules = [];
    for (const module of collection.modules) {
      const rule = Object.hasOwn(book.moduleRules, module.id) ? book.moduleRules[module.id] : null;
      const base = Object.hasOwn(rules.roles.itemBase, module.priceKey) ? rules.roles.itemBase[module.priceKey] : null;
      let reason = null, amount = null, priceKind = null;
      const availability = rule?.availability;
      const override = availability?.mode === "override";
      if (!rule || !base || base.type !== "amount") reason = "price_unavailable";
      else if (override && (!availability.active || timing.date < availability.period.start || timing.date > availability.period.end)) {
        reason = "module_inactive";
      } else if (timing.date < range.start && !override) reason = "campaign_not_started";
      else {
        const post = rule.postCampaign;
        const postStart = post?.startsOn || nextDate(range.end);
        if (post?.enabled && timing.date >= postStart) { amount = post.cents; priceKind = "post_campaign"; }
        else if (timing.date <= range.end && timing.date >= range.start) { amount = base.cents; priceKind = "base"; }
        else reason = "price_unavailable";
      }
      if (reason) delete rules.roles.itemBase[module.priceKey];
      else rules.roles.itemBase[module.priceKey] = { type: "amount", cents: amount };
      modules.push({ id: module.id, revision: module.revision, priceKey: module.priceKey,
        status: reason ? "unavailable" : "available", reason, priceKind });
    }
    return { ok: true, campaignId: campaign.id, campaignRevision: campaign.revision,
      campaignStatus: timing.status, date: timing.date, roomId: room.id, unitId: unit?.id || null,
      collectionId: collection.id, collectionRevision: collection.revision, sceneId: collection.sceneId,
      sceneVersion: collection.sceneVersion, priceBookRevision: book.revision, modules, pricing: rules };
  }

  // Adapt the resolved, version-pinned book to the existing V5 estimate
  // engine. The engine addresses itemBase by entityId, while the price
  // book may use a different key. Never let unrelated item prices leak into
  // a collection through that mapping.
  function calculateCampaignEstimate(context, scene, state, catalog, visibility, engine, metadata = {}, bindings = sceneBindings) {
    const binding = bindings?.resolve(context?.collectionId, context?.collectionRevision, context?.sceneId, context?.sceneVersion);
    if (!binding || scene?.id !== binding.sceneId || scene?.manifestVersion !== binding.manifestVersion) {
      return { status: "unavailable", totalCents: null, code: "collection_scene_mismatch" };
    }
    if (!context?.ok || !Array.isArray(context.modules) || !record(context.pricing)
      || typeof engine?.calculatePublicEstimate !== "function" || !Array.isArray(catalog?.modules)) {
      return { status: "unavailable", totalCents: null, code: "campaign_context_unavailable" };
    }
    const ids = new Set(context.modules.map(module => module.id));
    const visible = new Set((scene?.entities || []).filter(entity => visibility?.[entity.id]?.visible).map(entity => entity.id));
    if (catalog.modules.some(module => visible.has(module.entityId) && !ids.has(module.entityId))
      || context.modules.some(module => visible.has(module.id) && !catalog.modules.some(item => item.entityId === module.id))) {
      return { status: "unavailable", totalCents: null, code: "collection_scene_mismatch" };
    }
    const rules = pricing.normalize(context.pricing);
    const source = rules.roles.itemBase;
    const mapped = {};
    // Lighting is a scene-owned global V5 charge outside the module
    // collection. Never import a light belonging to a different scene.
    for (const entity of scene.entities || []) {
      if (entity.kind === "lighting" && Object.hasOwn(source, entity.id)) mapped[entity.id] = source[entity.id];
    }
    for (const module of context.modules) {
      if (module.status === "available" && source[module.priceKey]) mapped[module.id] = source[module.priceKey];
    }
    rules.roles.itemBase = mapped;
    return engine.calculatePublicEstimate(scene, state, catalog, visibility, rules, metadata);
  }

  const api = Object.freeze({ SCHEMA, validateCampaign, validateCatalog, effectivePeriod, campaignDate, campaignStatus, resolveCampaignContext, calculateCampaignEstimate });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (global && typeof global === "object") global.CasaModulesCampaignContract = api;
})(typeof globalThis === "undefined" ? this : globalThis);
