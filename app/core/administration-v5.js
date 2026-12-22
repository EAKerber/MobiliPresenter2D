(function registerAdministrationV5(global) {
  "use strict";

  const hierarchyV4 = typeof module !== "undefined" && module.exports && typeof require === "function"
    ? require("./hierarchy-administration.js")
    : global?.CasaModulesHierarchyAdministration;
  const itemCapabilities = typeof module !== "undefined" && module.exports && typeof require === "function"
    ? require("./item-capabilities.js")
    : global?.CasaModulesItemCapabilities;
  const presentationCore = typeof module !== "undefined" && module.exports && typeof require === "function"
    ? require("./presentation-contract.js")
    : global?.CasaModulesPresentation;
  const layoutProfiles = typeof module !== "undefined" && module.exports && typeof require === "function"
    ? require("./layout-profiles.js")
    : global?.CasaModulesLayoutProfiles;
  const defaultPresentationPolicy = typeof module !== "undefined" && module.exports && typeof require === "function"
    ? require("../data/presentation-policy-defaults.js")
    : global?.CASA_EM_MODULOS_PRESENTATION_POLICY;
  const pricingContract = typeof module !== "undefined" && module.exports && typeof require === "function"
    ? require("./pricing-contract.js")
    : global?.CasaModulesPricingContract;

  if (!hierarchyV4) throw new Error("Hierarchy v4 compatibility core is required.");
  if (!itemCapabilities) throw new Error("Item capability registry is required.");
  if (!presentationCore) throw new Error("Presentation contract is required.");
  if (!layoutProfiles) throw new Error("Layout profile contract is required.");
  if (!defaultPresentationPolicy) throw new Error("Default presentation policy is required.");
  if (!pricingContract) throw new Error("Typed pricing contract is required.");

  const SCHEMA = "ConfiguratorAdministration2D 5.0";
  const PREVIOUS_SCHEMA = hierarchyV4.SCHEMA;
  const COMPONENTS = Object.freeze([...presentationCore.COMPONENTS]);

  function clone(value) {
    return structuredClone(value);
  }

  function sectionBehavior(section, registry) {
    const behaviors = new Set(
      (section?.itemIds || [])
        .map((id) => itemCapabilities.behaviorForKind(registry.get(id)))
        .filter(Boolean)
    );
    return behaviors.size === 1 ? [...behaviors][0] : null;
  }

  function templateSectionForItem(stage, itemId, itemKind, hierarchyDefaults) {
    const kind = stage.kind || stage.id;
    if (kind === "custom") return hierarchyDefaults?.customStage?.section || null;
    const template = hierarchyDefaults?.stages?.[stage.id] || hierarchyDefaults?.stages?.[kind];
    return template?.groups
      ?.flatMap((group) => group.sections || [])
      .find((section) =>
        section.itemMode === "all"
        || (section.itemIds || []).includes(itemId)
        || (section.itemKinds || []).includes(itemKind)
      ) || null;
  }

  function defaultSectionBehavior(stage, itemId, configurationCore, catalog, hierarchyDefaults) {
    const registry = configurationCore.itemRegistry(catalog);
    const itemKind = registry.get(itemId);
    const templateSection = templateSectionForItem(stage, itemId, itemKind, hierarchyDefaults);
    return templateSection?.behavior || itemCapabilities.behaviorForKind(itemKind);
  }

  function migrationBehavior(stage, section, registry, hierarchyDefaults) {
    const explicitTemplate = (hierarchyDefaults?.stages?.[stage.id] || hierarchyDefaults?.stages?.[stage.kind || stage.id])
      ?.groups?.flatMap((group) => group.sections || [])
      .find((entry) => entry.id === section.id);
    if (explicitTemplate?.behavior) return explicitTemplate.behavior;

    const behaviors = new Set((section?.itemIds || []).map((itemId) => {
      const itemKind = registry.get(itemId);
      const templateSection = templateSectionForItem(stage, itemId, itemKind, hierarchyDefaults);
      return templateSection?.behavior || itemCapabilities.behaviorForKind(itemKind);
    }).filter(Boolean));
    return behaviors.size === 1 ? [...behaviors][0] : null;
  }

  function stageToV4(stage) {
    return {
      id: stage.id,
      kind: stage.kind || stage.id,
      label: stage.label,
      enabled: Boolean(stage.enabled),
      groups: (stage.groups || []).map((group) => ({
        id: group.id,
        label: group.label,
        columnSpan: group.columnSpan,
        sections: (group.sections || []).map((section) => ({
          id: section.id,
          label: section.label,
          presentation: presentationCore.legacyPresentationForComponent(section.component),
          itemIds: [...(section.itemIds || [])]
        }))
      }))
    };
  }

  function currentStageFromV4(stage, registry, hierarchyDefaults) {
    return {
      id: stage.id,
      kind: stage.kind || stage.id,
      label: stage.label,
      enabled: Boolean(stage.enabled),
      groups: (stage.groups || []).map((group) => ({
        id: group.id,
        label: group.label,
        columnSpan: group.columnSpan,
        sections: (group.sections || []).map((section) => {
          const behavior = migrationBehavior(stage, section, registry, hierarchyDefaults);
          if (!behavior) throw new TypeError(`cannot resolve section behavior: ${stage.id}/${section.id}`);
          return {
            id: section.id,
            label: section.label,
            behavior,
            component: presentationCore.resolveSectionComponent({
              presentation: section.presentation,
              behavior
            }),
            itemIds: [...section.itemIds]
          };
        })
      }))
    };
  }

  function flowShape(value) {
    return {
      stages: (value.stages || []).map((stage) => ({
        id: stage.id,
        groups: (stage.groups || []).map((group) => ({
          id: group.id,
          sections: (group.sections || []).map((section) => ({ id: section.id, behavior: section.behavior }))
        }))
      }))
    };
  }

  function pricingValidationSurrogate(value) {
    const normalized = pricingContract.normalize(value);
    const amountRole = (role) => Object.fromEntries(
      Object.entries(normalized.roles[role]).map(([id, rule]) => [id, rule.cents])
    );
    return {
      entries: amountRole("itemBase"),
      handleEntries: amountRole("handleChoiceTotal"),
      frontFinishRatesBps: Object.fromEntries(
        Object.entries(normalized.roles.frontFinishAdjustment).map(([id, rule]) => [
          id,
          rule.type === "percentage" ? rule.bps : 0
        ])
      ),
      localEntries: amountRole("localAdjustment"),
      globalEntries: amountRole("globalAdjustment"),
      handleFrontTotal: normalized.allocation.handleFrontTotal
    };
  }

  function projectedLegacyPricing(value) {
    const projected = pricingContract.projectToLegacy(value);
    if (projected.ok) return projected.value;
    const error = new TypeError(projected.errors?.[0] || "pricing cannot be projected to the previous schema");
    error.code = projected.code;
    throw error;
  }

  function normalize(value) {
    return {
      ...clone(value),
      schemaVersion: SCHEMA,
      revision: Number.isSafeInteger(value.revision) && value.revision > 0 ? value.revision : 1,
      presentationPolicy: clone(value.presentationPolicy),
      pricing: pricingContract.normalize(value.pricing),
      ...(Object.hasOwn(value, "viewerPricePublication") ? { viewerPricePublication: { enabled: value.viewerPricePublication.enabled } } : {}),
      stages: value.stages.map((stage) => ({
        id: stage.id,
        kind: stage.kind || stage.id,
        label: stage.label.trim(),
        enabled: Boolean(stage.enabled),
        groups: stage.groups.map((group) => ({
          id: group.id,
          label: group.label.trim(),
          columnSpan: group.columnSpan,
          sections: group.sections.map((section) => ({
            id: section.id,
            label: section.label.trim(),
            behavior: section.behavior,
            component: section.component,
            itemIds: [...section.itemIds]
          }))
        }))
      }))
    };
  }

  function toV4(value, legacyPricing = null) {
    const { presentationPolicy: _presentationPolicy, pricing: _pricing, viewerPricePublication: _viewerPricePublication, ...rest } = clone(value);
    return {
      ...rest,
      schemaVersion: PREVIOUS_SCHEMA,
      pricing: legacyPricing || projectedLegacyPricing(value.pricing),
      stages: value.stages.map(stageToV4)
    };
  }

  function publicationSignature(value) {
    return JSON.stringify({
      stages: value.stages.map((stage) => ({
        id: stage.id,
        kind: stage.kind || stage.id,
        label: stage.label,
        enabled: Boolean(stage.enabled),
        groups: stage.groups.map((group) => ({
          id: group.id,
          label: group.label,
          columnSpan: group.columnSpan,
          sections: group.sections.map((section) => ({
            id: section.id,
            label: section.label,
            behavior: section.behavior,
            component: section.component,
            itemIds: [...section.itemIds]
          }))
        }))
      })),
      presentationPolicy: value.presentationPolicy,
      pricing: pricingContract.normalize(value.pricing),
      viewerPricePublication: value.viewerPricePublication?.enabled === true
    });
  }

  function validate(value, configurationCore, catalog, priceBook, scene) {
    const errors = [];
    if (!value || value.schemaVersion !== SCHEMA || !Array.isArray(value.stages)) {
      return ["unsupported current administration schema"];
    }
    // Check the container shape before the policy and compatibility validators
    // traverse it. Invalid JSON must produce validation errors at this boundary.
    const record = (entry) => entry !== null && typeof entry === "object" && !Array.isArray(entry);
    const hierarchyShapeValid = value.stages.every((stage) => record(stage) && Array.isArray(stage.groups)
      && stage.groups.every((group) => record(group) && Array.isArray(group.sections)
        && group.sections.every((section) => record(section) && Array.isArray(section.itemIds))));
    if (!hierarchyShapeValid) return ["invalid current administration hierarchy shape"];
    value.stages.forEach((stage) => {
      if (typeof stage.enabled !== "boolean") errors.push(`invalid stage availability: ${stage.id}`);
    });
    if (!value.presentationPolicy) errors.push("presentation policy is required");
    // Optional for legacy V5 snapshots. The only authorized persisted shape is an explicit boolean.
    if (Object.hasOwn(value, "viewerPricePublication") && (
      !value.viewerPricePublication || typeof value.viewerPricePublication !== "object" || Array.isArray(value.viewerPricePublication)
      || Object.keys(value.viewerPricePublication).length !== 1 || typeof value.viewerPricePublication.enabled !== "boolean"
    )) errors.push("invalid viewer price publication permission");
    const pricingErrors = pricingContract.validate(value.pricing);
    pricingErrors.forEach((error) => errors.push(`pricing: ${error}`));

    const registry = configurationCore.itemRegistry(catalog);
    value.stages.forEach((stage) => {
      (stage.groups || []).forEach((group) => {
        (group.sections || []).forEach((section) => {
          const path = `${stage.id}.${section.id}`;
          if (Object.hasOwn(section, "presentation")) errors.push(`legacy section presentation is not allowed: ${path}`);
          if (!["selection", "toggle", "action"].includes(section.behavior)) {
            errors.push(`invalid section behavior: ${path}`);
          }
          try {
            presentationCore.assertComponent(section.component);
          } catch {
            errors.push(`invalid section component: ${path}`);
            return;
          }
          if (["selection", "toggle", "action"].includes(section.behavior)
            && !presentationCore.componentSupportsBehavior(section.component, section.behavior)) {
            errors.push(`component behavior mismatch: ${path}`);
          }
        });
      });
    });

    if (value.presentationPolicy) {
      presentationCore.validatePolicy(value.presentationPolicy, layoutProfiles.PROFILES, flowShape(value))
        .forEach((error) => errors.push(`presentation policy: ${error.path}: ${error.message}`));
    }

    if (!pricingErrors.length && !errors.some((error) => error.startsWith("invalid section component:"))) {
      try {
        const v4 = toV4(value, pricingValidationSurrogate(value.pricing));
        hierarchyV4.validateHierarchyAdministration(v4, configurationCore, catalog, priceBook, scene)
          .forEach((error) => errors.push(`v4-compatible validation: ${error}`));
      } catch (error) {
        errors.push(error.message);
      }
    }
    return [...new Set(errors)];
  }

  function fromV4(value, configurationCore, catalog, priceBook, scene, hierarchyDefaults = null) {
    const v4Errors = hierarchyV4.validateHierarchyAdministration(value, configurationCore, catalog, priceBook, scene);
    if (v4Errors.length) throw new TypeError(v4Errors.join("; "));
    const registry = configurationCore.itemRegistry(catalog);
    const candidate = {
      ...clone(value),
      schemaVersion: SCHEMA,
      pricing: pricingContract.upgradeLegacy(value.pricing),
      stages: value.stages.map((stage) => currentStageFromV4(stage, registry, hierarchyDefaults)),
      presentationPolicy: clone(defaultPresentationPolicy)
    };
    const errors = validate(candidate, configurationCore, catalog, priceBook, scene);
    if (errors.length) throw new TypeError(errors.join("; "));
    return normalize(candidate);
  }

  function upgrade(value, configurationCore, flowCore, catalog, priceBook, scene, hierarchyDefaults = null) {
    if (!value) throw new TypeError("configuration is required");
    if (value.schemaVersion === SCHEMA) {
      const errors = validate(value, configurationCore, catalog, priceBook, scene);
      if (errors.length) throw new TypeError(errors.join("; "));
      return normalize(value);
    }
    const v4 = value.schemaVersion === PREVIOUS_SCHEMA
      ? value
      : hierarchyV4.upgradeToHierarchy(value, configurationCore, flowCore, catalog, priceBook, scene, hierarchyDefaults);
    return fromV4(v4, configurationCore, catalog, priceBook, scene, hierarchyDefaults);
  }

  function projectToLegacy(value, configurationCore, flowCore, catalog, priceBook, scene, hierarchyDefaults = null) {
    const errors = validate(value, configurationCore, catalog, priceBook, scene);
    if (errors.length) return { ok: false, code: "invalid_hierarchy", errors };

    const pricingProjection = pricingContract.projectToLegacy(value.pricing);
    if (!pricingProjection.ok) return pricingProjection;

    const v4 = toV4(value, pricingProjection.value);
    const projected = hierarchyV4.projectHierarchyToLegacy(
      v4,
      configurationCore,
      flowCore,
      catalog,
      priceBook,
      scene,
      hierarchyDefaults
    );
    if (!projected.ok) return projected;

    const roundTrip = upgrade(
      projected.value,
      configurationCore,
      flowCore,
      catalog,
      priceBook,
      scene,
      hierarchyDefaults
    );
    if (publicationSignature(roundTrip) !== publicationSignature(normalize(value))) {
      return {
        ok: false,
        code: "hierarchy_requires_publication",
        errors: ["A hierarquia ou apresentação foi alterada e não pode ser reduzida ao schema publicado sem perda."]
      };
    }
    return projected;
  }

  const api = Object.freeze({
    SCHEMA,
    PREVIOUS_SCHEMA,
    COMPONENTS,
    COLUMN_SPANS: hierarchyV4.COLUMN_SPANS,
    upgrade,
    fromV4,
    normalize,
    validate,
    toV4,
    projectToLegacy,
    publicationSignature,
    defaultSectionBehavior
  });

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (global && typeof global === "object") global.CasaModulesAdministrationV5 = api;
})(typeof globalThis === "undefined" ? this : globalThis);
