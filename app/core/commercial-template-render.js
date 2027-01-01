(function registerCommercialTemplateRenderer(global) {
  "use strict";
  // Shared rendering only. The issuing contract separately requires approval.
  function createRenderer({ requireValue, id, revision, text }) {
    return function renderTemplate(template, configuration, client, financial) {
      requireValue(id(template?.id) && revision(template.revision)
        && Array.isArray(template.sections) && template.sections.length > 0
        && id(client?.id) && text(client.name), "invalid_template");
      const modules = new Set(configuration.modules.map(row => row.id));
      // Lighting is selected through scene visibility and priced as a service,
      // while ordinary services are selected through serviceIds.
      const services = new Set([...configuration.state.globalSelections.serviceIds,
        ...(configuration.globalItems || []).filter(item => item.scope === "service").map(item => item.id)]);
      const values = { clientName: client.name, campaignId: configuration.context.campaignId,
        totalBRL: new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(financial.netCents / 100) };
      const sectionIds = new Set(), clauseIds = new Set();
      const sections = template.sections.map(section => {
        requireValue(id(section?.id) && !sectionIds.has(section.id) && text(section.title)
          && Array.isArray(section.clauses), "invalid_template");
        sectionIds.add(section.id);
        const clauses = [];
        for (const clause of section.clauses) {
          requireValue(id(clause?.id) && !clauseIds.has(clause.id) && text(clause.text), "invalid_template");
          clauseIds.add(clause.id);
          // Validate every clause, including branches not selected for this contract.
          const stripped = clause.text.replace(/\{\{[a-zA-Z][a-zA-Z0-9]*\}\}/g, "");
          requireValue(!stripped.includes("{{") && !stripped.includes("}}"), "unknown_template_variable");
          const rendered = clause.text.replace(/\{\{([a-zA-Z][a-zA-Z0-9]*)\}\}/g, (_, name) => {
            requireValue(Object.hasOwn(values, name), "unknown_template_variable");
            return values[name];
          });
          const condition = clause.when;
          if (condition !== null && condition !== undefined) {
            requireValue(["module", "service"].includes(condition.kind) && id(condition.id)
              && typeof condition.present === "boolean", "invalid_clause_condition");
            const present = (condition.kind === "module" ? modules : services).has(condition.id);
            if (present !== condition.present) continue;
          }
          clauses.push({ id: clause.id, text: rendered });
        }
        return { id: section.id, title: section.title, clauses };
      });
      return { id: template.id, revision: template.revision, sections };
    };
  }
  const api = Object.freeze({ createRenderer });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.CasaCommercialTemplateRenderer = api;
})(globalThis);
