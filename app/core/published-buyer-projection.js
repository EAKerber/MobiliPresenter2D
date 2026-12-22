(function registerPublishedBuyerProjection(global) {
  "use strict";

  const pricingContract = typeof module !== "undefined" && module.exports && typeof require === "function"
    ? require("./pricing-contract.js") : global?.CasaModulesPricingContract;
  const configurationContract = typeof module !== "undefined" && module.exports && typeof require === "function"
    ? require("./configuration.js") : global?.CasaModulesConfiguration;
  // Pure Buyer boundary. The normalized hierarchy retains semantic authority.
  function prepare(value, {
    configuration, administrationV5, flow, catalog, priceBook, scene,
    hierarchyDefaults, pricingContract, defaultPresentationPolicy
  }) {
    if (!value || typeof value !== "object") {
      throw new TypeError("published buyer configuration is required");
    }
    const isV3 = value.schemaVersion === configuration.SCHEMA;
    const isV5 = value.schemaVersion === administrationV5.SCHEMA;
    if (!isV3 && !isV5) throw new TypeError("unsupported published buyer configuration schema");

    let normalized;
    if (isV3) {
      normalized = configuration.normalizeConfiguratorSettings(value, catalog, priceBook, scene);
    } else {
      const errors = administrationV5.validate(value, configuration, catalog, priceBook, scene);
      if (errors.length) throw new TypeError(errors.join("; "));
      normalized = administrationV5.normalize(value);
    }

    const normalizedFlow = flow.normalizeFlow(
      normalized, configuration.itemRegistry(catalog), hierarchyDefaults
    );

    const displaySettings = isV3 ? normalized : {
      ...structuredClone(normalized),
      // This is a strictly derived display projection; it must never be
      // passed to a schema normalizer or used as a second flow authority.
      stages: normalized.stages.map((stage) => {
        const declared = normalizedFlow.stages.find((entry) => entry.id === stage.id);
        if (!declared) throw new TypeError("published stage missing from normalized flow: " + stage.id);
        return {
          id: stage.id,
          kind: stage.kind || stage.id,
          label: stage.label,
          enabled: stage.enabled,
          items: declared.groups.flatMap((group) =>
            group.sections.flatMap((section) => section.itemIds)
          )
        };
      })
    };

    return Object.freeze({
      source: normalized,
      flow: normalizedFlow,
      displaySettings,
      pricingRules: isV5
        ? pricingContract.normalize(normalized.pricing)
        : pricingContract.upgradeLegacy(normalized.pricing),
      presentationPolicy: isV5
        ? structuredClone(normalized.presentationPolicy)
        : structuredClone(defaultPresentationPolicy)
    });
  }

  const BUYER_SCHEMA = "BuyerConfiguratorPayload 1.0";
  const BUYER_SETTING_FIELDS = Object.freeze([
    "stages", "dependencies", "events", "objectAssets", "objects", "initialState",
    "moduleDimensions", "finishes", "materials", "handleProducts", "materialGroups"
  ]);

  // The published V5 document is not the buyer transport schema. Construct
  // allowlisted nested records instead of copying arbitrary administrative
  // fields; preserve authored IDs, materials, geometry, labels and choices.
  const pick = (value, keys) => Object.fromEntries(keys
    .filter((key) => Object.hasOwn(value, key))
    .map((key) => [key, structuredClone(value[key])]));

  function pickRecords(records, keys) {
    return Object.fromEntries(Object.entries(records).map(([id, value]) => [id, pick(value, keys)]));
  }

  function pickItems(items, keys) {
    return items.map((value) => pick(value, keys));
  }

  function buyerPolicy(policy) {
    return {
      schemaVersion: policy.schemaVersion,
      stageViews: Object.fromEntries(Object.entries(policy.stageViews).map(([id, stage]) => [
        id, { views: stage.views.map((view) => ({
          ...pick(view, ["id", "sourceSectionId", "component", "role"]),
          ...(view.relation ? { relation: pick(view.relation, ["kind", "of"]) } : {}),
          ...(view.projectionByProfile
            ? { projectionByProfile: structuredClone(view.projectionByProfile) }
            : {})
        })) }
      ])),
      scene: {
        pip: {
          availableProfiles: [...policy.scene.pip.availableProfiles],
          activationByProfile: structuredClone(policy.scene.pip.activationByProfile)
        }
      },
      shell: {
        bottomDock: pick(policy.shell.bottomDock, ["enabled", "slots"])
      }
    };
  }

  function buyerDisplaySettings(value) {
    return {
      stages: pickItems(value.stages, ["id", "kind", "label", "enabled", "items"]),
      dependencies: pickItems(value.dependencies, ["id", "dependentId", "requires"]),
      events: pickItems(value.events, ["id", "triggerId", "when", "action", "targetId", "enabled", "dimension", "valueMm"]),
      objectAssets: pickRecords(value.objectAssets, ["imageAsset", "detailImageAsset", "maskAsset"]),
      objects: pickRecords(value.objects, ["title", "description", "benefits", "components", "requirements"]),
      initialState: pick(value.initialState, [
        "entities", "viewerEntities", "services", "finishId", "handleId", "stonePackageId"
      ]),
      ...(value.moduleDimensions != null ? {
        moduleDimensions: pickRecords(value.moduleDimensions, ["width", "height", "depth"])
      } : {}),
      finishes: pickItems(value.finishes, ["id", "enabled", "scope", "moduleIds"]),
      materials: pickItems(value.materials, [
        "id", "label", "kind", "color", "textureAsset", "textureSize", "groupIds"
      ]),
      handleProducts: pickItems(value.handleProducts, [
        "id", "label", "description", "priceEntryId", "materialIds"
      ]),
      materialGroups: pickItems(value.materialGroups, [
        "id", "label", "materialIds", "mode", "scope", "moduleIds", "linkedItemIds"
      ])
    };
  }

  function project(value, dependencies) {
    const prepared = prepare(value, dependencies);
    const flow = structuredClone(prepared.flow);
    // The normalized flow keeps source revision for internal comparisons; the
    // wire DTO must not expose this administrative storage counter.
    flow.source.revision = null;
    return {
      schemaVersion: BUYER_SCHEMA,
      displaySettings: buyerDisplaySettings(prepared.displaySettings),
      flow,
      pricingRules: structuredClone(prepared.pricingRules),
      presentationPolicy: buyerPolicy(prepared.presentationPolicy)
    };
  }

  // Validate the wire containers used by the renderer before it applies any state.
  // Flow and presentation semantics are checked by their respective contracts.
  const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const strings = value => Array.isArray(value) && value.every(item => typeof item === "string");
  const records = value => Array.isArray(value) && value.every(record);
  const recordValues = (value, predicate) => record(value) && Object.values(value).every(predicate);
  const stringFields = (value, fields) => fields.every(key => typeof value[key] === "string");
  function validDisplayShape(value) {
    if (!record(value) || !records(value.stages) || !value.stages.every(stage =>
      stringFields(stage, ["id", "label"]) && typeof stage.enabled === "boolean" && strings(stage.items))) return false;
    if (!records(value.dependencies) || !value.dependencies.every(rule => stringFields(rule, ["id", "dependentId"]) && strings(rule.requires))
      || !records(value.events) || !value.events.every(rule => stringFields(rule, ["id", "triggerId", "when", "action", "targetId"]))
      || !records(value.finishes) || !value.finishes.every(item => stringFields(item, ["id", "scope"]) && typeof item.enabled === "boolean" && strings(item.moduleIds))
      || !records(value.materials) || !value.materials.every(item => stringFields(item, ["id", "label", "kind"]) && strings(item.groupIds))
      || !records(value.handleProducts) || !value.handleProducts.every(item => stringFields(item, ["id", "label", "description", "priceEntryId"]) && strings(item.materialIds))
      || !records(value.materialGroups) || !value.materialGroups.every(item => stringFields(item, ["id", "label"]) && strings(item.materialIds)
        && (item.moduleIds == null || strings(item.moduleIds))
        && (item.linkedItemIds == null || strings(item.linkedItemIds)))) return false;
    const assetPath = path => typeof path === "string" && (path === "" || configurationContract?.validAssetPath(path) === true);
    if (!configurationContract?.validAssetPath
      || !recordValues(value.objects, item => record(item) && stringFields(item, ["title", "description"])
      && ["benefits", "components", "requirements"].every(key => strings(item[key])))
      || !recordValues(value.objectAssets, item => record(item) && ["imageAsset", "detailImageAsset", "maskAsset"].every(key => assetPath(item[key])))
      || !value.materials.every(item => assetPath(item.textureAsset))) return false;
    const initial = value.initialState;
    const booleans = entry => typeof entry === "boolean";
    if (!record(initial) || !recordValues(initial.entities, booleans)
      || (initial.viewerEntities != null && !recordValues(initial.viewerEntities, booleans))
      || !strings(initial.services) || !stringFields(initial, ["finishId", "handleId", "stonePackageId"])) return false;
    const materialIds = new Set(value.materials.map(item => item.id));
    const handleIds = new Set(value.handleProducts.map(item => item.id));
    const groups = new Map(value.materialGroups.map(group => [group.id, group]));
    if (materialIds.size !== value.materials.length || handleIds.size !== value.handleProducts.length
      || groups.size !== 3 || value.materialGroups.length !== 3
      || !["fronts-all", "handles-all", "stone-all"].every(id => groups.has(id))
      || !value.handleProducts.every(item => item.materialIds.every(id => materialIds.has(id)))
      || !value.materialGroups.every(group => group.materialIds.length > 0
        && new Set(group.materialIds).size === group.materialIds.length
        && group.materialIds.every(id => (group.id === "handles-all" ? handleIds : materialIds).has(id)))) return false;
    if (!value.finishes.every(item => groups.get("fronts-all").materialIds.includes(item.id))
      || !value.finishes.some(item => item.id === initial.finishId && item.enabled && item.scope === "global")
      || (initial.handleId !== "none" && !value.handleProducts.some(item => item.priceEntryId === initial.handleId
        && groups.get("handles-all").materialIds.includes(item.id)))
      || !groups.get("stone-all").materialIds.includes(initial.stonePackageId)) return false;
    return value.moduleDimensions == null || recordValues(value.moduleDimensions, item => record(item)
      && ["width", "height", "depth"].every(key => Number.isFinite(item[key]) && item[key] > 0));
  }

  function consume(payload) {
    if (!record(payload) || payload.schemaVersion !== BUYER_SCHEMA || !validDisplayShape(payload.displaySettings)
      || !record(payload.flow) || !records(payload.flow.stages)
      || !pricingContract || pricingContract.validate(payload.pricingRules).length
      || !record(payload.presentationPolicy)) {
      throw new TypeError("invalid published buyer payload");
    }
    const displaySettings = Object.fromEntries(BUYER_SETTING_FIELDS
      .map((key) => [key, structuredClone(payload.displaySettings[key])]));
    return Object.freeze({
      displaySettings,
      flow: structuredClone(payload.flow),
      pricingRules: pricingContract.normalize(payload.pricingRules),
      presentationPolicy: structuredClone(payload.presentationPolicy)
    });
  }

  const api = Object.freeze({ BUYER_SCHEMA, prepare, project, consume });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (global && typeof global === "object") global.CasaModulesPublishedBuyerProjection = api;
})(typeof window === "undefined" ? globalThis : window);
