(function applyConfiguratorStaticCopy() {
  "use strict";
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
})();
