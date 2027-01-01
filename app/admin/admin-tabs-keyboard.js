function enableArrowTabs(tabList, tabSelector) {
  if (!tabList) return;
  const tabs = [...tabList.querySelectorAll('[role="tab"]' + tabSelector)];
  const visibleTabs = () => tabs.filter(tab => !tab.hidden);
  const syncTabStops = () => {
    const visible = visibleTabs();
    const selected = visible.find(tab => tab.getAttribute("aria-selected") === "true") || visible[0];
    tabs.forEach(tab => { tab.tabIndex = tab === selected ? 0 : -1; });
  };
  syncTabStops();
  tabList.addEventListener("click", syncTabStops);
  tabList.addEventListener("admin-navigation-change", syncTabStops);
  tabList.addEventListener("keydown", event => {
    const current = event.target.closest('[role="tab"]' + tabSelector);
    if (!current || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const visible = visibleTabs();
    const index = visible.indexOf(current);
    if (index < 0) return;
    event.preventDefault();
    const next = event.key === "Home" ? visible[0] : event.key === "End" ? visible[visible.length - 1] :
      visible[(index + (event.key === "ArrowRight" ? 1 : -1) + visible.length) % visible.length];
    next.click();
    next.focus();
  });
}
enableArrowTabs(document.querySelector(".admin-tabs[role='tablist']:not(.admin-tabs--nested)"), "[data-admin-tab]");
enableArrowTabs(document.querySelector(".admin-tabs--nested[role='tablist']"), "[data-object-tab]");
