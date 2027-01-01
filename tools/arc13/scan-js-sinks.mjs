import { parse } from "acorn";
import fs from "node:fs";
import { createHash } from "node:crypto";

const errorLineRevalidation = JSON.parse(fs.readFileSync(new URL("./error-line-revalidation.json", import.meta.url), "utf8"));
if (errorLineRevalidation.schema !== "M2DARC13ErrorLineRevalidation/1") throw Error("Invalid error-line revalidation");
function reviewedErrorSourceKey(file, line) {
  const pin = errorLineRevalidation.sourcePins[file.path];
  if (!pin) return file.path + "::" + line;
  const source = file.source.replace(/\r\n/g, "\n");
  if (createHash("sha256").update(source).digest("hex") !== pin) throw Error(file.path + ": error source changed; revalidate");
  const match = errorLineRevalidation.lines[file.path]?.[line];
  if (!match) return file.path + "::unreviewed";
  if (source.split("\n")[line - 1] !== match.text) throw Error(file.path + ": error line changed");
  return file.path + "::" + match.baselineLine;
}
const input = JSON.parse(fs.readFileSync(0, "utf8"));
const entries = [];
const sourceEntries = [];
const importEdges = [];
const parseErrors = [];
const excludedSinks = [];
const textProperties = new Set([
  "textContent", "innerText", "innerHTML", "outerHTML", "placeholder", "title", "alt",
  "ariaLabel", "ariaDescription", "ariaPlaceholder", "ariaRoleDescription", "ariaValueText",
]);
const ariaReferenceAttributes = new Set([
  "aria-labelledby", "aria-describedby", "aria-details", "aria-errormessage",
  "aria-controls", "aria-owns", "aria-flowto", "for",
]);
const ariaTextAttributes = new Set([
  "aria-label", "aria-description", "aria-placeholder", "aria-roledescription", "aria-valuetext",
]);
const plainTextAttributes = new Set(["alt", "title", "placeholder"]);
const propertyAttributes = new Map([
  ["ariaRoleDescription", "aria-roledescription"],
  ["ariaValueText", "aria-valuetext"],
]);
const messageHelpers = new Map([
  ["setMessage", [1]], ["announce", [0]], ["announceStatus", [0]],
  ["announceConfigurationStatus", [0]], ["showStatus", [0]], ["showToast", [0]],
  ["notifyUser", [0]], ["setStatus", [1]], ["element", [2]],
  ["section", [2, 3]], ["makeLink", [1]], ["addGroup", [0]], ["label", [1]],
  ["appendPriceBreakdownRow", [1, 3]],
]);
const knownTextBindings = new Map([
  ["app/how-it-works/how-it-works.js::explanations", { policy: "all-values", role: "fixed-ui-table" }],
  ["app/core/private-navigation.js::publicPages", { policy: "pair-labels", role: "navigation-labels" }],
  ["app/admin/admin.js::pricingRoles", {
    policy: "pair-labels", role: "commercial-ui-labels",
    target: { line: 1167, sink: "property:textContent", expression: "title", flow: "bounded-static-array-to-heading" },
  }],
  ["app/admin/admin.js::axes", {
    policy: "pair-labels", role: "dimension-labels",
    target: { line: 287, sink: "call:createTextNode", expression: "axisLabel", flow: "bounded-static-array-to-field-label" },
  }],
  ["app/admin/admin.js::pricingTypeLabels", {
    policy: "all-values", role: "commercial-ui-labels",
    target: { line: 1189, sink: "property:textContent", expression: "pricingTypeLabels[type] || type", flow: "bounded-static-map-to-option-with-fallback" },
    reviewNote: "Known static pricing-type labels are displayed when their keys match; the `type` fallback remains dynamic.",
  }],
  ["app/admin/admin.js::pricingBasisLabels", {
    policy: "all-values", role: "commercial-ui-labels",
    target: { line: 1216, sink: "property:textContent", expression: "pricingBasisLabels[rule.basis] || `Base: ${rule.basis}`", flow: "bounded-static-map-to-description-with-fallback" },
    reviewNote: "The known eligible-module basis label is static; other `rule.basis` values use a dynamic fallback.",
  }],
  ["app/core/ui-theme.js::FULL", { policy: "all-values", role: "theme-labels" }],
  ["app/core/ui-theme.js::SHORT", { policy: "all-values", role: "theme-labels" }],
]);
const knownDataBindingSchemas = new Map([
  ["app/data/configurator-settings.js::settings", [{
    path: ["stages", "*", "label"], role: "config-default-stage-label", domain: "authorable-config-default",
    use: "active", evidence: ["configurator-settings.js default stage labels feed initialization and legacy projection"],
  }]],
  ["app/data/hierarchy-defaults.js::defaults", [
    { path: ["stages", "*", "groups", "*", "label"], role: "config-default-group-label", domain: "authorable-config-default", use: "active", evidence: ["hierarchy-defaults.js group labels seed the configurator hierarchy"] },
    { path: ["stages", "*", "groups", "*", "sections", "*", "label"], role: "config-default-section-label", domain: "authorable-config-default", use: "active", evidence: ["hierarchy-defaults.js section labels seed the configurator hierarchy"] },
    { path: ["customStage", "section", "label"], role: "config-default-custom-section-label", domain: "authorable-config-default", use: "active", evidence: ["custom-stage section default is rendered as authorable flow content"] },
  ]],
  ["app/data/catalog-data.js::modules", [
    { path: ["*", "referenceLabel"], role: "catalog-module-reference", domain: "stable-product-reference", use: "active", evidence: ["module reference is shown and also participates in numbered navigation"], reviewNote: "Do not replace the stable reference key with translated copy." },
    { path: ["*", "category"], role: "catalog-module-category", domain: "product-taxonomy-and-behavior", use: "active", evidence: ["module category is displayed and branches configurator behavior"], reviewNote: "Separate behavioral key from localized presentation before translation." },
    { path: ["*", "title"], role: "catalog-module-title", domain: "catalog-product-content", use: "active", evidence: ["module title feeds configurator and viewer cards; published Buyer display data may override it"] },
    { path: ["*", "dimensions", "display"], role: "catalog-dimension-display", domain: "technical-product-data", use: "active", evidence: ["catalog dimension display is presented in product detail"] },
    {
      path: ["*", "dimensions", "displayAxes"], role: "catalog-dimension-axis-order", domain: "technical-product-data", use: "active",
      evidence: [
        "app/app.js:866 uses displayAxes to order nominal dimensions before formatting.",
        "app/app.js:1065 appends displayAxes to the nominal summary rendered at app/app.js:1465.",
        "app/core/public-module-projection.js:54–55 uses displayAxes to order dimensions in the public module projection consumed by the Viewer.",
      ],
      reviewNote: "This value couples visible dimension notation and ordering. Keep it as catalog/formatting data, not a translatable UI message; define locale notation separately before adding a locale.",
      consumerTargets: [{ source: "app/app.js", line: 1537, sink: "property:textContent", expression: "dimensionSummary(product)", flow: "catalog-dimension-format-to-config-detail" }],
    },
    { path: ["*", "benefits", "*"], role: "catalog-module-benefit", domain: "catalog-product-content", use: "active", evidence: ["module benefits feed product detail and buyer highlights"] },
    { path: ["*", "components", "*"], role: "catalog-module-component", domain: "catalog-product-content", use: "active", evidence: ["module components feed product detail"] },
    { path: ["*", "requirements", "*"], role: "catalog-module-requirement", domain: "catalog-product-content", use: "active", evidence: ["module requirements feed product detail and dependencies"] },
  ]],
  ["app/data/catalog-data.js::catalog", [
    { path: ["options", "finishes", "*", "publicLabel"], role: "catalog-finish-label", domain: "catalog-commercial-content", use: "active", evidence: ["finish labels are presented in material selection and pricing"] },
    { path: ["options", "stonePackages", "*", "label"], role: "catalog-stone-label", domain: "catalog-commercial-content", use: "active", evidence: ["stone package labels feed selection and pricing"] },
    { path: ["options", "stonePackages", "*", "description"], role: "catalog-stone-description", domain: "catalog-commercial-content", use: "active", evidence: ["stone package descriptions feed material details"] },
    { path: ["options", "handles", "*", "label"], role: "catalog-handle-label", domain: "catalog-commercial-content", use: "active", evidence: ["handle labels feed selection and pricing"] },
    { path: ["options", "handles", "*", "description"], role: "catalog-handle-description", domain: "catalog-commercial-content", use: "active", evidence: ["handle descriptions feed material details"] },
    { path: ["accessories", "*", "title"], role: "catalog-accessory-title", domain: "catalog-commercial-content", use: "active", evidence: ["accessory titles feed configurator and viewer details"] },
    { path: ["accessories", "*", "description"], role: "catalog-accessory-description", domain: "catalog-commercial-content", use: "active", evidence: ["accessory descriptions feed product details"] },
    { path: ["services", "*", "title"], role: "catalog-service-title", domain: "catalog-commercial-content", use: "active", evidence: ["service titles feed item and event selections"] },
    { path: ["services", "*", "description"], role: "catalog-service-description", domain: "catalog-commercial-content", use: "active", evidence: ["service descriptions feed product details"] },
  ]],
  ["app/data/scene-data.js::scene", [
    { path: ["entities", "*", "label"], role: "scene-entity-label", domain: "scene-presentation-data", use: "active", evidence: ["scene labels feed entity selection and accessible names"] },
  ]],
  ["app/data/mock-price-book.js::priceBook", [
    { path: ["label"], role: "pricebook-label", domain: "commercial-estimate-copy", use: "active", evidence: ["PriceBook label is presented in estimate output"] },
    { path: ["disclaimer"], role: "pricebook-disclaimer", domain: "commercial-estimate-copy", use: "active", evidence: ["PriceBook disclaimer is presented in estimate output"] },
  ]],
]);
const knownSourceCallArguments = new Map([
  ["app/admin/admin.js::makeField", [{ index: 0, role: "admin-field-label", target: { line: 739, sink: "call:createTextNode", expression: "labelText" } }]],
  ["app/admin/admin.js::makeRuleSelect", [
    { index: 0, role: "admin-rule-select-label", target: { line: 941, sink: "call:createTextNode", expression: "labelText" } },
    { index: 3, role: "admin-rule-select-option-label", target: { line: 943, sink: "property:textContent", expression: "text" }, policy: "option-labels" },
  ]],
  ["app/admin/admin.js::appendMaterialAvailabilityList", [{ index: 1, role: "admin-material-availability-heading", target: { line: 1060, sink: "property:textContent", expression: "`${label} · ${selectedIds.length} disponível(is)`" } }]],
  ["app/admin/admin.js::makeMaterialCheckboxDropdown", [{ index: 0, role: "admin-material-dropdown-label", target: { line: 1080, sink: "property:textContent", expression: "`${label} · ${selectedIds.length} selecionado(s)`" } }]],
]);
const knownForEachTextTargets = new Map([
  ["app/admin/admin.js::284", { line: 287, sink: "call:createTextNode", expression: "axisLabel", flow: "bounded-static-array-to-field-label" }],
  ["app/admin/admin.js::818", { line: 819, sink: "call:createTextNode", expression: "title", flow: "bounded-static-array-to-field-label" }],
  ["app/admin/admin.js::866", { line: 867, sink: "property:textContent", expression: "label", flow: "bounded-static-array-to-option" }],
  ["app/admin/admin.js::964", { line: 964, sink: "property:textContent", expression: "text", flow: "bounded-static-array-to-option" }],
]);
const boundedCopyTargets = {
  "config": {
    "source": "app/app.js",
    "line": 2697,
    "sink": "property:textContent",
    "expression": "uiCopy(\"configurator.feedback.configurationUnavailable\", \"Não foi possível validar a configuração publicada. O configurador está temporariamente indisponível.\")",
    "relationship": "error-to-fixed-fallback"
  },
  "logout": {
    "source": "app/core/private-navigation.js",
    "line": 66,
    "sink": "property:textContent",
    "expression": "copy(\"navigation.logoutFailure\", \"Não foi possível encerrar o acesso. Verifique a conexão e tente novamente.\")",
    "relationship": "error-to-fixed-fallback"
  },
  "lookup": {
    "source": "app/core/private-navigation.js",
    "line": 131,
    "sink": "property:textContent",
    "expression": "copy(\"navigation.privateAccessState.lookupFailure\", \"Não foi possível verificar o acesso. Feche e abra o menu para tentar novamente.\")",
    "relationship": "error-to-fixed-fallback"
  },
  "fullscreen": {
    "source": "app/core/public-video-fullscreen.js",
    "line": 66,
    "sink": "property:textContent",
    "expression": "copy.failure",
    "relationship": "error-to-fixed-fallback"
  },
  "revoke": {
    "source": "app/access/manage.js",
    "line": 165,
    "sink": "property:textContent",
    "expression": "accessCopy(\"revokeUnconfirmed\", \"Não foi possível confirmar a revogação. Confira a lista antes de tentar novamente.\")",
    "relationship": "error-to-fixed-fallback"
  },
  "list": {
    "source": "app/access/manage.js",
    "line": 188,
    "sink": "property:textContent",
    "expression": "grantsLoaded\n      ? accessCopy(\"refreshFailed\", \"Não foi possível atualizar os acessos. A lista exibida pode estar desatualizada. Atualize antes de revogar.\")\n      : accessCopy(\"loadFailed\", \"Não foi possível carregar os acessos. Verifique a configuração do serviço.\")",
    "relationship": "error-to-fixed-fallback"
  },
  "send": {
    "source": "app/access/manage.js",
    "line": 240,
    "sink": "property:textContent",
    "expression": "error?.message === \"access_service_not_configured\"\n      ? accessCopy(\"unavailable\", \"O envio ainda não está configurado neste ambiente.\")\n      : error?.message === \"invalid_email\"\n        ? accessCopy(\"sendFailed\", \"Não foi possível enviar o link. Verifique o email e tente novamente.\")\n        : accessCopy(\"sendUnconfirmed\", \"Não foi possível confirmar o envio. Confira a lista de acessos antes de enviar novamente.\")",
    "relationship": "error-to-fixed-fallback"
  },
  "image": {
    "source": "app/index.html",
    "line": 67,
    "sink": "text:p",
    "expression": "Imagem temporariamente indisponível.",
    "relationship": "error-to-fixed-fallback"
  },
  "adminUser": {
    "source": "app/admin/admin.js",
    "line": 1825,
    "sink": "helper:setMessage",
    "expression": "adminLoadErrorMessage(error)",
    "relationship": "error-to-fixed-fallback"
  },
  "adminLoad": {
    "source": "app/admin/admin.js",
    "line": 2603,
    "sink": "helper:setMessage",
    "expression": "adminLoadErrorMessage(error)",
    "relationship": "error-to-fixed-fallback"
  }
};
const fixedFailure = (key, evidence) => ({ ...boundedCopyTargets[key], evidence });
const knownErrorFallbackTargets = new Map([
  ["app/access/access.js::41", [{ source: "app/access/access.js", line: 51, sink: "property:textContent", expression: "confirmationOutcome(outcome)", relationship: "error-to-fixed-fallback", evidence: "The catch discards the Error and selects bounded confirmation copy using the response outcome." }]],
  ...[24, 32, 35, 39, 45, 52, 63, 73, 80, 85].map((line) => [
    `app/viewer/public-data.js::${line}`,
    [{
      source: "app/viewer/viewer.js", line: 228, sink: "property:textContent",
      expression: 'viewerCopy("unavailable", "Informações temporariamente indisponíveis. Tente novamente mais tarde.")',
      relationship: "error-to-fixed-fallback",
      evidence: "The Viewer awaits load() in its startup chain; its catch discards the error and renders the fixed alert. No raw response or exception is displayed.",
    }],
  ]),

  ...[2751, 2752, 2926].map(line => [`app/app.js::${line}`, [
    fixedFailure("config", "The Configurator fails closed with fixed catalog copy; the underlying error is only logged."),
  ]]),
  ["app/core/private-navigation.js::86", [
    fixedFailure("logout", "The logout catch calls showLogoutFailure() and leaves the user on the current page."),
  ]],
  ["app/core/private-navigation.js::232", [
    fixedFailure("lookup", "syncFromAuth() catches the session lookup rejection and renders the fixed retry note."),
  ]],
  ...[52, 61].map(line => [`app/core/public-video-fullscreen.js::${line}`, [
    fixedFailure("fullscreen", "The click handler catches fullscreen errors and displays the supplied fixed failure copy."),
  ]]),
  ...[101, 103].map(line => [`app/access/manage.js::${line}`, [
    fixedFailure("list", "The refresh handler catches invalid pagination or duplicate grants and renders fixed load or refresh copy without displaying the error."),
  ]]),
  ...[71, 76].map(line => [`app/access/manage.js::${line}`, [
    fixedFailure("revoke", "The revoke handler reports an unconfirmed action without displaying the API error."),
    fixedFailure("list", "The refresh handler selects fixed load or refresh copy without displaying the API error."),
    fixedFailure("send", "The send handler selects bounded status copy for known error codes or an unconfirmed outcome."),
  ]]),
  ["app/landing/landing.js::273", [
    fixedFailure("image", "The image rejection commits the static unavailable caption without displaying the Error."),
  ]],
  ...[82, 85].map(line => [`app/core/admin-bootstrap-retry.mjs::${line}`, [
    fixedFailure("adminUser", "A stale session rejects the pending bootstrap; showUser() maps the failure to bounded Admin copy when its run remains current."),
    fixedFailure("adminLoad", "The current Admin load failure is mapped to bounded status copy by adminLoadErrorMessage()."),
  ]]),
]);

