(function applyAccessCopy() {
  "use strict";
  const theme = window.CASA_UI_THEME;
  if (!theme || typeof theme.getCopy !== "function") return;
  document.querySelectorAll("[data-access-copy]").forEach((element) => {
    element.textContent = theme.getCopy(element.dataset.accessCopy, element.textContent);
  });
})();
