(function applyConfiguratorStaticCopy() {
  "use strict";
  const theme = window.CASA_UI_THEME;
  if (!theme || typeof theme.getCopy !== "function") return;
  document.querySelectorAll("[data-config-copy]").forEach((element) => {
    element.textContent = theme.getCopy(element.dataset.configCopy, element.textContent);
  });
  document.querySelectorAll("[data-config-copy-aria]").forEach((element) => {
    element.setAttribute("aria-label", theme.getCopy(element.dataset.configCopyAria, element.getAttribute("aria-label")));
  });
})();
