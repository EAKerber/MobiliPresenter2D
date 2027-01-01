const groups = Object.freeze({
  management: ["stages", "rules", "campaigns"],
  commercial: ["pricing", "commercial-resources"],
  technical: ["objects", "finishes"]
});
const sectionGroup = new Map(Object.entries(groups).flatMap(([group, sections]) => sections.map(section => [section, group])));
const storageKey = "casa-admin-favorite-sections-v1";
let baseline = null;
let readModel = () => null;

export function markAdminDraftBaseline(model, getModel) {
  baseline = model ? JSON.stringify(model) : null;
  if (getModel) readModel = getModel;
  refreshDraftStatus();
}

export function hasAdminDraft() {
  const model = readModel();
  return Boolean(model && baseline !== null && (
    JSON.stringify(model) !== baseline ||
    document.querySelector("#editorPanel [aria-invalid='true']")
  ));
}

function refreshDraftStatus() {
  const status = document.querySelector("[data-admin-draft-status]");
  if (!status) return;
  const dirty = hasAdminDraft();
  status.hidden = !dirty;
  if (dirty) status.textContent = window.CASA_UI_COPY.admin.shell.adminNavigation.unsaved;
}

function initializeNavigation() {
  const root = document.querySelector("[data-admin-navigation]");
  const list = document.querySelector("#adminSectionNavigation");
  if (!root || !list) return;
  const copy = window.CASA_UI_COPY.admin.shell.adminNavigation;
  const tabs = [...list.querySelectorAll("[data-admin-tab]")];
  const groupButtons = [...root.querySelectorAll("[data-admin-group]")];
  const favoriteToggle = root.querySelector("[data-admin-favorite-toggle]");
  const favoriteList = root.querySelector("[data-admin-favorites]");
  const collapse = root.querySelector("[data-admin-nav-collapse]");
  let activeGroup = "management";
  let expanded = true;
  let favorites = [];
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
    if (Array.isArray(saved)) favorites = [...new Set(saved.filter(id => sectionGroup.has(id)))];
  } catch { /* Storage is optional. */ }

  function activeTab() {
    return tabs.find(tab => tab.getAttribute("aria-selected") === "true") || tabs[0];
  }
  function setGroup(group) {
    if (!groups[group]) return;
    activeGroup = group;
    for (const button of groupButtons) button.setAttribute("aria-pressed", String(button.dataset.adminGroup === group));
    for (const tab of tabs) tab.hidden = sectionGroup.get(tab.dataset.adminTab) !== group;
    list.dispatchEvent(new Event("admin-navigation-change"));
  }
  function setExpanded(value) {
    expanded = value;
    list.hidden = !value;
    collapse.setAttribute("aria-expanded", String(value));
    collapse.textContent = value ? copy.collapse : copy.expand;
  }
  function selectSection(id) {
    const tab = tabs.find(item => item.dataset.adminTab === id);
    if (!tab) return;
    setExpanded(true);
    setGroup(sectionGroup.get(id));
    tab.click();
  }
  function renderFavorites() {
    const selected = activeTab()?.dataset.adminTab;
    const isFavorite = favorites.includes(selected);
    favoriteToggle.textContent = isFavorite ? copy.unfavorite : copy.favorite;
    favoriteToggle.setAttribute("aria-pressed", String(isFavorite));
    favoriteList.replaceChildren();
    favoriteList.hidden = favorites.length === 0;
    if (!favorites.length) return;
    const label = document.createElement("span");
    label.textContent = copy.favorites;
    favoriteList.append(label);
    for (const id of favorites) {
      const tab = tabs.find(item => item.dataset.adminTab === id);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "text-button";
      button.textContent = tab.textContent;
      button.addEventListener("click", () => { selectSection(id); tab.focus(); });
      favoriteList.append(button);
    }
  }
  function toggleFavorite(id) {
    if (!sectionGroup.has(id)) return;
    favorites = favorites.includes(id) ? favorites.filter(item => item !== id) : [...favorites, id];
    try { localStorage.setItem(storageKey, JSON.stringify(favorites)); } catch { /* Keep the current session usable. */ }
    renderFavorites();
  }

  for (const tab of tabs) {
    const id = tab.dataset.adminTab;
    tab.id ||= "admin-tab-" + id;
    const panel = document.querySelector('[data-admin-panel="' + id + '"]');
    if (panel) {
      panel.id ||= "admin-panel-" + id;
      panel.setAttribute("aria-labelledby", tab.id);
      tab.setAttribute("aria-controls", panel.id);
    }
  }
  const nestedTabs = [...document.querySelectorAll("[data-object-tab]")];
  for (const tab of nestedTabs) {
    const id = tab.dataset.objectTab;
    tab.id ||= "object-tab-" + id;
    const panel = document.querySelector('[data-object-panel="' + id + '"]');
    if (panel) {
      panel.id ||= "object-panel-" + id;
      panel.setAttribute("aria-labelledby", tab.id);
      tab.setAttribute("aria-controls", panel.id);
    }
  }
  for (const button of groupButtons) button.addEventListener("click", () => {
    setExpanded(true);
    const group = button.dataset.adminGroup;
    if (sectionGroup.get(activeTab()?.dataset.adminTab) !== group) selectSection(groups[group][0]);
    else setGroup(group);
  });
  // Existing editor shortcuts may activate a tab directly from another group.
  list.addEventListener("click", event => {
    const tab = event.target.closest("[data-admin-tab]");
    if (tab) setGroup(sectionGroup.get(tab.dataset.adminTab));
  }, true);
  list.addEventListener("click", () => queueMicrotask(renderFavorites));
  collapse.addEventListener("click", () => setExpanded(!expanded));
  favoriteToggle.addEventListener("click", () => toggleFavorite(activeTab()?.dataset.adminTab));

  let pressTimer = null;
  let pressTarget = null;
  let pressStart = null;
  let suppressClick = null;
  function cancelPress() {
    if (pressTimer !== null) clearTimeout(pressTimer);
    pressTimer = null;
    pressTarget = null;
    pressStart = null;
  }
  list.addEventListener("pointerdown", event => {
    suppressClick = null;
    cancelPress();
    const tab = event.target.closest("[data-admin-tab]");
    if (!tab || event.pointerType !== "touch") return;
    pressTarget = tab;
    pressStart = [event.clientX, event.clientY];
    pressTimer = setTimeout(() => {
      suppressClick = tab;
      toggleFavorite(tab.dataset.adminTab);
      cancelPress();
    }, 650);
  });
  list.addEventListener("pointermove", event => {
    if (pressStart && Math.hypot(event.clientX - pressStart[0], event.clientY - pressStart[1]) > 10) cancelPress();
  });
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) list.addEventListener(type, cancelPress);
  list.addEventListener("contextmenu", event => { if (pressTarget || suppressClick) event.preventDefault(); });
  list.addEventListener("click", event => {
    if (suppressClick && event.target.closest("[data-admin-tab]") === suppressClick) {
      suppressClick = null;
      event.preventDefault();
      event.stopImmediatePropagation();
    } else suppressClick = null;
  }, true);

  for (const type of ["input", "change", "click"]) document.querySelector("#editorPanel")?.addEventListener(type, () => queueMicrotask(refreshDraftStatus));
  window.addEventListener("beforeunload", event => {
    if (!hasAdminDraft()) return;
    event.preventDefault();
    event.returnValue = "";
  });
  setGroup(activeGroup);
  setExpanded(true);
  renderFavorites();
  queueMicrotask(renderFavorites); // Editor copy is populated by the main bundle.
}
initializeNavigation();
