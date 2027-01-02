import { mountClientDirectory } from "./client-directory.mjs";
import { getUser } from "@netlify/identity";
import { createCommercialClient, discountToBps, moneyBRL, contractPrintReferences, negotiationEventLabels, contractScopeLines, compareContractSnapshots, confirmedSaleSummary, hasUnsavedCommercialDraft, canRecoverClientEdit } from "./commercial-client.mjs";
import { normalizeSelection, selectionFromNegotiation, readCommercialSelection, clearCommercialSelection } from "./selection-handoff.mjs";

const $ = id => document.getElementById(id);
const api = createCommercialClient();
let current = null, staged = readCommercialSelection(), busy = false, signedIn = false, uncertain = false;
const staleDrafts = new Set();
let pendingCreate = null;
let clientConflict = null;
let preferredContractId = null;
function createRequestKey() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}
const resetClientDirectory=mountClientDirectory({target:document.getElementById("clientId"),
  getCampaignId:()=>staged?.campaignId || current?.configuration?.context?.campaignId || ""});
// Reuse the authorized directory for the negotiation-list client filter.
const resetFilterDirectory=mountClientDirectory({target:document.getElementById("filterClient"),
  getCampaignId:()=>document.getElementById("filterCampaign").value.trim()});
document.getElementById("filterCampaign").addEventListener("input",()=>{
  resetFilterDirectory();document.getElementById("filterClient").value="";
});