const viewerPublicFailureTarget = {
  source: "app/viewer/viewer.js",
  line: 228,
  sink: "property:textContent",
  expression: "viewerCopy(\"unavailable\", \"Informações temporariamente indisponíveis. Tente novamente mais tarde.\")",
  relationship: "error-to-fixed-fallback",
  evidence: "The Viewer startup promise catches this failure and renders its fixed alert; neither the exception text nor identifiers are displayed.",
};
const configuratorPublishedFailureTarget = {
  source: "app/app.js",
  line: 2697,
  sink: "property:textContent",
  expression: "uiCopy(\"configurator.feedback.configurationUnavailable\", \"Não foi possível validar a configuração publicada. O configurador está temporariamente indisponível.\")",
  relationship: "error-to-fixed-fallback",
  evidence: "The published-configuration promise chain catches this failure and writes the fixed alert; the Error text is only logged.",
};
const knownBoundedServerFailureFlows = new Map([
  ...[18, 21, 27, 32, 39, 42, 52, 78, 84, 93, 107, 116, 124, 130].map((line) => [
    `app/core/public-module-projection.js::${line}`,
    [{
      ...viewerPublicFailureTarget,
      intermediateFailureResponse: {
        source: "netlify/functions/public-modules.mjs",
        line: 112,
        expression: 'return respond({ error: "public_modules_unavailable" }, 503);',
        statusCode: 503,
        relationship: "server-exception-to-fixed-json-response",
        evidence: "The handler catches projection/storage/validation failures and returns this fixed JSON error without exposing the exception.",
      },
      evidence: "The source is inside the handler's projection try; its catch returns a fixed 503 JSON response at netlify/functions/public-modules.mjs:110-113. The browser then renders the fixed Viewer alert.",
    }],
  ]),
  // The throw on line 45 contributes two Error literal fragments; map the
  // shared validation throw once so both records inherit the same fallback.
  ["app/core/public-module-projection.js::45", [{
    ...viewerPublicFailureTarget,
    intermediateFailureResponse: {
      source: "netlify/functions/public-modules.mjs",
      line: 112,
      expression: 'return respond({ error: "public_modules_unavailable" }, 503);',
      statusCode: 503,
      relationship: "server-exception-to-fixed-json-response",
      evidence: "The handler catches projection/storage/validation failures and returns this fixed JSON error without exposing the exception.",
    },
    evidence: "Both static fragments are part of the same validation throw inside the handler's projection try; its catch returns the fixed 503 JSON response at netlify/functions/public-modules.mjs:110-113, then the Viewer renders its fixed alert.",
  }]],
  ...[14, 18, 39].map((line) => [`app/core/published-buyer-projection.js::${line}`, [{
    ...configuratorPublishedFailureTarget,
    intermediateFailureResponse: {
      source: "netlify/functions/buyer-configuration.mjs",
      line: 72,
      expression: 'return jsonResponse({ error: "published_configuration_unavailable" }, 503);',
      statusCode: 503,
      relationship: "server-exception-to-fixed-json-response",
      evidence: "The handler catches publication/projection errors and returns this fixed JSON error without exposing the exception.",
    },
    evidence: "The source is reached inside the buyer endpoint projection try; its catch returns a fixed 503 JSON response at netlify/functions/buyer-configuration.mjs:71-73. The client converts the failed response to a rejection and renders the fixed Configurator alert.",
  }]]),
  ["app/core/published-buyer-projection.js::204", [{
    ...configuratorPublishedFailureTarget,
    evidence: "applyConfiguratorSettings() calls consume() inside refreshPublishedConfiguration(); its catch calls failClosedPublishedConfiguration(), which renders the fixed alert.",
  }]],
  ...[248, 254, 257, 267, 283, 285, 303, 309, 315, 324, 335, 346].map((line) => [`app/viewer/scene-adapters.js::${line}`, [{
    ...viewerPublicFailureTarget,
    evidence: "The repository adapter validates its inputs synchronously during Viewer start(); the startup promise catches the error and renders the fixed alert.",
  }]]),
]);
const knownManualErrorReviews = new Map([
  ["app/core/admin-bootstrap-retry.mjs::78", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-unlinked-conditional", consumerEvidence: ["The current Admin caller selects an owner before load(); the no-owner guard is a session invariant."], classificationHints: ["session-owner-invariant"] }],
  ["app/landing/landing.js::103", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-no-ui-link", consumerEvidence: ["The player API rejection restores the poster and removes the iframe; its Error text is never displayed."], classificationHints: ["player-recovery-diagnostic"] }],
  ["app/viewer/scene-adapters.js::109", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-unlinked-conditional", consumerEvidence: ["The missing initial finish is rethrown by renderSurface(), but that function also runs after startup. No single fixed UI fallback is guaranteed for every invocation."], classificationHints: ["conditional-scene-invariant"] }],
  ["app/viewer/scene-adapters.js::197", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-no-ui-link", consumerEvidence: ["mount() rejects reuse on a different element. The Viewer creates a new adapter during startup; this guard is an adapter lifecycle invariant."], classificationHints: ["adapter-lifecycle-diagnostic"] }],
  ["app/core/administration-v5.js::315", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-error-to-fixed-fallback", consumerEvidence: ["The upgrade() null guard rejects invalid input before normalization. It is shared by server and local callers; no single UI fallback is guaranteed."], classificationHints: ["error-to-generic-admin-status"] }],
  ["app/app.js::63", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-no-ui-link", consumerEvidence: ["The top-level Configurator dependency guard throws during script initialization; no local catch or message sink consumes this Error text."], classificationHints: ["startup-contract-diagnostic"] }],
  ["app/core/admin-bootstrap-retry.mjs::19", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-unlinked-conditional", consumerEvidence: ["The sole caller at app/admin/admin.js:1579 supplies fetch and getUser functions. The guard is structurally inside a path caught by showUser(), but its condition is not reachable through the current caller; keep unlinked."], classificationHints: ["unreachable-dependency-guard"] }],
  ...[23, 24, 25, 26, 27, 28].map((line) => [`app/core/administration-v5.js::${line}`, { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-no-ui-link", consumerEvidence: ["Module-initialization dependency guard; no bounded catch or UI message sink for this thrown literal."], classificationHints: ["module-dependency-diagnostic"] }]),
  ["app/core/administration-v5.js::164", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-no-ui-link", consumerEvidence: ["The fallback in projectedLegacyPricing() is reached only when toV4() has no explicit legacy-pricing argument; both current call sites pass one, and no current Product runtime caller invokes toV4() without it."], classificationHints: ["dormant-error-fallback"] }],
  ["app/core/browser-compat.js::6", { classification: "system-message", useStatus: "diagnostic", consumerLinkStatus: "manual-no-ui-link", consumerEvidence: ["Compatibility-polyfill TypeError for an invalid nullish argument; no bounded UI consumer or message sink is associated with the polyfill error."], classificationHints: ["system-contract-error"] }],
  ["app/core/configuration.js::10", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-no-ui-link", consumerEvidence: ["Module-initialization dependency guard; no bounded catch or UI message sink for this thrown literal."], classificationHints: ["module-dependency-diagnostic"] }],
  ["app/core/configuration.js::11", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-no-ui-link", consumerEvidence: ["Module-initialization dependency guard; no bounded catch or UI message sink for this thrown literal."], classificationHints: ["module-dependency-diagnostic"] }],
  ["app/core/flow-layout.js::7", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-no-ui-link", consumerEvidence: ["Module-initialization dependency guard; no bounded catch or UI message sink for this thrown literal."], classificationHints: ["module-dependency-diagnostic"] }],
  ["app/core/flow-model.js::7", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-no-ui-link", consumerEvidence: ["Module-initialization dependency guard; no bounded catch or UI message sink for this thrown literal."], classificationHints: ["module-dependency-diagnostic"] }],
  ["app/core/hierarchy-administration.js::7", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-no-ui-link", consumerEvidence: ["Module-initialization dependency guard; no bounded catch or UI message sink for this thrown literal."], classificationHints: ["module-dependency-diagnostic"] }],
  ["app/core/hierarchy-administration.js::68", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-unlinked-conditional", consumerEvidence: ["Null guard in upgradeToHierarchy(); the current AdministrationV5.upgrade() caller rejects null at administration-v5.js:305 before calling this helper, so this specific literal is unreachable on the bounded Product path."], classificationHints: ["guarded-null-input"] }],
  ["app/core/layout-profiles.js::11", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-unlinked-conditional", consumerEvidence: ["profileForWidth() is called with window.innerWidth in app.js:1946; the browser supplies a finite non-negative width on the supported route. The thrown text has no display catch."], classificationHints: ["validated-browser-input"] }],
  ["app/core/presentation-contract.js::81", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-unlinked-conditional", consumerEvidence: ["The only reviewed app route reaches this through flow-layout.js:26. A null section is not valid normalized flow; malformed input may fail earlier, and no exact source-to-catch relationship is proven for this throw."], classificationHints: ["unproven-malformed-flow-path"] }],

  ["app/viewer/scene-adapters.js::101", { classification: "diagnostic", useStatus: "diagnostic", consumerLinkStatus: "manual-unlinked-conditional", consumerEvidence: ["A failure during initial mount would reach viewer.js:176-184, but the public-state checks at scene-adapters.js:276-310 validate finish availability and selection before mount; normal operation cannot produce this missing initial finish. Leave the low-confidence fallback relation unlinked."], classificationHints: ["invariant-guarded-startup-error"] }],
]);
const knownCustomErrorMessages = new Map([
  ["app/core/admin-bootstrap-retry.mjs::AdminBootstrapRequestError", {
    messageArgumentIndex: 1,
    target: {
      source: "app/admin/admin.js",
      line: 1825,
      sink: "helper:setMessage",
      expression: "adminLoadErrorMessage(error)",
      flow: "bounded-custom-error-to-admin-status",
    },
    evidence: "AdminBootstrapRequestError(code, message) is rethrown by ensureAdminData(); the Admin status helper resolves its code to fixed catalog copy.",
  }],
]);
const drawingTargets = {
  elevation: {
    source: "app/core/technical-drawings.js", line: 81, sink: "call:setAttribute",
    expression: `format(copy("elevationAria", "{view}: {axis} {width} milímetros por A {height} milímetros{ending}"), {
      view: isSide ? copy("side", "Vista lateral") : copy("front", "Vista frontal"),
      axis: horizontalLabel, width: dimension(horizontalMm), height: dimension(spec.faceHeightMm), ending: ending(amplified)
    })`,
    flow: "bounded-catalog-copy-to-technical-drawing",
  },
  isometric: {
    source: "app/core/technical-drawings.js", line: 113, sink: "call:setAttribute",
    expression: `format(copy("isometricAria", "{prefix}: {axis} {width} milímetros, A {height} milímetros e {depthAxis} {depth} milímetros{ending}"), {
      prefix: ariaPrefix, axis: spec.faceHorizontalLabel, width: dimension(spec.faceWidthMm),
      height: dimension(spec.faceHeightMm), depthAxis: spec.extrusionLabel, depth: dimension(spec.extrusionMm), ending: ending(amplified)
    })`,
    flow: "bounded-catalog-copy-to-technical-drawing",
  },
  internal: {
    source: "app/core/technical-drawings.js", line: 148, sink: "call:setAttribute",
    expression: 'ariaLabel || format(copy("internalAria", "Vista interna frontal: {segments}."), { segments: describe })',
    flow: "bounded-catalog-copy-to-technical-drawing",
  },
};
const knownCatalogSourcePaths = new Map([
  ["app/core/ui-copy.js", [
    {
      path: ["video", "presentationTitle"], role: "video-title", binding: "uiCopy.video",
      evidence: "The fixed title names the institutional video iframe on Home and in the compiled How it works page.",
      target: {
        source: "app/landing/landing.js", line: 157, sink: "property:title",
        expression: "window.CASA_UI_COPY.video.presentationTitle",
        flow: "bounded-catalog-copy-to-video-iframe-title",
      },
    },
    {
      path: ["video", "playbackFailure"], role: "video-playback-failure", binding: "uiCopy.video",
      evidence: "The Home player announces a fixed retry message after a failed or stalled playback attempt.",
      target: {
        source: "app/landing/landing.js", line: 181, sink: "property:textContent",
        expression: "window.CASA_UI_COPY.video.playbackFailure",
        flow: "bounded-catalog-copy-to-video-playback-status",
      },
    },
    ...[
      ["side", ["elevation"]], ["front", ["elevation"]],
      ["elevationAria", ["elevation"]], ["isometric", ["isometric"]],
      ["isometricAria", ["isometric"]], ["amplification", ["elevation", "isometric"]],
      ["internalAria", ["internal"]], ["internalSegment", ["internal"]],
    ].map(([key, targets]) => ({
      path: ["technicalDrawings", key], role: "technical-drawing-copy",
      binding: "uiCopy.technicalDrawings",
      evidence: key.startsWith("internal")
        ? "The default internal drawing description is used by the Configurator; Viewer supplies its own ariaLabel. The sink routeConsumers list both routes."
        : "The shared drawing renderer composes this fixed text into the SVG accessible description used by the Configurator and Viewer; amplification is conditional.",
      targets: targets.map((name) => drawingTargets[name]),
    })),
    {
      path: ["imageFallback", "unavailable"], role: "public-image-fallback-copy",
      binding: "uiCopy.imageFallback",
      evidence: "The public image fallback displays this status and includes it in its accessible name.",
      target: { source: "app/core/image-fallback.js", line: 15, sink: "property:textContent",
        expression: 'global.CASA_UI_COPY?.imageFallback?.unavailable || ""', flow: "catalog-copy-to-image-fallback" },
    },
    ...["network", "unauthorized", "forbidden", "unavailable", "invalid"].map((code) => ({
    path: ["admin", "loadState", "bootstrapFailures", code],
    role: "error-message-source",
    binding: "uiCopy.admin.loadState.bootstrapFailures",
    evidence: "Exact fixed bootstrap failure copy is selected by code in adminLoadErrorMessage() for the Admin status.",
    target: {
      source: "app/admin/admin.js",
      line: 1825,
      sink: "helper:setMessage",
      expression: "adminLoadErrorMessage(error)",
      flow: "bounded-custom-error-to-admin-status",
    },
    })),
    ...[
      ["controls","handleHelp",798,"property:textContent","handleFrontTotal() ? formatDetailCopy(uiCopy(\"configurator.controls.handleHelp\", \"Rateio global entre frentes elegíveis: {count}.\"), { count: handleFrontTotal() }) : \"\""],
      ["controls","selectHandle",808,"call:setAttribute","formatDetailCopy(uiCopy(\"configurator.controls.selectHandle\", \"Selecionar puxador {label}\"), { label: handle.label })"],
      ["controls","handlePrice",828,"property:textContent","value\n        ? formatDetailCopy(uiCopy(\"configurator.controls.handlePrice\", \"{description} · {perFront} por frente; {total} no conjunto completo.\"), { description: handle.description, perFront, total: formatCurrency(value) })\n        : handle.description"],
      ["controls","selectStone",848,"call:setAttribute","formatDetailCopy(uiCopy(\"configurator.controls.selectStone\", \"Selecionar pedra {label}\"), { label: stone.label })"],
      ["controls","stoneNoExtra",859,"property:textContent","stone.description + (value ? \" · +\" + formatCurrency(value) : uiCopy(\"configurator.controls.stoneNoExtra\", \" · sem adicional.\"))"],
      ["controls","lightingBlocked",1640,"property:title","override ? uiCopy(\"configurator.selectionState.eventControlled\", \"Controlado por um evento da configuração.\") : blocked ? lightingRequirementMessage() : \"\""],
      ["controls","lightingUnavailable",1640,"property:title","override ? uiCopy(\"configurator.selectionState.eventControlled\", \"Controlado por um evento da configuração.\") : blocked ? lightingRequirementMessage() : \"\""],
      ["controls","inspect",742,"call:setAttribute","formatDetailCopy(uiCopy(\"configurator.controls.inspect\", \"Ver detalhes de {title}\"), { title: product.title })"],
      ["controls","include",718,"call:setAttribute","formatDetailCopy(uiCopy(\"configurator.controls.include\", \"Incluir {title}\"), { title: product.title })"],
      ["feedback","supportAdded",2406,"helper:announce","isVisible ? formatDetailCopy(uiCopy(\"configurator.feedback.supportAdded\", \"Inclusão de suporte necessário: {names}.\"), { names: names.join(\", \") }) : formatDetailCopy(uiCopy(\"configurator.feedback.supportRemoved\", \"Remoção por dependência deste módulo: {names}.\"), { names: names.join(\", \") })"],
      ["feedback","supportRemoved",2406,"helper:announce","isVisible ? formatDetailCopy(uiCopy(\"configurator.feedback.supportAdded\", \"Inclusão de suporte necessário: {names}.\"), { names: names.join(\", \") }) : formatDetailCopy(uiCopy(\"configurator.feedback.supportRemoved\", \"Remoção por dependência deste módulo: {names}.\"), { names: names.join(\", \") })"],
      ["feedback","detailOpened",2452,"helper:announce","formatDetailCopy(uiCopy(\"configurator.feedback.detailOpened\", \"Ficha de {reference}, {title}, aberta.\"), { reference: product.referenceLabel, title: product.title })"],
      ["feedback","detailClosed",2507,"helper:announce","uiCopy(\"configurator.feedback.detailClosed\", \"Detalhes do módulo fechados.\")"],
      ["feedback","handlePending",2645,"helper:announce","handle.id === \"none\" ? uiCopy(\"configurator.feedback.handlePending\", \"Puxador será definido depois.\") : formatDetailCopy(uiCopy(\"configurator.feedback.applied\", \"{label} aplicado ao conjunto.\"), { label: handle.label })"],
      ["feedback","applied",2645,"helper:announce","handle.id === \"none\" ? uiCopy(\"configurator.feedback.handlePending\", \"Puxador será definido depois.\") : formatDetailCopy(uiCopy(\"configurator.feedback.applied\", \"{label} aplicado ao conjunto.\"), { label: handle.label })"],
      ["feedback","reset",2679,"native-dialog:confirm","uiCopy(\"configurator.feedback.reset\", \"Recomeçar a configuração? Suas escolhas atuais serão removidas.\")"],
      ["feedback","loadingConfiguration",2980,"property:textContent","uiCopy(\"configurator.feedback.loadingConfiguration\", \"Verificando a configuração publicada…\")"],
      ["feedback","configurationUnavailable",2697,"property:textContent","uiCopy(\"configurator.feedback.configurationUnavailable\", \"Não foi possível validar a configuração publicada. O configurador está temporariamente indisponível.\")"],
      ["feedback","retryConfiguration",2703,"property:textContent","uiCopy(\"configurator.feedback.retryConfiguration\", \"Tentar novamente\")"],
      ["navigation","edit",1954,"property:textContent","activeKind === \"summary\" ? formatDetailCopy(uiCopy(\"configurator.navigation.edit\", \"Editar {stage}\"), { stage: stages[0].label.toLocaleLowerCase(\"pt-BR\") }) : formatDetailCopy(uiCopy(\"configurator.navigation.continue\", \"Continuar para {stage} →\"), { stage: next.label.toLocaleLowerCase(\"pt-BR\") })"],
      ["navigation","continue",1954,"property:textContent","activeKind === \"summary\" ? formatDetailCopy(uiCopy(\"configurator.navigation.edit\", \"Editar {stage}\"), { stage: stages[0].label.toLocaleLowerCase(\"pt-BR\") }) : formatDetailCopy(uiCopy(\"configurator.navigation.continue\", \"Continuar para {stage} →\"), { stage: next.label.toLocaleLowerCase(\"pt-BR\") })"],
      ["valueState","estimate",1690,"property:textContent","uiCopy(\"configurator.valueState.estimate\", \"Estimativa\")"],
      ["valueState","title",1695,"property:textContent","uiCopy(\"configurator.valueState.title\", \"Valor do conjunto\")"],
    ].map(([group, key, line, sink, expression]) => ({
      path: ["configurator", group, key], role: "fixed-configurator-copy",
      binding: "uiCopy.configurator." + group,
      evidence: "Fixed Configurator control, navigation, value and feedback copy reaches the indexed UI sink; product names and amounts remain data-backed.",
      target: { source: "app/app.js", line, sink, expression, flow: "bounded-catalog-copy-to-config-controls-feedback" },
    })),
    ...[
      ["internal",1028,"property:textContent","uiCopy(\"configurator.moduleViews.internal\", \"Vista interna\")"],
      ["side",1138,"property:textContent","isSide ? uiCopy(\"configurator.moduleViews.side\", \"Vista lateral\") : uiCopy(\"configurator.moduleViews.front\", \"Vista frontal\")"],
      ["front",1138,"property:textContent","isSide ? uiCopy(\"configurator.moduleViews.side\", \"Vista lateral\") : uiCopy(\"configurator.moduleViews.front\", \"Vista frontal\")"],
      ["isometric",1149,"property:textContent","uiCopy(\"configurator.moduleViews.isometric\", \"Projeção isométrica\")"],
      ["panelFront",1047,"property:textContent","note"],
      ["countFront",1047,"property:textContent","note"],
      ["unconfirmedFront",1047,"property:textContent","note"],
      ["panelSide",1047,"property:textContent","note"],
      ["sideNote",1047,"property:textContent","note"],
      ["region",1194,"call:setAttribute","uiCopy(\"configurator.moduleViews.region\", \"Visualizações do módulo\")"],
      ["heading",1198,"property:textContent","uiCopy(\"configurator.moduleViews.heading\", \"Visualizações\")"],
      ["intro",1206,"property:textContent","uiCopy(\"configurator.moduleViews.intro\", \"Navegue pelo foco do módulo e pelas vistas orientativas.\")"],
      ["pages",1212,"call:setAttribute","uiCopy(\"configurator.moduleViews.pages\", \"Páginas de visualização\")"],
      ["focus",1039,"property:textContent","label"],
      ["focusShort",1284,"property:title","page.shortLabel"],
      ["focusNote",1047,"property:textContent","note"],
      ["frontShort",1284,"property:title","page.shortLabel"],
      ["sideShort",1284,"property:title","page.shortLabel"],
      ["internalShort",1284,"property:title","page.shortLabel"],
      ["internalNote",1047,"property:textContent","note"],
      ["isoShort",1284,"property:title","page.shortLabel"],
      ["panelIso",1047,"property:textContent","note"],
      ["isoNote",1047,"property:textContent","note"],
      ["expand",1343,"call:setAttribute","isCollapsed ? uiCopy(\"configurator.moduleViews.expand\", \"Expandir visualizações\") : uiCopy(\"configurator.moduleViews.collapse\", \"Recolher visualizações\")"],
      ["collapse",1343,"call:setAttribute","isCollapsed ? uiCopy(\"configurator.moduleViews.expand\", \"Expandir visualizações\") : uiCopy(\"configurator.moduleViews.collapse\", \"Recolher visualizações\")"],
      ["show",1344,"property:textContent","isCollapsed ? uiCopy(\"configurator.moduleViews.show\", \"Mostrar\") : uiCopy(\"configurator.moduleViews.hide\", \"Recolher\")"],
      ["hide",1344,"property:textContent","isCollapsed ? uiCopy(\"configurator.moduleViews.show\", \"Mostrar\") : uiCopy(\"configurator.moduleViews.hide\", \"Recolher\")"],
      ["frontConfirmed",1047,"property:textContent","note"],
      ["showLabel",1243,"call:setAttribute","formatDetailCopy(uiCopy(\"configurator.moduleViews.showLabel\", \"Mostrar {label}\"), { label: previousPage.label })"],
      ["previous",1244,"property:title","formatDetailCopy(uiCopy(\"configurator.moduleViews.previous\", \"Anterior: {label}\"), { label: previousPage.shortLabel })"],
      ["next",1246,"property:title","formatDetailCopy(uiCopy(\"configurator.moduleViews.next\", \"Próxima: {label}\"), { label: nextPage.shortLabel })"],
      ["showPage",1283,"call:setAttribute","formatDetailCopy(uiCopy(\"configurator.moduleViews.showPage\", \"Mostrar {label}, página {index} de {count}\"), { label: page.label, index: index + 1, count: pages.length })"]
].map(([key, line, sink, expression]) => ({
      path: ["configurator", "moduleViews", key], role: "fixed-configurator-copy",
      binding: "uiCopy.configurator.moduleViews",
      evidence: "Module view labels and notes reach the carousel heading, note, control or caption; dimensions and authored content remain data-backed.",
      target: { source: "app/app.js", line, sink, expression, flow: "bounded-catalog-copy-to-config-module-views" },
    })),
    ...[
      ["selectionState","eventControlled",1611,"property:title","override ? uiCopy(\"configurator.selectionState.eventControlled\", \"Controlado por um evento da configuração.\") : \"\""],
      ["selectionState","blocked",1624,"property:textContent","blocked ? uiCopy(\"configurator.selectionState.blocked\", \"Requer suporte incluído\") : isVisible ? uiCopy(\"configurator.selectionState.included\", \"Incluído\") : uiCopy(\"configurator.selectionState.excluded\", \"Não incluído\")"],
      ["selectionState","included",1624,"property:textContent","blocked ? uiCopy(\"configurator.selectionState.blocked\", \"Requer suporte incluído\") : isVisible ? uiCopy(\"configurator.selectionState.included\", \"Incluído\") : uiCopy(\"configurator.selectionState.excluded\", \"Não incluído\")"],
      ["selectionState","excluded",1624,"property:textContent","blocked ? uiCopy(\"configurator.selectionState.blocked\", \"Requer suporte incluído\") : isVisible ? uiCopy(\"configurator.selectionState.included\", \"Incluído\") : uiCopy(\"configurator.selectionState.excluded\", \"Não incluído\")"],
      ["summary","finishAddition",1718,"property:textContent","additions.length ? formatDetailCopy(uiCopy(\"configurator.summary.moduleRowWithAdditions\", \"{reference} · {title} — {total} ({additions})\"), { reference: item.referenceLabel, title: item.title, total: formatCurrency(itemEstimate.totalCents), additions: additions.join(\", \") }) : formatDetailCopy(uiCopy(\"configurator.summary.moduleRow\", \"{reference} · {title} — {total}\"), { reference: item.referenceLabel, title: item.title, total: formatCurrency(itemEstimate.totalCents) })"],
      ["summary","handleAddition",1718,"property:textContent","additions.length ? formatDetailCopy(uiCopy(\"configurator.summary.moduleRowWithAdditions\", \"{reference} · {title} — {total} ({additions})\"), { reference: item.referenceLabel, title: item.title, total: formatCurrency(itemEstimate.totalCents), additions: additions.join(\", \") }) : formatDetailCopy(uiCopy(\"configurator.summary.moduleRow\", \"{reference} · {title} — {total}\"), { reference: item.referenceLabel, title: item.title, total: formatCurrency(itemEstimate.totalCents) })"],
      ["summary","stoneAddition",1718,"property:textContent","additions.length ? formatDetailCopy(uiCopy(\"configurator.summary.moduleRowWithAdditions\", \"{reference} · {title} — {total} ({additions})\"), { reference: item.referenceLabel, title: item.title, total: formatCurrency(itemEstimate.totalCents), additions: additions.join(\", \") }) : formatDetailCopy(uiCopy(\"configurator.summary.moduleRow\", \"{reference} · {title} — {total}\"), { reference: item.referenceLabel, title: item.title, total: formatCurrency(itemEstimate.totalCents) })"],
      ["summary","moduleRow",1718,"property:textContent","additions.length ? formatDetailCopy(uiCopy(\"configurator.summary.moduleRowWithAdditions\", \"{reference} · {title} — {total} ({additions})\"), { reference: item.referenceLabel, title: item.title, total: formatCurrency(itemEstimate.totalCents), additions: additions.join(\", \") }) : formatDetailCopy(uiCopy(\"configurator.summary.moduleRow\", \"{reference} · {title} — {total}\"), { reference: item.referenceLabel, title: item.title, total: formatCurrency(itemEstimate.totalCents) })"],
      ["summary","moduleRowWithAdditions",1718,"property:textContent","additions.length ? formatDetailCopy(uiCopy(\"configurator.summary.moduleRowWithAdditions\", \"{reference} · {title} — {total} ({additions})\"), { reference: item.referenceLabel, title: item.title, total: formatCurrency(itemEstimate.totalCents), additions: additions.join(\", \") }) : formatDetailCopy(uiCopy(\"configurator.summary.moduleRow\", \"{reference} · {title} — {total}\"), { reference: item.referenceLabel, title: item.title, total: formatCurrency(itemEstimate.totalCents) })"],
      ["summary", "empty", 1723, "property:textContent", "uiCopy(\"configurator.summary.empty\", \"Nenhum módulo incluído.\")"],
      ["summary", "note", 1729, "property:textContent", "uiCopy(\"configurator.summary.note\", \"As cores podem ser globais ou escolhidas por módulo, conforme as opções publicadas. Pedra e serviços entram uma única vez no conjunto; cada ficha mostra somente o valor local do módulo.\")"],
      ["summary", "modules", 1740, "helper:appendPriceBreakdownRow", "uiCopy(\"configurator.summary.modules\", \"Módulos\")"],
      ["summary", "includedCount", 1740, "helper:appendPriceBreakdownRow", "formatDetailCopy(uiCopy(\"configurator.summary.includedCount\", \"Módulos incluídos: {count}.\"), { count: estimate.moduleEstimates.length })"],
      ["summary", "globalColor", 1741, "helper:appendPriceBreakdownRow", "uiCopy(\"configurator.summary.globalColor\", \"Cor global\")"],
      ["summary", "globalColorDescription", 1741, "helper:appendPriceBreakdownRow", "formatDetailCopy(uiCopy(\"configurator.summary.globalColorDescription\", \"{label} aplicada aos módulos elegíveis.\"), { label: selectedFrontFinishLabel() })"],
      ["summary", "globalHandle", 1742, "helper:appendPriceBreakdownRow", "uiCopy(\"configurator.summary.globalHandle\", \"Puxador global\")"],
      ["summary", "globalHandleDescription", 1742, "helper:appendPriceBreakdownRow", "formatDetailCopy(uiCopy(\"configurator.summary.globalHandleDescription\", \"{label} rateado nas frentes dos módulos incluídos.\"), { label: selectedHandle().label })"],
      ["summary","localAdjustments",2947,"helper:appendPriceBreakdownRow","uiCopy(\"configurator.summary.localAdjustments\", \"Adicionais locais\")"],
      ["summary","localAdjustmentDetail",2947,"helper:appendPriceBreakdownRow","formatDetailCopy(uiCopy(\"configurator.summary.localAdjustmentDetail\", \"Incluídos em: {names}.\"), { names: names.join(\", \") })"],
      ["summary", "globalImpact", 1745, "helper:appendPriceBreakdownRow", "uiCopy(\"configurator.summary.globalImpact\", \"Impacto global aplicado uma única vez à composição.\")"],
      ["customStage","description",1772,"property:textContent","uiCopy(\"configurator.customStage.description\", \"Escolha os itens desta etapa.\")"],
      ["customStage","module",1789,"property:textContent","catalog.modules.some((module) => module.entityId === id) ? uiCopy(\"configurator.customStage.module\", \"Módulo\") : uiCopy(\"configurator.customStage.optional\", \"Item opcional\")"],
      ["customStage","optional",1789,"property:textContent","catalog.modules.some((module) => module.entityId === id) ? uiCopy(\"configurator.customStage.module\", \"Módulo\") : uiCopy(\"configurator.customStage.optional\", \"Item opcional\")"],
      ["customStage","empty",1792,"property:textContent","uiCopy(\"configurator.customStage.empty\", \"Inclua itens na administração para preencher esta etapa.\")"]
].map(([group, key, line, sink, expression]) => ({
      path: ["configurator", group, key], role: "fixed-configurator-copy",
      binding: "uiCopy.configurator." + group,
      evidence: "Fixed selection, summary and custom-stage copy reaches the indexed Configurator sink; authored names and prices remain data-backed.",
      target: { source: "app/app.js", line, sink, expression, flow: "bounded-catalog-copy-to-config-selection-summary" },
    })),
    ...[
      ["openPrevious",1391,"call:setAttribute","formatDetailCopy(label, { title: targetProduct.title })"],
      ["openNext",1391,"call:setAttribute","formatDetailCopy(label, { title: targetProduct.title })"],
      ["previousTitle",1392,"property:title","formatDetailCopy(title, { reference: targetProduct.referenceLabel })"],
      ["nextTitle",1392,"property:title","formatDetailCopy(title, { reference: targetProduct.referenceLabel })"],
      ["deselectAria",1413,"call:setAttribute","formatDetailCopy(isVisible\n      ? uiCopy(\"configurator.moduleDetail.deselectAria\", \"Desselecionar {label}\")\n      : uiCopy(\"configurator.moduleDetail.selectAria\", \"Selecionar {label}\"), { label: entity.label })"],
      ["selectAria",1413,"call:setAttribute","formatDetailCopy(isVisible\n      ? uiCopy(\"configurator.moduleDetail.deselectAria\", \"Desselecionar {label}\")\n      : uiCopy(\"configurator.moduleDetail.selectAria\", \"Selecionar {label}\"), { label: entity.label })"],
      ["selectedLabel",1417,"property:textContent","isVisible ? uiCopy(\"configurator.moduleDetail.selectedLabel\", \"Selecionado\") : uiCopy(\"configurator.moduleDetail.select\", \"Selecionar\")"],
      ["select",1417,"property:textContent","isVisible ? uiCopy(\"configurator.moduleDetail.selectedLabel\", \"Selecionado\") : uiCopy(\"configurator.moduleDetail.select\", \"Selecionar\")"],
      ["focusAria",1062,"property:alt","formatDetailCopy(uiCopy(\"configurator.moduleDetail.focusAria\", \"Recorte isolado de {title}\"), { title: product.title })"],
      ["emptyScene",1467,"property:textContent","uiCopy(\"configurator.moduleDetail.emptyScene\", \"Selecione um módulo na cena para abrir sua ficha.\")"],
      ["selected",1474,"property:textContent","formatDetailCopy(uiCopy(\"configurator.moduleDetail.selected\", \"Ficha selecionada: {title}\"), { title: product.title })"],
      ["dimensionWidth",1538,"property:textContent","` · ${product.configurationNote}`"],
      ["dimensionHeight",1538,"property:textContent","` · ${product.configurationNote}`"],
      ["dimensionDepth",1538,"property:textContent","` · ${product.configurationNote}`"],
      ["dimensionChange",1538,"property:textContent","` · ${product.configurationNote}`"],
      ["dimensionRule",1538,"property:textContent","` · ${product.configurationNote}`"],
      ["close",1501,"call:setAttribute","uiCopy(\"configurator.moduleDetail.close\", \"Fechar detalhes do módulo\")"],
      ["priceLabel",1512,"property:textContent","uiCopy(\"configurator.moduleDetail.priceLabel\", \"Valor atual na simulação\")"],
      ["panelPrice",1517,"property:textContent","product.category === \"Estrutural\"\n        ? uiCopy(\"configurator.moduleDetail.panelPrice\", \"Valor local do painel. Pedra e serviços aparecem uma única vez no resumo.\")\n        : uiCopy(\"configurator.moduleDetail.modulePrice\", \"Valor local do módulo. Pedra e serviços aparecem uma única vez no resumo.\")"],
      ["modulePrice",1517,"property:textContent","product.category === \"Estrutural\"\n        ? uiCopy(\"configurator.moduleDetail.panelPrice\", \"Valor local do painel. Pedra e serviços aparecem uma única vez no resumo.\")\n        : uiCopy(\"configurator.moduleDetail.modulePrice\", \"Valor local do módulo. Pedra e serviços aparecem uma única vez no resumo.\")"],
      ["pending",1522,"property:textContent","uiCopy(\"configurator.moduleDetail.pending\", \"Em configuração\")"],
      ["pendingDescription",1523,"property:textContent","uiCopy(\"configurator.moduleDetail.pendingDescription\", \"O valor aparece quando a tabela de trabalho estiver completa.\")"],
      ["fronts",976,"property:textContent","label"],
      ["cabinetry",976,"property:textContent","label"],
      ["axisWidth",1549,"property:textContent","label"],
      ["axisHeight",1549,"property:textContent","label"],
      ["axisDepth",1549,"property:textContent","label"],
      ["axisThickness",1549,"property:textContent","label"],
      ["dimensionSummary",1537,"property:textContent","dimensionSummary(product)"],
      ["nominalDimensions",1543,"property:textContent","uiCopy(\"configurator.moduleDetail.nominalDimensions\", \"Medidas nominais\")"],
      ["highlights",1562,"property:textContent","uiCopy(\"configurator.moduleDetail.highlights\", \"Destaques\")"],
      ["includedComponents",1568,"property:textContent","uiCopy(\"configurator.moduleDetail.includedComponents\", \"Componentes inclusos\")"],
      ["requirementUnavailable",1575,"property:textContent","uiCopy(\"configurator.moduleDetail.requirementUnavailable\", \"Indisponível enquanto o módulo estrutural necessário estiver fora da composição.\")"]
    ].map(([key, line, sink, expression]) => ({
      path: ["configurator", "moduleDetail", key], role: "fixed-configurator-copy",
      binding: "uiCopy.configurator.moduleDetail",
      evidence: "The Configurator module detail renders this fixed UI label; product titles, values and requirements remain data-backed.",
      target: { source: "app/app.js", line, sink, expression, flow: "bounded-catalog-copy-to-config-module-detail" },
    })),
    ...[
      ["priceModule",1002,"uiCopy(\"configurator.moduleDetail.priceModule\", \"Módulo\")"],
      ["priceBase",1002,"uiCopy(\"configurator.moduleDetail.priceBase\", \"Valor-base do módulo.\")"],
      ["priceFinish",1005,"uiCopy(\"configurator.moduleDetail.priceFinish\", \"Acabamento\")"],
      ["finishUnavailable",1005,"formatDetailCopy(uiCopy(\"configurator.moduleDetail.priceFinishDetail\", \"{label} · adicional percentual do módulo.\"), { label: selectedFrontFinishLabel(product) })"],
      ["priceFinishDetail",1005,"formatDetailCopy(uiCopy(\"configurator.moduleDetail.priceFinishDetail\", \"{label} · adicional percentual do módulo.\"), { label: selectedFrontFinishLabel(product) })"],
      ["priceHandle",1015,"uiCopy(\"configurator.moduleDetail.priceHandle\", \"Puxador\")"],
      ["priceAllocation",1015,"handle.label + \" · \" + allocationNote"],
      ["priceNoFronts",1015,"handle.label + \" · \" + allocationNote"],
      ["priceStone",1019,"uiCopy(\"configurator.moduleDetail.priceStone\", \"Pedra cooktop\")"],
      ["priceStoneDetail",1019,"uiCopy(\"configurator.moduleDetail.priceStoneDetail\", \"Obrigatória neste módulo.\")"]
    ].map(([key, line, expression]) => ({
      path: ["configurator", "moduleDetail", key], role: "fixed-configurator-copy",
      binding: "uiCopy.configurator.moduleDetail",
      evidence: "Module price breakdown copy reaches the rendered row; allocation notes flow through allocationNote and amounts remain calculated.",
      target: { source: "app/app.js", line, sink: "helper:appendPriceBreakdownRow", expression, flow: "bounded-catalog-copy-to-config-module-detail" },
    })),
    ...["components", "requirements"].map((kind) => ({
      path: ["viewer", "detailHeadings", kind],
      role: "detail-heading",
      binding: "uiCopy.viewer.detailHeadings",
      evidence: "The fixed Viewer heading is selected by the closed detailLayout ID set and rendered by viewer.js through the text-only element helper.",
      target: {
        source: "app/viewer/viewer.js",
        line: 144,
        sink: "helper:element",
        expression: "detailHeadingsCopy[descriptor.id]",
        flow: "bounded-catalog-copy-to-viewer-detail-heading",
      },
    })),
    ...[
      ["overview", "kicker", "app/viewer/viewer.js", 53, "helper:element", 'viewerText("overview.kicker", "{category} · Módulo {number}")\n      .replace(/\\{(category|number)\\}/g, (_, key) => String(module[key]))'],
      ["overview", "basePrice", "app/viewer/viewer.js", 72, "helper:element", 'viewerText("overview.basePrice", "Valor base do módulo")'],
      ["sections", "viewsTitle", "app/viewer/viewer.js", 175, "helper:section", 'viewerText("sections.viewsTitle", "Vistas técnicas")'],
      ["sections", "viewsDescription", "app/viewer/viewer.js", 175, "helper:section", 'viewerText("sections.viewsDescription", "Desenhos orientativos a partir das dimensões disponíveis.")'],
      ["sections", "detailsTitle", "app/viewer/viewer.js", 183, "helper:section", 'viewerText("sections.detailsTitle", "Detalhes do módulo")'],
      ["sections", "detailsDescription", "app/viewer/viewer.js", 183, "helper:section", 'viewerText("sections.detailsDescription", "Informações organizadas para consulta rápida.")'],
      ...["isometric", "side", "front"].map((key) => ["technical", key, "app/viewer/technical-views.js", 26, "property:textContent", "caption"]),
      ...["frontsConfirmed", "nominalDrawing"].map((key) => ["technical", key, "app/viewer/technical-views.js", 27, "property:textContent", 'module.frontLayout?.status === "count-confirmed" && !isSide ? copy("frontsConfirmed", "Número de frentes confirmado; proporções internas orientativas.") : copy("nominalDrawing", "Desenho proporcional · cotas nominais.")']),
      ["technical", "internal", "app/viewer/technical-views.js", 41, "property:textContent", 'copy("internal", "Vista interna")'],
      ["technical", "internalDescription", "app/viewer/technical-views.js", 42, "property:textContent", 'copy("internalDescription", "Vãos internos confirmados; medidas não representam o envelope externo.")'],
      ["technical", "focus", "app/viewer/technical-views.js", 48, "property:textContent", 'copy("focus", "Detalhe do módulo")'],
      ["technical", "focusUnavailable", "app/viewer/technical-views.js", 50, "property:textContent", 'copy("focusUnavailable", "Recorte do módulo indisponível.")'],
      ["technical", "focusAria", "app/viewer/technical-views.js", 56, "call:setAttribute", 'copy("focusAria", "Recorte isolado de {title}").replace("{title}", () => String(module.title))'],
      ["technical", "focusDescription", "app/viewer/technical-views.js", 60, "property:textContent", 'copy("focusDescription", "Recorte do módulo selecionado na cena.")'],
      ...["internalAria", "internalSegment"].map((key) => ["technical", key, "app/core/technical-drawings.js", 148, "call:setAttribute", 'ariaLabel || format(copy("internalAria", "Vista interna frontal: {segments}."), { segments: describe })']),
    ].map(([group, key, source, line, sink, expression]) => ({
      path: ["viewer", group, key], role: "fixed-viewer-copy", binding: `uiCopy.viewer.${group}`,
      evidence: group === "technical" && (key === "internalAria" || key === "internalSegment")
        ? "Viewer internalView supplies the composed label to CasaTechnicalDrawings.internalFront, which assigns it to its SVG. The sink's routeConsumers describe all routes using the shared sink; this catalog flow is confined to /viewer/."
        : "Viewer renders the fixed catalog text through the named consumer; dynamic product values remain separate.",
      target: { source, line, sink, expression, flow: "bounded-catalog-copy-to-viewer" },
    })),
  ]],
]);
const knownOptionFactoryFunctions = new Map([
  ["app/admin/admin.js::materialTargetOptions", {
    role: "admin-material-target-option-label",
    targets: [
      { line: 980, sink: "call:createTextNode", expression: "label" },
      { line: 999, sink: "property:textContent", expression: "`${title} · opções válidas`" },
    ],
  }],
  ["app/admin/admin.js::eventTriggerOptions", {
    role: "admin-event-trigger-option-label",
    targets: [{ line: 943, sink: "property:textContent", expression: "text" }],
  }],
]);
const textDataSchemas = new Map([
  ["app/landing/data.js", {
    globalName: "CASA_PUBLIC_LANDING",
    fields: [
      { path: ["title"], role: "brand-name", use: "unconsumed", evidence: [] },
      { path: ["tagline"], role: "editorial-tagline", use: "unconsumed", evidence: [] },
      { path: ["environments", "*", "name"], role: "environment-name", use: "active", evidence: ["app/landing/landing.js:87,131 -> textContent"] },
      { path: ["environments", "*", "alt"], role: "image-alternative-text", use: "active", evidence: ["app/landing/landing.js:78 -> img.alt"] },
      { path: ["environments", "*", "description"], role: "environment-description", use: "active", evidence: ["app/landing/landing.js:88,132 -> textContent"] },
      { path: ["environments", "*", "action"], role: "environment-action", use: "active", evidence: ["app/landing/landing.js:94 -> firstChild.textContent"] },
      { path: ["benefits", "*", "label"], role: "benefit-label", use: "active", evidence: ["app/landing/landing.js:37 -> textContent"] },
    ],
  }],
]);

function memberName(node) {
  if (!node || node.type !== "MemberExpression") return null;
  if (!node.computed && node.property.type === "Identifier") return node.property.name;
  if (node.computed && node.property.type === "Literal") return String(node.property.value);
  return null;
}

function objectName(node) {
  if (!node || node.type !== "MemberExpression" || node.object.type !== "Identifier") return null;
  return node.object.name;
}

function calleeName(node) {
  if (!node) return null;
  if (node.type === "Identifier") return node.name;
  return memberName(node);
}

function isErrorConstructor(node) {
  return ["Error", "TypeError"].includes(calleeName(node));
}

function sourceOf(node, source) {
  return node ? source.slice(node.start, node.end) : "";
}

function literalParts(node, parts = []) {
  if (!node || typeof node !== "object") return parts;
  if (node.type === "Literal" && typeof node.value === "string") {
    parts.push(node.value);
    return parts;
  }
  if (node.type === "TemplateElement") {
    const value = node.value?.cooked ?? node.value?.raw ?? "";
    if (value) parts.push(value);
    return parts;
  }
  if (Array.isArray(node)) {
    for (const child of node) literalParts(child, parts);
    return parts;
  }
  for (const key of Object.keys(node)) {
    if (["loc", "start", "end", "range", "raw"].includes(key)) continue;
    literalParts(node[key], parts);
  }
  return parts;
}

function fullyStatic(node) {
  if (!node) return null;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis.map((part) => part.value?.cooked ?? part.value?.raw ?? "").join("");
  }
  if (node.type === "BinaryExpression" && node.operator === "+") {
    const left = fullyStatic(node.left);
    const right = fullyStatic(node.right);
    if (left !== null && right !== null) return left + right;
  }
  return null;
}

function staticStringLeaves(node) {
  if (!node || typeof node !== "object") return [];
  if (node.type === "Literal" && typeof node.value === "string") return [node.value];
  if (node.type === "TemplateLiteral") {
    return node.quasis.map((part) => part.value?.cooked ?? part.value?.raw ?? "").filter(Boolean);
  }
  if (node.type === "ArrayExpression") {
    return node.elements.flatMap((element) => staticStringLeaves(element));
  }
  if (node.type === "ObjectExpression") {
    return node.properties.flatMap((property) => property.type === "Property"
      ? staticStringLeaves(property.value)
      : []);
  }
  if (node.type === "BinaryExpression" && node.operator === "+") {
    const value = fullyStatic(node);
    return value === null ? [...staticStringLeaves(node.left), ...staticStringLeaves(node.right)] : [value];
  }
  if (node.type === "ConditionalExpression") {
    return [...staticStringLeaves(node.consequent), ...staticStringLeaves(node.alternate)];
  }
  return [];
}

function staticStringNodes(node, path = [], output = []) {
  if (!node || typeof node !== "object") return output;
  if (node.type === "Literal" && typeof node.value === "string") {
    output.push({ node, path, value: node.value });
    return output;
  }
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    const value = node.quasis.map((part) => part.value?.cooked ?? part.value?.raw ?? "").join("");
    output.push({ node, path, value });
    return output;
  }
  if (node.type === "ArrayExpression") {
    node.elements.forEach((child, index) => staticStringNodes(child, [...path, `[${index}]`], output));
    return output;
  }
  if (node.type === "ObjectExpression") {
    node.properties.forEach((property) => {
      if (property.type !== "Property") return;
      const key = property.key.type === "Identifier"
        ? property.key.name
        : property.key.type === "Literal"
          ? String(property.key.value)
          : "?";
      staticStringNodes(property.value, [...path, key], output);
    });
    return output;
  }
  if (node.type === "ConditionalExpression") {
    staticStringNodes(node.consequent, [...path, "then"], output);
    staticStringNodes(node.alternate, [...path, "else"], output);
  } else if (node.type === "LogicalExpression") {
    staticStringNodes(node.left, [...path, "left"], output);
    staticStringNodes(node.right, [...path, "right"], output);
  } else if (node.type === "BinaryExpression" && node.operator === "+") {
    staticStringNodes(node.left, [...path, "left"], output);
    staticStringNodes(node.right, [...path, "right"], output);
  }
  return output;
}

function tupleStringNodes(node, tupleIndex, path = [], output = []) {
  if (!node || node.type !== "ArrayExpression") return output;
  node.elements.forEach((child, index) => {
    if (child?.type !== "ArrayExpression") return;
    const valueNode = child.elements[tupleIndex];
    if (valueNode) staticStringNodes(valueNode, [...path, `[${index}]`, `[${tupleIndex}]`], output);
  });
  return output;
}

function addSourceNode(file, node, sourceRole, sourceBinding, valuePath, value = null, metadata = {}) {
  const resolved = value ?? fullyStatic(node);
  if (typeof resolved !== "string" || !resolved.trim()) return;
  const location = node.loc?.start || { line: 1, column: 0 };
  sourceEntries.push({
    source: file.path,
    line: location.line + (file.lineOffset || 0),
    column: location.column + 1 + (location.line === 1 ? (file.columnOffset || 0) : 0),
    kind: "javascript-text-source",
    sink: "source:" + sourceRole,
    sourceRole,
    sourceBinding,
    valuePath,
    expression: sourceOf(node, file.source),
    value: resolved,
    literalSegments: [resolved],
    classification: "unreviewed",
    classificationHints: ["source-needs-consumer-and-domain-review"],
    consumerLinkStatus: metadata.useStatus === "active" ? "field-consumer-evidence" : "manual-consumer-review",
    ...metadata,
  });
}

function addSourceNodes(file, nodes, sourceRole, sourceBinding, metadata = {}) {
  for (const item of nodes) {
    addSourceNode(file, item.node, sourceRole, sourceBinding, item.path.join("."), item.value, metadata);
  }
}

function propertyValue(node, name) {
  if (node?.type !== "ObjectExpression") return null;
  const property = node.properties.find((item) => item.type === "Property" && !item.computed && (
    item.key.type === "Identifier" ? item.key.name === name
      : item.key.type === "Literal" && String(item.key.value) === name
  ));
  return property?.value || null;
}

function extractPath(node, path, basePath = [], output = []) {
  if (node?.type === "CallExpression" && calleeName(node.callee) === "freeze") {
    node = node.arguments[0];
  }
  if (!path.length) {
    staticStringNodes(node, basePath, output);
    return output;
  }
  const [part, ...rest] = path;
  if (part === "*") {
    if (node?.type === "ArrayExpression") {
      node.elements.forEach((child, index) => extractPath(child, rest, [...basePath, `[${index}]`], output));
    } else if (node?.type === "ObjectExpression") {
      node.properties.forEach((property) => {
        if (property.type !== "Property" || property.computed) return;
        const key = property.key.type === "Identifier"
          ? property.key.name
          : property.key.type === "Literal" ? String(property.key.value) : null;
        if (key !== null) extractPath(property.value, rest, [...basePath, key], output);
      });
    }
    return output;
  }
  const child = propertyValue(node, part);
  if (child) extractPath(child, rest, [...basePath, part], output);
  return output;
}

function bindingName(node) {
  return node?.type === "Identifier" ? node.name : null;
}

function sourceRecordPolicy(file, node, name) {
  const config = knownTextBindings.get(file.path + "::" + name);
  if (!config) return;
  if (node?.type === "CallExpression" && calleeName(node.callee) === "freeze") {
    node = node.arguments[0];
  }
  const nodes = config.policy === "pair-labels"
    ? tupleStringNodes(node, 1)
    : staticStringNodes(node);
  const metadata = {
    useStatus: "active",
    consumerEvidence: ["consumer traced during bounded source review; see valuePath and routeConsumers"],
  };
  if (config.target) metadata.consumerTargets = [config.target];
  if (config.reviewNote) metadata.reviewNote = config.reviewNote;
  addSourceNodes(file, nodes, config.role, name, metadata);
}

function visitSources(node, file) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach((child) => visitSources(child, file));
    return;
  }
  if (node.type === "ReturnStatement" && node.argument) {
    const catalogPaths = knownCatalogSourcePaths.get(file.path) || [];
    const catalogRoot = node.argument.type === "CallExpression" && calleeName(node.argument.callee) === "freeze"
      ? node.argument.arguments[0]
      : node.argument;
    for (const config of catalogPaths) {
      addSourceNodes(file, extractPath(catalogRoot, config.path), config.role, config.binding, {
        useStatus: "active",
        consumerEvidence: [config.evidence],
        consumerTargets: config.targets || [config.target],
        classificationHints: config.role === "error-message-source"
          ? ["user-visible-operational-message", "catalog-error-copy-to-admin-status"]
          : config.role === "detail-heading"
            ? ["user-visible-heading", "catalog-copy-to-viewer-detail-heading"]
            : config.role === "technical-drawing-copy"
              ? ["accessible-technical-drawing-copy", "catalog-copy-to-shared-renderer"]
              : config.role === "fixed-configurator-copy"
                ? ["user-visible-configurator-copy", ["controls", "feedback", "navigation", "valueState"].includes(config.path[1]) ? "catalog-copy-to-config-controls-feedback" : config.path[1] === "moduleDetail" ? "catalog-copy-to-config-module-detail" : config.path[1] === "moduleViews" ? "catalog-copy-to-config-module-views" : "catalog-copy-to-config-selection-summary"]
                : ["user-visible-viewer-copy", "catalog-copy-to-viewer"],
      });
    }
  }
  if (node.type === "VariableDeclarator") {
    const name = bindingName(node.id);
    if (name) {
      sourceRecordPolicy(file, node.init, name);
      const schemas = knownDataBindingSchemas.get(file.path + "::" + name) || [];
      const dataNode = node.init?.type === "CallExpression" && calleeName(node.init.callee) === "freeze"
        ? node.init.arguments[0]
        : node.init;
      for (const field of schemas) {
        const nodes = extractPath(dataNode, field.path);
        addSourceNodes(file, nodes, field.role, name, {
          useStatus: field.use,
          contentDomain: field.domain,
          reviewNote: field.reviewNote,
          consumerEvidence: field.evidence,
          consumerTargets: field.consumerTargets,
          classificationHints: ["domain-bound-text-review", ...(field.reviewNote ? ["behavior-coupled-value"] : [])],
        });
      }
    }
  }
  if (node.type === "FunctionDeclaration" && node.id?.type === "Identifier") {
    const config = knownOptionFactoryFunctions.get(file.path + "::" + node.id.name);
    if (config) {
      const returns = [];
      function findReturns(current, root = false) {
        if (!current || typeof current !== "object") return;
        if (Array.isArray(current)) {
          current.forEach((child) => findReturns(child));
          return;
        }
        if (!root && ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(current.type)) return;
        if (current.type === "ReturnStatement" && current.argument) {
          returns.push(...optionLabelNodes(current.argument));
          return;
        }
        for (const key of Object.keys(current)) {
          if (["loc", "start", "end", "range", "raw"].includes(key)) continue;
          if (current[key] && typeof current[key] === "object") findReturns(current[key]);
        }
      }
      findReturns(node.body, true);
      addSourceNodes(file, returns, config.role, node.id.name, {
        useStatus: "active",
        consumerEvidence: [`${file.path}:${node.loc?.start?.line || 1} return options used by a recognized renderer`],
        consumerTargets: config.targets,
      });
    }
  }
  if (
    node.type === "AssignmentExpression"
    && memberName(node.left) === "compactLabel"
    && memberName(node.left.object) === "dataset"
  ) {
    const location = node.loc?.start || { line: 1, column: 0 };
    const target = {
      line: location.line + (file.lineOffset || 0),
      sink: "css-generated-content:data-compact-label",
      expression: sourceOf(node.right, file.source),
    };
    const compactValueNode = node.right?.type === "MemberExpression"
      && node.right.object?.type === "ObjectExpression"
      ? node.right.object
      : node.right;
    addSourceNodes(file, staticStringNodes(compactValueNode), "compact-flow-label", "dataset.compactLabel", {
      useStatus: "active",
      contentDomain: "compact-configurator-ui-copy",
      reviewNote: "CSS ::after displays this data attribute; the full stage.label is also the button accessible name.",
      consumerEvidence: [`${file.path}:${target.line} data-compact-label is rendered through CSS generated content`],
      consumerTargets: [target],
    });
  }
  if (node.type === "AssignmentExpression" && node.left.type === "MemberExpression") {
    const name = memberName(node.left);
    if (node.left.object?.type === "Identifier" && node.left.object.name === "window" && name) {
      const schema = textDataSchemas.get(file.path);
      if (schema && name === schema.globalName) {
        const dataNode = node.right?.type === "CallExpression" && calleeName(node.right.callee) === "freeze"
          ? node.right.arguments[0]
          : node.right;
        for (const field of schema.fields) {
          const nodes = extractPath(dataNode, field.path);
          addSourceNodes(file, nodes, field.role, schema.globalName, {
            useStatus: field.use,
            consumerEvidence: field.evidence,
          });
        }
      }
    }
  }
  if (node.type === "CallExpression" && memberName(node.callee) === "forEach") {
    const array = node.callee.object;
    const callback = node.arguments[0];
    const parameter = callback?.params?.[0];
    const tupleSlot = textBoundTupleSlot(callback);
    const writesScalar = parameter?.type === "Identifier"
      && callbackWritesParameterAsText(callback.body, parameter.name);
    if (array?.type === "ArrayExpression" && (writesScalar || tupleSlot !== null)) {
      const location = node.loc?.start || { line: 1, column: 0 };
      const nodes = tupleSlot === null ? staticStringNodes(array) : tupleStringNodes(array, tupleSlot);
      const sourceRole = tupleSlot === null ? "inline-text-array" : "inline-text-tuple-label";
      const consumerTarget = knownForEachTextTargets.get(`${file.path}::${location.line}`);
      const metadata = {
        useStatus: "active",
        consumerEvidence: [`same callback writes ${tupleSlot === null ? "its first parameter" : `tuple slot ${tupleSlot}`} to a recognized DOM text property at ${file.path}:${location.line}`],
      };
      if (consumerTarget) metadata.consumerTargets = [consumerTarget];
      addSourceNodes(file, nodes, sourceRole, `forEach@${location.line}`, metadata);
    }
  }
  if (node.type === "CallExpression") {
    const name = calleeName(node.callee);
    const policies = knownSourceCallArguments.get(file.path + "::" + name) || [];
    for (const policy of policies) {
      const argument = node.arguments[policy.index];
      if (!argument) continue;
      const nodes = policy.policy === "option-labels"
        ? optionLabelNodes(argument)
        : staticStringNodes(argument);
      const location = node.loc?.start || { line: 1, column: 0 };
      addSourceNodes(file, nodes, policy.role, `${name}@${location.line}`, {
        useStatus: "active",
        consumerEvidence: [`${file.path}:${location.line} argument passed to ${name}`],
        consumerTargets: [policy.target],
      });
    }
  }
  if (node.type === "NewExpression" && isErrorConstructor(node.callee) && node.arguments[0]) {
    const messageArgument = node.arguments[0];
    const selectionOperators = [];
    function collectSelectionOperators(current) {
      if (!current || typeof current !== "object") return;
      if (Array.isArray(current)) {
        current.forEach(collectSelectionOperators);
        return;
      }
      if (current.type === "LogicalExpression" || current.type === "ConditionalExpression") {
        selectionOperators.push({
          kind: current.type === "LogicalExpression" ? "logical" : "conditional",
          operator: current.operator || "?:",
          line: current.loc?.start?.line + (file.lineOffset || 0),
          expression: sourceOf(current, file.source),
        });
      }
      for (const key of Object.keys(current)) {
        if (["loc", "start", "end", "range", "raw"].includes(key)) continue;
        const child = current[key];
        if (child && typeof child === "object") collectSelectionOperators(child);
      }
    }
    collectSelectionOperators(messageArgument);
    const sourceNodes = staticStringNodes(messageArgument);
    for (const item of sourceNodes) {
      const sourceLine = item.node.loc?.start?.line + (file.lineOffset || 0);
      const sourceKey = reviewedErrorSourceKey(file, sourceLine);
      const fallbackTargets = [
        ...(knownErrorFallbackTargets.get(sourceKey) || []),
        ...(knownBoundedServerFailureFlows.get(sourceKey) || []),
      ];
      const manualReview = knownManualErrorReviews.get(sourceKey) || {};
      const metadata = {
        useStatus: "diagnostic-or-user-message-review",
        consumerEvidence: ["no bounded display flow has been linked yet; review the catch/source boundary"],
        sourceExpression: sourceOf(messageArgument, file.source),
        selectionOperators,
        ...manualReview,
      };
      if (fallbackTargets.length) {
        metadata.classification = "diagnostic";
        metadata.classificationHints = ["error-literal-not-displayed-fixed-fallback-is-shown"];
        metadata.useStatus = "diagnostic";
        metadata.consumerLinkStatus = "fixed-fallback-only";
        metadata.consumerEvidence = fallbackTargets.map((target) => target.evidence);
        metadata.failureFallbackTargets = fallbackTargets;
      }
      addSourceNode(file, item.node, "error-message-source", calleeName(node.callee) + " constructor", item.path.join("."), item.value, metadata);
    }
  }
  if (node.type === "NewExpression") {
    const customErrorPolicy = knownCustomErrorMessages.get(file.path + "::" + calleeName(node.callee));
    const messageArgument = customErrorPolicy && node.arguments[customErrorPolicy.messageArgumentIndex];
    if (messageArgument) {
      const sourceNodes = staticStringNodes(messageArgument);
      for (const item of sourceNodes) {
        addSourceNode(file, item.node, "error-message-source", calleeName(node.callee) + " message argument", item.path.join("."), item.value, {
          useStatus: "active",
          consumerEvidence: [customErrorPolicy.evidence],
          sourceExpression: sourceOf(messageArgument, file.source),
          classificationHints: ["user-visible-operational-message"],
          consumerTargets: [customErrorPolicy.target],
        });
      }
    }
  }
  for (const key of Object.keys(node)) {
    if (["loc", "start", "end", "range", "raw"].includes(key)) continue;
    const child = node[key];
    if (child && typeof child === "object") visitSources(child, file);
  }
}

function messageSinksUsingCatchParameter(catchClause, file) {
  if (!catchClause?.param) return [];
  const catchNames = new Set(boundIdentifiers(catchClause.param));
  const targets = [];
  function catchesMessage(node) {
    if (!node || typeof node !== "object") return false;
    if (Array.isArray(node)) return node.some(catchesMessage);
    if (
      node.type === "MemberExpression"
      && memberName(node) === "message"
      && node.object?.type === "Identifier"
      && catchNames.has(node.object.name)
    ) return true;
    for (const key of Object.keys(node)) {
      if (["loc", "start", "end", "range", "raw"].includes(key)) continue;
      if (catchesMessage(node[key])) return true;
    }
    return false;
  }
  function visitCatch(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visitCatch);
      return;
    }
    if (["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(node.type)) return;
    if (node.type === "CallExpression") {
      const name = calleeName(node.callee);
      for (const index of messageHelpers.get(name) || []) {
        const argument = node.arguments[index];
        if (catchesMessage(argument)) {
          const location = node.loc?.start || { line: 1, column: 0 };
          targets.push({
            line: location.line + (file.lineOffset || 0),
            sink: "helper:" + name,
            expression: sourceOf(argument, file.source),
          });
        }
      }
    }
    for (const key of Object.keys(node)) {
      if (["loc", "start", "end", "range", "raw"].includes(key)) continue;
      const child = node[key];
      if (child && typeof child === "object") visitCatch(child);
    }
  }
  visitCatch(catchClause.body);
  return targets;
}

function linkSameTryCatchSources(ast, file) {
  function shiftedLocation(node) {
    const location = node?.loc?.start || { line: 1, column: 0 };
    return {
      line: location.line + (file.lineOffset || 0),
      column: location.column + 1 + (location.line === 1 ? (file.columnOffset || 0) : 0),
    };
  }
  function walk(node, activeCatch = null) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((child) => walk(child, activeCatch));
      return;
    }
    if (["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(node.type)) {
      walk(node.body, null);
      return;
    }
    if (node.type === "TryStatement") {
      walk(node.block, node.handler || activeCatch);
      if (node.handler) walk(node.handler.body, activeCatch);
      if (node.finalizer) walk(node.finalizer, activeCatch);
      return;
    }
    if (
      node.type === "ThrowStatement"
      && activeCatch
      && node.argument?.type === "NewExpression"
      && isErrorConstructor(node.argument.callee)
      && node.argument.arguments[0]
    ) {
      const targets = messageSinksUsingCatchParameter(activeCatch, file);
      const sourceNodes = staticStringNodes(node.argument.arguments[0]);
      for (const sourceNode of sourceNodes) {
        const location = shiftedLocation(sourceNode.node);
        const record = sourceEntries.find((item) =>
          item.source === file.path
          && item.sourceRole === "error-message-source"
          && item.line === location.line
          && item.column === location.column
          && item.expression === sourceOf(sourceNode.node, file.source)
        );
        if (record && targets.length) {
          record.sameTryCatchTargets = targets;
          record.useStatus = "active";
          record.consumerLinkStatus = "same-try-catch-candidate";
          record.consumerEvidence = targets.map((target) =>
            `Error literal in try reaches caught .message sink at ${target.source || file.path}:${target.line}`
          );
        }
      }
    }
    for (const key of Object.keys(node)) {
      if (["loc", "start", "end", "range", "raw"].includes(key)) continue;
      const child = node[key];
      if (child && typeof child === "object") walk(child, activeCatch);
    }
  }
  walk(ast);

  const functions = new Map();
  function collectFunctions(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(collectFunctions);
      return;
    }
    if (node.type === "FunctionDeclaration" && node.id?.type === "Identifier") {
      if (functions.has(node.id.name)) functions.set(node.id.name, null);
      else functions.set(node.id.name, node);
    }
    for (const key of Object.keys(node)) {
      if (["loc", "start", "end", "range", "raw"].includes(key)) continue;
      if (node[key] && typeof node[key] === "object") collectFunctions(node[key]);
    }
  }
  collectFunctions(ast);

  const awaitedCallTargets = new Map();
  function findAwaitedCalls(node, activeCatch = null) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((child) => findAwaitedCalls(child, activeCatch));
      return;
    }
    if (["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(node.type)) {
      findAwaitedCalls(node.body, null);
      return;
    }
    if (node.type === "TryStatement") {
      findAwaitedCalls(node.block, node.handler || activeCatch);
      if (node.handler) findAwaitedCalls(node.handler.body, activeCatch);
      if (node.finalizer) findAwaitedCalls(node.finalizer, activeCatch);
      return;
    }
    if (
      node.type === "AwaitExpression"
      && node.argument?.type === "CallExpression"
      && node.argument.callee.type === "Identifier"
      && activeCatch
      && functions.get(node.argument.callee.name)
    ) {
      const calledFunction = functions.get(node.argument.callee.name);
      let containsTry = false;
      function detectTry(current) {
        if (!current || typeof current !== "object") return;
        if (Array.isArray(current)) {
          current.forEach(detectTry);
          return;
        }
        if (current !== calledFunction.body && ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(current.type)) return;
        if (current.type === "TryStatement") containsTry = true;
        for (const key of Object.keys(current)) {
          if (["loc", "start", "end", "range", "raw"].includes(key)) continue;
          if (current[key] && typeof current[key] === "object") detectTry(current[key]);
        }
      }
      detectTry(calledFunction.body);
      if (!containsTry) {
        const targets = messageSinksUsingCatchParameter(activeCatch, file);
        if (targets.length) {
          const callsites = awaitedCallTargets.get(node.argument.callee.name) || [];
          callsites.push(targets);
          awaitedCallTargets.set(node.argument.callee.name, callsites);
        }
      }
    }
    for (const key of Object.keys(node)) {
      if (["loc", "start", "end", "range", "raw"].includes(key)) continue;
      if (node[key] && typeof node[key] === "object") findAwaitedCalls(node[key], activeCatch);
    }
  }
  findAwaitedCalls(ast);

  function linkAwaitedFunctionErrors(functionNode, targets) {
    function walkFunction(node) {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        node.forEach(walkFunction);
        return;
      }
      if (["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(node.type)) return;
      if (
        node.type === "ThrowStatement"
        && node.argument?.type === "NewExpression"
        && isErrorConstructor(node.argument.callee)
        && node.argument.arguments[0]
      ) {
        for (const sourceNode of staticStringNodes(node.argument.arguments[0])) {
          const location = shiftedLocation(sourceNode.node);
          const record = sourceEntries.find((item) =>
            item.source === file.path
            && item.sourceRole === "error-message-source"
            && item.line === location.line
            && item.column === location.column
            && item.expression === sourceOf(sourceNode.node, file.source)
          );
          if (record) {
            record.consumerTargets = targets.map((target) => ({
              ...target,
              flow: "same-file-awaited-call-catch",
            }));
            record.useStatus = "active";
            record.consumerLinkStatus = "same-file-awaited-call-candidate";
            record.consumerEvidence = targets.map((target) =>
              `Awaited local call reaches catch .message sink at ${file.path}:${target.line}`
            );
          }
        }
      }
      for (const key of Object.keys(node)) {
        if (["loc", "start", "end", "range", "raw"].includes(key)) continue;
        if (node[key] && typeof node[key] === "object") walkFunction(node[key]);
      }
    }
    walkFunction(functionNode.body);
  }
  for (const [functionName, callsites] of awaitedCallTargets) {
    const functionNode = functions.get(functionName);
    if (functionNode && callsites.length === 1) {
      linkAwaitedFunctionErrors(functionNode, callsites[0]);
    }
  }
}

function optionLabelNodes(node, path = [], output = []) {
  if (!node || node.type !== "ArrayExpression") return output;
  for (let index = 0; index < node.elements.length; index += 1) {
    const item = node.elements[index];
    if (item?.type !== "ArrayExpression") continue;
    if (item.elements.length > 1 && fullyStatic(item.elements[1]) !== null) {
      staticStringNodes(item.elements[1], [...path, `[${index}]`, "label"], output);
    } else {
      optionLabelNodes(item, [...path, `[${index}]`], output);
    }
  }
  return output;
}

function callbackWritesParameterAsText(node, parameterName) {
  if (!node || typeof node !== "object") return false;
  if (Array.isArray(node)) return node.some((child) => callbackWritesParameterAsText(child, parameterName));
  if (
    node.type === "AssignmentExpression"
    && textProperties.has(memberName(node.left))
    && referencedIdentifierNames(node.right).has(parameterName)
  ) return true;
  for (const key of Object.keys(node)) {
    if (["loc", "start", "end", "range", "raw"].includes(key)) continue;
    if (callbackWritesParameterAsText(node[key], parameterName)) return true;
  }
  return false;
}

function textBoundTupleSlot(callback) {
  const pattern = callback?.params?.[0];
  if (pattern?.type !== "ArrayPattern") return null;
  const usedSlots = [];
  pattern.elements.forEach((element, index) => {
    if (element?.type === "Identifier" && callbackWritesParameterAsText(callback.body, element.name)) {
      usedSlots.push(index);
    }
  });
  return usedSlots.length === 1 ? usedSlots[0] : null;
}

function referencedIdentifierNames(node, names = new Set()) {
  if (!node || typeof node !== "object") return names;
  if (Array.isArray(node)) {
    for (const child of node) referencedIdentifierNames(child, names);
    return names;
  }
  if (node.type === "Identifier") {
    names.add(node.name);
    return names;
  }
  if (node.type === "MemberExpression") {
    referencedIdentifierNames(node.object, names);
    return names;
  }
  if (node.type === "Property") {
    referencedIdentifierNames(node.value, names);
    return names;
  }
  for (const key of Object.keys(node)) {
    if (["loc", "start", "end", "range", "raw", "key"].includes(key)) continue;
    const child = node[key];
    if (child && typeof child === "object") referencedIdentifierNames(child, names);
  }
  return names;
}

function boundIdentifiers(pattern, names = []) {
  if (!pattern) return names;
  if (pattern.type === "Identifier") names.push(pattern.name);
  else if (pattern.type === "RestElement") boundIdentifiers(pattern.argument, names);
  else if (pattern.type === "AssignmentPattern") boundIdentifiers(pattern.left, names);
  else if (pattern.type === "ArrayPattern") pattern.elements.forEach((item) => boundIdentifiers(item, names));
  else if (pattern.type === "ObjectPattern") pattern.properties.forEach((item) => {
    boundIdentifiers(item.type === "RestElement" ? item.argument : item.value, names);
  });
  return names;
}

function collectConstants(ast) {
  const declarations = [];
  const loops = [];
  const scopedBindings = [];
  function collect(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(collect);
      return;
    }
    if (node.type === "VariableDeclaration") {
      declarations.push(...node.declarations.map((declaration) => ({ declaration, kind: node.kind })));
    }
    if (["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(node.type)) {
      for (const parameter of node.params) scopedBindings.push(...boundIdentifiers(parameter));
    }
    if (node.type === "CatchClause" && node.param) scopedBindings.push(...boundIdentifiers(node.param));
    if (node.type === "ForOfStatement" || node.type === "ForInStatement") loops.push(node);
    for (const key of Object.keys(node)) {
      if (["loc", "start", "end", "range", "raw"].includes(key)) continue;
      if (node[key] && typeof node[key] === "object") collect(node[key]);
    }
  }
  collect(ast);

  const nameCounts = new Map();
  for (const { declaration } of declarations) {
    for (const name of boundIdentifiers(declaration.id)) {
      nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
    }
  }
  for (const name of scopedBindings) nameCounts.set(name, (nameCounts.get(name) || 0) + 1);

  const values = new Map();
  function add(name, items) {
    if (!items.length || nameCounts.get(name) !== 1) return;
    const merged = [...new Set([...(values.get(name) || []), ...items].filter((item) => item.trim()))];
    if (merged.length <= 120) values.set(name, merged);
  }
  for (const { declaration } of declarations) {
    const directValues = staticStringLeaves(declaration.init);
    boundIdentifiers(declaration.id).forEach((name) => add(name, directValues));
  }
  for (const { declaration } of declarations) {
    if (declaration.id.type === "Identifier") continue;
    const names = boundIdentifiers(declaration.id);
    const sourceValues = [...referencedIdentifierNames(declaration.init)]
      .flatMap((name) => values.get(name) || []);
    names.forEach((name) => add(name, sourceValues));
  }
  for (const loop of loops) {
    if (loop.left.type !== "VariableDeclaration") continue;
    const names = loop.left.declarations.flatMap((item) => boundIdentifiers(item.id));
    const sourceValues = [...referencedIdentifierNames(loop.right)]
      .flatMap((name) => values.get(name) || []);
    names.forEach((name) => add(name, sourceValues));
  }
  const constantIdentifiers = new Set(declarations
    .filter(({ declaration, kind }) => kind === "const" && declaration.id.type === "Identifier")
    .map(({ declaration }) => declaration.id.name)
    .filter((name) => nameCounts.get(name) === 1 && values.has(name)));
  return { values, constantIdentifiers };
}

function collectStyleVariables(ast) {
  const names = new Set();
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (
      node.type === "VariableDeclarator"
      && node.id.type === "Identifier"
      && node.init?.type === "CallExpression"
      && calleeName(node.init.callee) === "createElement"
      && node.init.arguments[0]?.type === "Literal"
      && String(node.init.arguments[0].value).toLowerCase() === "style"
    ) {
      names.add(node.id.name);
    }
    for (const key of Object.keys(node)) {
      if (["loc", "start", "end", "range", "raw"].includes(key)) continue;
      if (node[key] && typeof node[key] === "object") visit(node[key]);
    }
  }
  visit(ast);
  return names;
}

function isMarkupOnly(value) {
  return value !== null && value.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").trim() === "";
}

function hasWordCharacter(value) {
  return /[\p{L}\p{N}]/u.test(value);
}

function addExcluded(file, node, sink, reason) {
  const location = node.loc?.start || { line: 1, column: 0 };
  excludedSinks.push({
    source: file.path,
    line: location.line + (file.lineOffset || 0),
    column: location.column + 1 + (location.line === 1 ? (file.columnOffset || 0) : 0),
    kind: "javascript-excluded-sink",
    sink,
    reason,
  });
}

function hintForSink(sink, attribute, expression, identifiers, parts, value) {
  const hints = [];
  const attr = String(attribute || "").toLowerCase();
  if (ariaReferenceAttributes.has(attr)) hints.push("non-translatable-reference");
  else if (ariaTextAttributes.has(attr) || attr === "alt") hints.push("accessibility-text");
  else if (plainTextAttributes.has(attr) || sink.includes("text") || sink.startsWith("helper:") || sink.startsWith("native-dialog:")) hints.push("visible-or-accessible-ui");
  else hints.push("review-consumer");
  if (sink.startsWith("css-generated-content:")) hints.push("visible-text-through-css-attribute");
  if (/(catalog|config|settings|stage|group|section|entity|product|service|dataset|module|item)/i.test([...identifiers].join(" "))) {
    hints.push("possible-product-or-v5-content");
  }
  if (/(error|diagnostic|validation|failure)/i.test([...identifiers].join(" "))) hints.push("possible-diagnostic");
  if (sink.includes("innerHTML") || sink.includes("insertAdjacentHTML")) hints.push("markup-needs-text-review");
  if (parts.length && !parts.some(hasWordCharacter)) {
    hints.push(value !== null || identifiers.size === 0 ? "symbol-or-icon" : "punctuation-in-dynamic-text");
  }
  return [...new Set(hints)];
}

function addEntry(file, node, sink, valueNode, attribute = null, assignmentOperator = null, targetNode = null) {
  const expression = sourceOf(valueNode, file.source);
  let value = fullyStatic(valueNode);
  const identifiers = referencedIdentifierNames(valueNode);
  const constantParts = [...identifiers].flatMap((name) => file.constantValues.get(name) || []);
  if (
    value === null
    && valueNode?.type === "Identifier"
    && file.constantIdentifiers.has(valueNode.name)
    && constantParts.length === 1
  ) {
    value = constantParts[0];
  }
  const literalSegments = [...new Set(literalParts(valueNode))];
  const constantCandidates = [...new Set(constantParts)];
  const reviewParts = [...new Set([...literalSegments, ...constantCandidates])];
  if (
    sink.startsWith("property:")
    && ["textContent", "innerText", "innerHTML"].includes(sink.slice("property:".length))
    && file.styleVariables.has(objectName(targetNode || node.left))
  ) {
    addExcluded(file, node, sink, "style-element-content");
    return;
  }
  if (sink.includes("innerHTML") && isMarkupOnly(value)) {
    addExcluded(file, node, sink, "static-markup-without-text");
    return;
  }
  if (value !== null && !value.trim()) {
    addExcluded(file, node, sink, value.length === 0 ? "empty-value-clears-sink" : "whitespace-only-sink-content");
    return;
  }
  if (value === null && reviewParts.length === 0 && !expression.trim()) return;
  const location = node.loc?.start || valueNode?.loc?.start || { line: 1, column: 0 };
  const line = location.line + (file.lineOffset || 0);
  let column = location.column + 1;
  if (location.line === 1) column += file.columnOffset || 0;
  const entry = {
    source: file.path,
    line,
    column,
    kind: "javascript-sink",
    sink,
    attribute,
    expression,
    value,
    literalSegments,
    constantCandidates,
    classification: "unreviewed",
    classificationHints: hintForSink(sink, attribute, expression, identifiers, reviewParts, value),
  };
  if (assignmentOperator && assignmentOperator !== "=") entry.assignmentOperator = assignmentOperator;
  entries.push(entry);
}

function visit(node, file) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) visit(child, file);
    return;
  }
  if (node.type === "ImportDeclaration" && node.source?.type === "Literal") {
    importEdges.push({ source: file.path, specifier: node.source.value, kind: "static-import" });
  } else if (
    (node.type === "ExportNamedDeclaration" || node.type === "ExportAllDeclaration")
    && node.source?.type === "Literal"
  ) {
    importEdges.push({ source: file.path, specifier: node.source.value, kind: "re-export" });
  } else if (node.type === "ImportExpression" && node.source?.type === "Literal") {
    importEdges.push({ source: file.path, specifier: node.source.value, kind: "dynamic-import" });
  }

  if (node.type === "AssignmentExpression") {
    const property = memberName(node.left);
    if (property === "compactLabel" && memberName(node.left.object) === "dataset") {
      addEntry(file, node, "css-generated-content:data-compact-label", node.right, "data-compact-label", node.operator);
    } else if (property && textProperties.has(property)) {
      const attribute = propertyAttributes.get(property)
        || property.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
      addEntry(file, node, "property:" + property, node.right, attribute, node.operator);
    }
  }

  if (node.type === "CallExpression") {
    const name = calleeName(node.callee);
    if (
      name === "assign"
      && node.callee.type === "MemberExpression"
      && node.callee.object.type === "Identifier"
      && node.callee.object.name === "Object"
    ) {
      const targetNode = node.arguments[0];
      for (const sourceNode of node.arguments.slice(1)) {
        if (sourceNode?.type !== "ObjectExpression") continue;
        for (const propertyNode of sourceNode.properties) {
          if (propertyNode.type !== "Property" || propertyNode.computed) continue;
          const property = propertyNode.key.type === "Identifier"
            ? propertyNode.key.name
            : propertyNode.key.type === "Literal"
              ? String(propertyNode.key.value)
              : null;
          if (!property || !textProperties.has(property)) continue;
          const attribute = propertyAttributes.get(property)
            || property.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
          addEntry(file, propertyNode, "property:" + property, propertyNode.value, attribute, null, targetNode);
        }
      }
    } else if (name === "setAttribute" || name === "setAttributeNS") {
      const attributeArgumentIndex = name === "setAttributeNS" ? 1 : 0;
      const valueArgumentIndex = name === "setAttributeNS" ? 2 : 1;
      const attribute = node.arguments[attributeArgumentIndex]?.type === "Literal"
        ? String(node.arguments[attributeArgumentIndex].value).toLowerCase()
        : null;
      const recognized = attribute && (
        ariaTextAttributes.has(attribute) || ariaReferenceAttributes.has(attribute)
        || plainTextAttributes.has(attribute) || attribute === "value"
      );
      if (recognized && node.arguments[valueArgumentIndex]) {
        addEntry(file, node, "call:" + name, node.arguments[valueArgumentIndex], attribute);
      } else if (!attribute && node.arguments[valueArgumentIndex]) {
        addEntry(file, node, "call:" + name + ":dynamic-attribute", node.arguments[valueArgumentIndex], null);
      }
    } else if (name === "createTextNode" && node.arguments[0]) {
      addEntry(file, node, "call:createTextNode", node.arguments[0]);
    } else if (name === "insertAdjacentHTML" && node.arguments[1]) {
      addEntry(file, node, "call:insertAdjacentHTML", node.arguments[1]);
    } else if (name === "insertAdjacentText" && node.arguments[1]) {
      addEntry(file, node, "call:insertAdjacentText", node.arguments[1]);
    } else if (["alert", "confirm", "prompt"].includes(name) && node.arguments[0]) {
      addEntry(file, node, "native-dialog:" + name, node.arguments[0]);
      if (name === "prompt" && node.arguments[1]) {
        addEntry(file, node, "native-dialog:prompt-default", node.arguments[1]);
      }
    } else if (["append", "prepend", "replaceChildren"].includes(name)) {
      for (const argument of node.arguments) {
        const directString = argument?.type === "Literal" && typeof argument.value === "string"
          || argument?.type === "TemplateLiteral"
          || argument?.type === "BinaryExpression" && argument.operator === "+" && literalParts(argument).length > 0
          || argument?.type === "Identifier" && file.constantIdentifiers.has(argument.name)
            && (file.constantValues.get(argument.name) || []).length > 0;
        if (directString) addEntry(file, node, "call:" + name, argument);
      }
    } else if (messageHelpers.has(name)) {
      for (const index of messageHelpers.get(name)) {
        const message = node.arguments[index];
        if (message) addEntry(file, node, "helper:" + name, message);
      }
    } else if (name === "require" && node.arguments[0]?.type === "Literal") {
      importEdges.push({ source: file.path, specifier: node.arguments[0].value, kind: "commonjs-require" });
    }
  }

  for (const key of Object.keys(node)) {
    if (["loc", "start", "end", "range", "raw"].includes(key)) continue;
    const child = node[key];
    if (child && typeof child === "object") visit(child, file);
  }
}

for (const file of input.files || []) {
  let ast = null;
  try {
    ast = parse(file.source, {
      ecmaVersion: "latest", sourceType: "module", locations: true, allowHashBang: true,
    });
  } catch (moduleError) {
    try {
      ast = parse(file.source, {
        ecmaVersion: "latest", sourceType: "script", locations: true,
        allowHashBang: true, allowReturnOutsideFunction: true,
      });
    } catch (scriptError) {
      parseErrors.push({
        source: file.path,
        line: (scriptError.loc?.line || moduleError.loc?.line || 1) + (file.lineOffset || 0),
        message: scriptError.message,
      });
    }
  }
  if (ast) {
    const constants = collectConstants(ast);
    file.constantValues = constants.values;
    file.constantIdentifiers = constants.constantIdentifiers;
    file.styleVariables = collectStyleVariables(ast);
    visit(ast, file);
    visitSources(ast, file);
    linkSameTryCatchSources(ast, file);
  }
}

process.stdout.write(JSON.stringify({ entries, sourceEntries, importEdges, parseErrors, excludedSinks }));
