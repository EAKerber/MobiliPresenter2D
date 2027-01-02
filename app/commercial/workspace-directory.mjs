const listButton = document.getElementById("listWorkspaces");
const nextButton = document.getElementById("nextWorkspaces");
const status = document.getElementById("workspaceDirectoryStatus");
const list = document.getElementById("workspaceDirectoryList");
let offset = null, busy = false;

async function load(append = false) {
  if (busy || (append && offset === null)) return;
  busy = true; listButton.disabled = nextButton.disabled = true;
  if (!append) { offset = null; list.replaceChildren(); nextButton.hidden = true; }
  status.textContent = "Buscando configurações autorizadas…";
  try {
    const response = await fetch("/api/campaign-configurator?list=1&offset=" + (append ? offset : 0),
      { credentials: "same-origin", cache: "no-store" });
    if (response.status === 401 || response.status === 403) {
      list.replaceChildren(); offset = null; nextButton.hidden = true;
      status.textContent = "Entre com uma conta autorizada a configurar campanhas.";
      return;
    }
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (data.ok !== true || !Array.isArray(data.workspaces)
      || !(data.nextOffset === null || Number.isSafeInteger(data.nextOffset) && data.nextOffset >= 0)) throw new Error();
    for (const row of data.workspaces) {
      if (!row || typeof row.campaignId !== "string" || typeof row.campaignName !== "string"
        || typeof row.roomId !== "string" || typeof row.collectionId !== "string"
        || !Number.isSafeInteger(row.collectionRevision) || row.collectionRevision < 1
        || !(row.unitId === null || typeof row.unitId === "string")) throw new Error();
    }
    for (const row of data.workspaces) {
      const params = new URLSearchParams({ campaignId: row.campaignId, roomId: row.roomId,
        collectionId: row.collectionId, collectionRevision: String(row.collectionRevision) });
      if (row.unitId !== null) params.set("unitId", row.unitId);
      const item = document.createElement("li"), link = document.createElement("a");
      link.href = "/config/?" + params;
      link.textContent = [row.campaignName, row.roomId, row.unitId, row.collectionId + " (" + row.collectionRevision + ")"]
        .filter(Boolean).join(" · ");
      item.append(link); list.append(item);
    }
    offset = data.nextOffset; nextButton.hidden = offset === null;
    status.textContent = list.childElementCount ? "Configurações autorizadas carregadas." : "Nenhuma configuração disponível.";
  } catch { status.textContent = "Não foi possível carregar as configurações. Tente novamente."; }
  finally { busy = false; listButton.disabled = nextButton.disabled = false; }
}
listButton.addEventListener("click", () => load());
nextButton.addEventListener("click", () => load(true));