const field = id => $(id).value.trim();
const selected = () => current?.contracts?.find(item => item.id === $("contractSelect").value);
function node(tag, text) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}
function fillDocument(target, contract) {
  target.replaceChildren();
  if (!contract) return;
  target.append(node("h2", "Contrato " + contract.id),
    node("p", contract.client.name + " · " + new Date(contract.issuedAt).toLocaleDateString("pt-BR")));
  const references = contractPrintReferences(contract);
  if (references.length) target.append(node("p", references.join(" · ")));
  for (const section of contract.document.sections) {
    const group = node("section");
    group.append(node("h3", section.title));
    for (const clause of section.clauses) group.append(node("p", clause.text));
    target.append(group);
  }
  const scope = contractScopeLines(contract);
  if (scope.length) {
    const section = node("section"), list = node("ul");
    section.append(node("h3", "Escopo contratado"));
    for (const line of scope) list.append(node("li", line));
    section.append(list); target.append(section);
  }
  target.append(node("p", "Valor bruto: " + moneyBRL(contract.financial.grossCents)),
    node("p", "Desconto: " + moneyBRL(contract.financial.discountCents)),
    node("p", "Valor final: " + moneyBRL(contract.financial.netCents)));
}
function render() {
  $("selectionStatus").textContent = staged
    ? "Configuração recebida · Campanha " + staged.campaignId + " · Ambiente " + staged.roomId
    : "Sem nova configuração. Prepare uma no configurador ou importe uma seleção.";
  $("clearSelection").disabled = busy || !staged;
  $("save").textContent = current ? "Salvar revisão" : "Criar negociação";
  $("save").disabled = busy || uncertain || !signedIn || (current ? current.state !== "draft" : !staged);
  $("sellerLabel").hidden = !!current;
  $("detail").hidden = !current;
  if (!current) return;
  $("summary").textContent = current.id + " · Revisão " + current.revision + " · "
    + ({ draft: "Rascunho", issued: "Emitida", sold: "Vendida" }[current.state] || current.state)
    + (current.client ? " · " + current.client.name : "");
  const summary = $("configurationSummary"), configuration = current.configuration;
  summary.replaceChildren();
  if (configuration) {
    const context = configuration.context;
    summary.append(node("h3", "Configuração validada"),
      node("p", "Campanha " + context.campaignId + " · Ambiente " + context.roomId
        + (context.unitId ? " · Unidade " + context.unitId : "")),
      node("p", "Revisões da campanha " + context.campaignRevision + ", coleção " + context.collectionRevision
        + " e preços " + context.priceBookRevision));
    const list = node("ul");
    for (const module of configuration.modules || []) list.append(node("li", module.id + " · " + moneyBRL(module.totalCents)));
    for (const item of configuration.globalItems || []) list.append(node("li", item.id + " · " + moneyBRL(item.cents)));
    summary.append(list, node("p", "Estimativa total: " + moneyBRL(configuration.totalCents)));
  }
  const stale = current.state === "draft" && staleDrafts.has(current.id);
  $("staleNotice").hidden = !stale;
  $("refreshDraft").hidden = !stale;
  $("refreshDraft").disabled = busy || uncertain || !selectionFromNegotiation(current) || !current.client?.id;
  $("recoverClientEdit").hidden = !clientConflict || clientConflict.base.id !== current.id;
  $("recoverClientEdit").disabled = busy || uncertain;
  const unsaved = hasUnsavedCommercialDraft(current, field("clientId"), staged);
  $("unsavedDraftNotice").hidden = !unsaved;
  $("issue").disabled = busy || uncertain || stale || unsaved || current.state !== "draft";
  $("reopen").disabled = busy || uncertain || current.state !== "issued";
  $("confirm").disabled = busy || uncertain || current.state !== "issued";
  $("clientId").disabled = busy || current.state !== "draft";
  const receipt = $("saleReceipt"), sale = confirmedSaleSummary(current);
  receipt.replaceChildren(); receipt.hidden = !sale;
  if (sale) receipt.append(node("h3","Venda confirmada · " + sale.id),
    node("p","Contrato " + sale.contractId + " · " + new Date(sale.confirmedAt).toLocaleString("pt-BR")),
    node("p","Valor final " + moneyBRL(sale.netCents)));
  const previous = $("contractSelect").value;
  $("contractSelect").replaceChildren();
  for (const contract of current.contracts || []) {
    const option = node("option", contract.id);
    option.value = contract.id;
    $("contractSelect").append(option);
  }
  const requested = (current.contracts || []).some(c => c.id === preferredContractId) ? preferredContractId : null;
  $("contractSelect").value = requested || ((current.contracts || []).some(c => c.id === previous)
    ? previous : (current.currentContractId || current.contracts?.at(-1)?.id || ""));
  preferredContractId = null;
  $("print").disabled = !selected();
  fillDocument($("documentPreview"), selected());
  const comparison = $("contractComparison");
  comparison.replaceChildren();
  const latest = current.contracts?.find(c => c.id === current.currentContractId)
    || current.contracts?.at(-1);
  const diff = compareContractSnapshots(selected(), latest);
  comparison.hidden = !diff;
  if (diff) {
    comparison.append(node("h3", "Comparação com " + latest.id),
      node("p", "Diferença no valor final: " + moneyBRL(diff.netDifference)));
    const changes = node("ul");
    for (const row of diff.changes) {
      const separator = row.key.indexOf(":"); const kind = row.key.slice(0, separator), id = row.key.slice(separator + 1);
      changes.append(node("li", (kind === "module" ? "Módulo " : "Item adicional ") + id + " · "
        + (row.from === null ? "Incluído" : row.to === null ? "Removido" : "Valor alterado")
        + " · " + (row.from === null ? "—" : moneyBRL(row.from)) + " → " + (row.to === null ? "—" : moneyBRL(row.to))));
    }
    if (diff.changes.length) comparison.append(changes);
    if (diff.documentChanges.length) {
      comparison.append(node("h4", "Alterações no texto do contrato"));
      const documents = node("ul");
      for (const row of diff.documentChanges) {
        const item = node("li", row.key + " · " + (row.from === null ? "Incluído" : row.to === null ? "Removido" : "Alterado"));
        if (row.from !== null) item.append(node("p", "Anterior: " + row.from));
        if (row.to !== null) item.append(node("p", "Atual: " + row.to));
        documents.append(item);
      }
      comparison.append(documents);
    }
  }
  const history = $("eventHistory"); history.replaceChildren();
  for (const label of negotiationEventLabels(current.events)) history.append(node("li", label));
}
function message(text) { $("status").textContent = text; }
const errors = {
  unauthorized: "Entre na sua conta para continuar.",
  forbidden: "Sua conta não tem acesso a esta operação.",
  negotiation_unavailable: "Negociação não encontrada ou sem acesso.",
  revision_conflict: "A negociação mudou. Abra novamente antes de continuar.",
  configuration_unavailable: "A configuração não está disponível para esta campanha.",
  configuration_stale: "A configuração mudou. Atualize o rascunho antes de emitir.",
  client_unavailable: "Cliente indisponível para esta campanha.",
  seller_unavailable: "Informe um vendedor ativo autorizado para a campanha.",
  template_unavailable: "Modelo aprovado indisponível para esta campanha.",
  discount_not_allowed: "Desconto fora da política aprovada."
};
async function run(action, input, { refresh = false, contractId = null, sale = false } = {}) {
  if (busy || !signedIn) return;
  // An unrelated read cannot resolve a creation whose response was lost.
  // Retrying the original key or explicitly abandoning it is required.
  if (uncertain && pendingCreate && action !== "create") {
    message("Confirme a criação anterior antes de abrir outra negociação.");
    return;
  }
  let focusDocument = false;
  busy = true; render();
  message("Aguarde…");
  try {
    const result = await api.request(action, input);
    clientConflict = null;
    current = result;
    const requestedId = sale ? result.sale?.contractId || null : contractId;
    focusDocument = Boolean(requestedId && result.contracts?.some(contract => contract.id === requestedId));
    preferredContractId = focusDocument ? requestedId : null;
    uncertain = false;
    if (action === "create") { pendingCreate = null; $("retryCreate").hidden = true; }
    if (action === "revise") staleDrafts.delete(result.id);
    if (action === "create" || (action === "revise" && !refresh)) {
      clearCommercialSelection(); staged = null;
    }
    $("clientId").value = result.client?.id || "";
    $("openId").value = result.id;
    message((contractId || sale) && !focusDocument ? "O documento solicitado não está mais disponível."
      : refresh ? "Rascunho atualizado. Confira o resumo antes de emitir." : "Operação concluída.");
  } catch (error) {
    const ambiguous = action !== "read" && (!error.status || error.status >= 500 || error.code === "invalid_response");
    if (ambiguous) uncertain = true;
    if (action === "revise" && error.code === "revision_conflict" && current && !staged) clientConflict = {base:structuredClone(current), clientId:field("clientId")};
    if (action === "create") {
      if (ambiguous) $("retryCreate").hidden = false;
      else { pendingCreate = null; $("retryCreate").hidden = true; }
    }
    if (action === "issue" && error.code === "configuration_stale" && current) staleDrafts.add(current.id);
    message(ambiguous
      ? "Não foi possível confirmar o resultado. Consulte a negociação antes de repetir a operação."
      : errors[error.code] || "Não foi possível concluir. Confira os dados e tente novamente.");
  } finally {
    busy = false; render();
    if (focusDocument && selected()) $("documentPreview").focus();
  }
}
$("openForm").addEventListener("submit", event => {
  event.preventDefault(); run("read", { negotiationId: field("openId") });
});
let listingParams = null, nextAfter = null;
async function loadNegotiations(params, append = false) {
  if (!signedIn || busy) return;
  $("nextNegotiations").hidden = true;
  busy = true; render(); message("Buscando negociações…");
  const list = $("negotiationList"); if (!append) list.replaceChildren();
  try {
    const response = await fetch("/api/commercial-negotiations?" + params, { credentials: "same-origin", cache: "no-store" });
    if (response.status === 401 || response.status === 403) {
      list.replaceChildren(); nextAfter = null;
      throw new Error("authorization_lost");
    }
    const data = await response.json();
    if (!response.ok || !Array.isArray(data.negotiations)) throw new Error();
    nextAfter = typeof data.nextAfter === "string" ? data.nextAfter : null;
    $("nextNegotiations").hidden = !nextAfter;
    for (const row of data.negotiations) {
      const item = node("li"), button = node("button", row.id + " · " + row.client.name + " · " + row.state);
      button.type = "button"; button.addEventListener("click", () => run("read", { negotiationId: row.id }));
      item.append(button, node("p", "Campanha " + row.campaignId));
      const documents = node("ul");
      for (const contract of row.contracts || []) {
        const entry = node("li"), open = node("button", "Contrato " + contract.id + " · " + new Date(contract.issuedAt).toLocaleDateString("pt-BR"));
        open.type = "button"; open.addEventListener("click", () => run("read", { negotiationId: row.id }, { contractId: contract.id }));
        entry.append(open); documents.append(entry);
      }
      if (row.saleId) {
        const entry = node("li"), open = node("button", "Venda " + row.saleId);
        open.type = "button"; open.addEventListener("click", () => run("read", { negotiationId: row.id }, { sale: true }));
        entry.append(open); documents.append(entry);
      }
      if (documents.childElementCount) item.append(documents);
      list.append(item);
    }
    message(data.negotiations.length ? "Negociações carregadas." : "Nenhuma negociação encontrada.");
  } catch { $("nextNegotiations").hidden = !nextAfter; message("Não foi possível listar as negociações autorizadas."); }
  finally { busy = false; render(); }
}
$("listForm").addEventListener("submit", event => {
  event.preventDefault();
  if (!signedIn || busy) return;
  const params = new URLSearchParams();
  for (const [key, element] of [["campaignId", "filterCampaign"], ["clientId", "filterClient"], ["state", "filterState"], ["contractId", "filterContract"], ["saleId", "filterSale"]]) {
    if (field(element)) params.set(key, field(element));
  }
  listingParams = params.toString(); nextAfter = null;
  loadNegotiations(params);
});
$("nextNegotiations").addEventListener("click", () => {
  if (!nextAfter || listingParams === null || busy) return;
  const params = new URLSearchParams(listingParams); params.set("after", nextAfter);
  loadNegotiations(params, true);
});
$("retryCreate").addEventListener("click", () => {
  if (pendingCreate && !busy) run("create", structuredClone(pendingCreate));
});
$("new").addEventListener("click", () => {
  if (busy) return;
  if (uncertain && !window.confirm("O resultado anterior ainda é incerto. Abrir uma nova negociação pode duplicar o registro. Continuar?")) return;
  resetClientDirectory();
  pendingCreate = null; $("retryCreate").hidden = true;
  uncertain = false; current = null; $("clientId").value = ""; $("sellerId").value = ""; $("openId").value = "";
  render(); message("Nova negociação.");
});
$("editForm").addEventListener("submit", event => {
  event.preventDefault();
  const selection = staged || (current?.configuration && normalizeSelection({
    ...current.configuration.context, state: current.configuration.state
  }));
  if (!selection) { message("Prepare uma configuração no configurador."); return; }
  const input = { selection, clientId: field("clientId") };
  if (current) Object.assign(input, { negotiationId: current.id, expectedRevision: current.revision });
  else if (field("sellerId")) input.ownerSellerId = field("sellerId");
  if (!current) {
    try { input.creationKey = createRequestKey(); }
    catch { message("Não foi possível iniciar uma criação segura neste navegador."); return; }
    pendingCreate = structuredClone(input);
  }
  run(current ? "revise" : "create", input);
});
$("refreshDraft").addEventListener("click", () => {
  if (!current || current.state !== "draft" || !current.client?.id) return;
  const selection = selectionFromNegotiation(current);
  if (!selection) { message("Não foi possível recuperar a configuração do rascunho."); return; }
  run("revise", { negotiationId: current.id, expectedRevision: current.revision,
    clientId: current.client.id, selection }, { refresh: true });
});
$("recoverClientEdit").addEventListener("click", async () => {
  if (!clientConflict || busy) return;
  const conflict = { ...clientConflict, clientId: field("clientId") };
  busy = true; render();
  try {
    const latest = await api.request("read", { negotiationId: conflict.base.id });
    if (!canRecoverClientEdit(conflict.base, latest, staged)) {
      message("A negociação mudou em outros campos. Reabra e revise os dados antes de salvar."); return;
    }
    if (!window.confirm("Recuperar a edição do cliente sobre a revisão atual? Salve a revisão para confirmar.")) return;
    current = latest; clientConflict = null;
    $("clientId").value = conflict.clientId;
    message("Edição recuperada. Confira e salve a revisão.");
  } catch { message("Não foi possível consultar a revisão atual."); }
  finally { busy = false; render(); }
});
$("clientId").addEventListener("input", render);
$("issueForm").addEventListener("submit", event => {
  event.preventDefault();
  if (hasUnsavedCommercialDraft(current, field("clientId"), staged)) { message("Salve a revisão antes de emitir."); return; }
  const discountBps = discountToBps(field("discount"));
  if (discountBps === null) { message("Informe um percentual válido entre 0 e 100."); return; }
  run("issue", { negotiationId: current.id, expectedRevision: current.revision, templateId: field("templateId"), discountBps });
});
$("reopen").addEventListener("click", () => run("reopen", { negotiationId: current.id, expectedRevision: current.revision }));
$("confirmForm").addEventListener("submit", event => {
  event.preventDefault();
  if (!current?.currentContractId || !window.confirm("Confirmar a venda deste contrato?")) return;
  const keyName = "m2d:commercial-confirm:" + current.id + ":" + current.currentContractId;
  let key = sessionStorage.getItem(keyName);
  if (!key) {
    key = crypto.randomUUID();
    sessionStorage.setItem(keyName, key);
  }
  run("confirm", { negotiationId: current.id, expectedRevision: current.revision,
    contractId: current.currentContractId, idempotencyKey: key });
});
$("contractSelect").addEventListener("change", render);
function preparePrintDocument() {
  fillDocument($("printDocument"), signedIn ? selected() : null);
}
window.addEventListener("beforeprint", preparePrintDocument);
window.addEventListener("afterprint", () => $("printDocument").replaceChildren());
$("print").addEventListener("click", () => {
  if (!signedIn || !selected()) return;
  preparePrintDocument();
  window.print();
});
$("clearSelection").addEventListener("click", () => { clearCommercialSelection(); staged = null; render(); });
$("selectionFile").addEventListener("change", async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    if (file.size > 65536) throw new Error();
    const value = normalizeSelection(JSON.parse(await file.text()));
    if (!value) throw new Error();
    staged = value; message("Seleção importada. Ela será validada pelo servidor."); render();
  } catch { message("Arquivo de seleção inválido."); }
  event.target.value = "";
});
render();
async function checkSession() {
  try {
    const user = await getUser();
    signedIn = !!user;
    $("auth").textContent = user ? "Sessão autenticada." : "Entre pelo Admin e volte a esta página.";
  } catch { $("auth").textContent = "Não foi possível verificar a sessão."; }
  render();
}
checkSession();
