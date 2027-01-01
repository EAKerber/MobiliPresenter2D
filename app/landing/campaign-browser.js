(function () {
  "use strict";
  const api = window.CasaPublicCampaignContext;
  if (!api) return;
  let host = document.getElementById("campaignBrowser");
  if (!host && document.documentElement.hasAttribute("data-campaign-context")) {
    host = document.createElement("section"); host.id = "campaignBrowser"; host.className = "campaign-browser";
    host.setAttribute("aria-label", "Trocar campanha");
    host.innerHTML = '<h2>Trocar campanha</h2><form><label>Nome, endereço ou CEP <input type="search" maxlength="160"></label><button type="submit">Buscar</button></form><div class="campaign-fields"><label>Campanha <select data-campaign disabled></select></label><label>Ambiente ou unidade <select data-room disabled></select></label></div><p data-address></p><p role="status"></p><div class="campaign-links"><a data-viewer hidden>Ver módulos</a><a data-config hidden>Configurar</a></div>';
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
    address.textContent = (chosen?.addresses || []).map(a => [a.street, a.number, a.city, a.region, a.postalCode].filter(Boolean).join(", ")).join(" · ");
    const context = chosen?.contexts[Number(room.value)];
    if (!context) { viewer.hidden = config.hidden = true; return; }
    const query = api.query({ campaignId: chosen.id, roomId: context.roomId, unitId: context.unitId });
    viewer.href = "/viewer/?" + query; config.href = "/config/?" + query;
    viewer.hidden = config.hidden = false;
  }
  function rooms() {
    room.replaceChildren();
    const row = records.find(item => item.id === campaign.value);
    (row?.contexts || []).forEach((context, index) => option(room, String(index),
      context.roomId + (context.unitId ? " · " + context.unitId : "")));
    room.disabled = !row?.contexts.length; links();
  }
  async function load() {
    const current = ++generation;
    controller?.abort(); controller = new AbortController();
    campaign.disabled = room.disabled = true; viewer.hidden = config.hidden = true;
    status.textContent = "Buscando campanhas…";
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
      campaign.replaceChildren(); records.forEach(row => option(campaign, row.id, row.name));
      const currentContext = api.selection(location.search);
      if (currentContext && records.some(row => row.id === currentContext.campaignId)) campaign.value = currentContext.campaignId;
      campaign.disabled = !records.length; rooms();
      if (currentContext) {
        const row = records.find(item => item.id === campaign.value);
        const index = row?.contexts.findIndex(c => c.roomId === currentContext.roomId && (c.unitId ?? null) === currentContext.unitId);
        if (index >= 0) { room.value = String(index); links(); }
      }
      status.textContent = records.length ? "Selecione campanha e ambiente." : "Nenhuma campanha disponível.";
    } catch (error) {
      if (current === generation && error.name !== "AbortError") status.textContent = "Campanhas temporariamente indisponíveis.";
    }
  }
  host.hidden = false;
  host.querySelector("form").addEventListener("submit", event => { event.preventDefault(); load(); });
  campaign.addEventListener("change", rooms); room.addEventListener("change", links);
  load();
})();
