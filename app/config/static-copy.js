(function applyConfiguratorStaticCopy() {
  "use strict";
  const catalog = window.CASA_EM_MODULOS_CATALOG;
  if (catalog) {
    for (const [selector, key, items, idKey] of [
      ["[data-config-catalog-service]", "configCatalogService", catalog.services, "id"],
      ["[data-config-catalog-accessory]", "configCatalogAccessory", catalog.accessories, "entityId"]
    ]) {
      document.querySelectorAll(selector).forEach((element) => {
        const item = items?.find((entry) => entry[idKey] === element.dataset[key]);
        if (!item) {
          element.hidden = true;
          const input = element.querySelector("input");
          if (input) input.disabled = true;
          return;
        }
        const title = element.querySelector("[data-config-catalog-title]");
        const description = element.querySelector("[data-config-catalog-description]");
        if (title) title.textContent = item.title || "";
        if (description) description.textContent = [item.description, ...(item.requirements || [])].filter(Boolean).join(" ");
      });
    }
  }
  const theme = window.CASA_UI_THEME;
  if (!theme || typeof theme.getCopy !== "function") return;
  document.querySelectorAll("[data-config-copy]").forEach((element) => {
    element.textContent = theme.getCopy(element.dataset.configCopy, element.textContent);
  });
  for (const [selector, key, attribute] of [
    ["[data-config-copy-aria]", "configCopyAria", "aria-label"],
    ["[data-config-copy-title]", "configCopyTitle", "title"],
    ["[data-config-copy-alt]", "configCopyAlt", "alt"]
  ]) {
    document.querySelectorAll(selector).forEach((element) => {
      element.setAttribute(attribute, theme.getCopy(element.dataset[key], element.getAttribute(attribute)));
    });
  }
  document.title = theme.getCopy("configurator.shell.documentTitle", document.title);
})();
