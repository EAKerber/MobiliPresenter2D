const tabList = document.querySelector(".admin-tabs[role='tablist']:not(.admin-tabs--nested)");

if (tabList) {
  const tabs = [...tabList.querySelectorAll('[role="tab"][data-admin-tab]')];

  const syncTabStops = () => {
    const selected = tabs.find((tab) => tab.getAttribute("aria-selected") === "true") || tabs[0];
    tabs.forEach((tab) => {
      tab.tabIndex = tab === selected ? 0 : -1;
    });
  };

  syncTabStops();
  tabList.addEventListener("click", syncTabStops);
  tabList.addEventListener("keydown", (event) => {
    const current = event.target.closest('[role="tab"][data-admin-tab]');
    if (!current || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;

    event.preventDefault();
    const currentIndex = tabs.indexOf(current);
    const offset = event.key === "ArrowRight" ? 1 : -1;
    const nextIndex = (currentIndex + offset + tabs.length) % tabs.length;
    const next = tabs[nextIndex];
    next.click();
    next.focus();
  });
}
