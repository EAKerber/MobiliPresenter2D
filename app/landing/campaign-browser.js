(function () {
  "use strict";
  const api = window.CasaPublicCampaignContext;
  if (!api) return;
  const copy = window.CASA_UI_COPY?.publicPages?.home?.campaignBrowser;
  if (!copy) return;
  let host = document.getElementById("campaignBrowser");
  if (!host && document.documentElement.hasAttribute("data-campaign-context")) {
    host = document.createElement("section"); host.id = "campaignBrowser"; host.className = "campaign-browser";
    host.setAttribute("aria-label", copy.switchHeading);
    host.innerHTML = '<h2></h2><form><label><span data-copy="searchLabel"></span> <input type="search" maxlength="160"></label><button type="submit" data-copy="search"></button></form><div class="campaign-fields"><label><span data-copy="campaign"></span> <select data-campaign disabled></select></label><label><span data-copy="room"></span> <select data-room disabled></select></label></div><p data-address></p><p role="status"></p><div class="campaign-links"><a data-viewer data-copy="viewer" hidden></a><a data-config data-copy="configure" hidden></a></div>';
    host.querySelector("h2").textContent = copy.switchHeading;
    for (const element of host.querySelectorAll("[data-copy]")) element.textContent = copy[element.dataset.copy];
    document.querySelector(".campaign-workspace").before(host);
  }
  if (!host) return;
  const search = host.querySelector("input"), campaign = host.querySelector("[data-campaign]");
  const room = host.querySelector("[data-room]"), status = host.querySelector("[role=status]");
  const viewer = host.querySelector("[data-viewer]"), config = host.querySelector("[data-config]");
  let records = [], generation = 0, controller;
  function option(select, value, label) {
    const item = document.createElement("option"); item.value = value; item.textContent = label; select.append(item);
  }
  function links() {
    const chosen = records.find(row => row.id === campaign.value);
    const address = host.querySelector("[data-address]") || (() => {
      const node = document.createElement("p"); node.dataset.address = ""; status.before(node); return node;
    })();
    const context = room.value === "" ? null : chosen?.contexts[Number(room.value)];
    const selectedAddress = chosen?.addresses?.find(a => a.id === context?.addressId);
    address.textContent = selectedAddress ? [selectedAddress.street, selectedAddress.number, selectedAddress.city, selectedAddress.region, selectedAddress.postalCode].filter(Boolean).join(", ") : "";
    if (!context) { viewer.hidden = config.hidden = true; return; }
    const alternatives = chosen.contexts.filter(c => c.roomId === context.roomId && c.unitId === context.unitId);
    const query = api.query({ campaignId: chosen.id, roomId: context.roomId, unitId: context.unitId,
      ...(alternatives.length > 1 ? { collectionId: context.collectionId, collectionRevision: context.collectionRevision } : {}) });
    viewer.href = "/viewer/?" + query; config.href = "/config/?" + query;
    viewer.hidden = config.hidden = false;
  }
  function rooms() {
    room.replaceChildren();
    option(room, "", copy.room);
    const row = records.find(item => item.id === campaign.value);
    (row?.contexts || []).forEach((context, index) => option(room, String(index), [
      context.developmentName || context.developmentId,
      context.towerId && copy.tower + " " + context.towerId,
      context.floorPlanId && copy.floor + " " + context.floorPlanId,
      context.roomId,
      context.unitId && copy.unit + " " + context.unitId,
      context.collectionId && copy.collection + " " + context.collectionId + " (" + context.collectionRevision + ")"
    ].filter(Boolean).join(" · ")));
    room.disabled = !row?.contexts.length; links();
  }
  async function load() {
    const current = ++generation;
    controller?.abort(); controller = new AbortController();
    records = [];
    campaign.replaceChildren(); room.replaceChildren();
    campaign.disabled = room.disabled = true; viewer.hidden = config.hidden = true;
    viewer.removeAttribute("href"); config.removeAttribute("href");
    host.querySelector("[data-address]")?.replaceChildren();
    status.textContent = copy.loading;
    try {
      const response = await fetch("/api/public-campaigns?q=" + encodeURIComponent(search.value.trim().slice(0,160)),
        { cache: "no-store", credentials: "same-origin", signal: controller.signal });
      if (!response.ok) throw new Error("unavailable");
      const data = await response.json();
      if (!Array.isArray(data.campaigns) || (data.ok !== undefined && data.ok !== true)) throw new Error("invalid");
      if (current !== generation) return;
      records = data.campaigns.filter(row => typeof row.id === "string" && typeof row.name === "string"
        && Array.isArray(row.contexts) && row.contexts.length
        && row.contexts.every(c => typeof c.roomId === "string" && (c.unitId === null || typeof c.unitId === "string")));
      campaign.replaceChildren(); option(campaign, "", copy.campaign); records.forEach(row => option(campaign, row.id, row.name));
      let currentContext = null;
      try { currentContext = api.selection(location.search); }
      catch { /* An invalid URL must not prevent selecting a valid context. */ }
      if (currentContext && records.some(row => row.id === currentContext.campaignId)) campaign.value = currentContext.campaignId;
      campaign.disabled = !records.length; rooms();
      if (currentContext) {
        const row = records.find(item => item.id === campaign.value);
        const matches = (row?.contexts || []).map((c, i) => ({ c, i })).filter(({ c }) => c.roomId === currentContext.roomId &&
          (c.unitId ?? null) === currentContext.unitId && (currentContext.collectionId == null ||
          (c.collectionId === currentContext.collectionId && c.collectionRevision === currentContext.collectionRevision)));
        const index = matches.length === 1 ? matches[0].i : -1;
        if (index >= 0) { room.value = String(index); links(); }
      }
      status.textContent = records.length ? copy.select : copy.empty;
    } catch (error) {
      if (current === generation && error.name !== "AbortError") status.textContent = copy.unavailable;
    }
  }
  host.hidden = false;
  host.querySelector("form").addEventListener("submit", event => { event.preventDefault(); load(); });
  campaign.addEventListener("change", rooms); room.addEventListener("change", links);
  load();
})();
