export class CommercialRequestError extends Error {
  constructor(code, status = 0) { super(code); this.code = code; this.status = status; }
}
export function createCommercialClient({ fetcher = globalThis.fetch, getToken = async () => null } = {}) {
  async function request(action, input) {
    const token = await getToken();

    const headers = { Accept: "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    const url = "/api/commercial-negotiations" + (action === "read" ? "?id=" + encodeURIComponent(input.negotiationId) : "");
    const options = { method: action === "read" ? "GET" : "POST", credentials: "same-origin", cache: "no-store", headers };
    if (action !== "read") {
      headers["Content-Type"] = "application/json";
      options.body = JSON.stringify({ action, input });
    }
    let response;
    try { response = await fetcher(url, options); } catch { throw new CommercialRequestError("network_error"); }
    let body;
    try { body = await response.json(); } catch { throw new CommercialRequestError("invalid_response", response.status); }
    if (!response.ok) throw new CommercialRequestError(body?.error || "request_failed", response.status);
    if (!body?.id || !Number.isSafeInteger(body.revision)) throw new CommercialRequestError("invalid_response", response.status);
    return body;
  }
  return Object.freeze({ request });
}
export function moneyBRL(cents) {
  return Number.isSafeInteger(cents) ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100) : "—";
}
export function discountToBps(value) {
  const normalized = String(value).trim().replace(",", ".");
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(normalized)) return null;
  const result = Math.round(Number(normalized) * 100);
  return result >= 0 && result <= 10000 ? result : null;
}

// Only public contract metadata belongs in the printable document.
export function contractPrintReferences(contract) {
  if (!contract?.id || !contract.document?.id || !Number.isSafeInteger(contract.document.revision)) return [];
  const refs = ["Modelo " + contract.document.id + " · revisão " + contract.document.revision];
  if (Number.isSafeInteger(contract.negotiationRevision)) refs.unshift("Revisão da negociação " + contract.negotiationRevision);
  const context = contract.configuration?.context;
  if (context?.campaignId) refs.push("Campanha " + context.campaignId);
  if (context?.roomId) refs.push("Ambiente " + context.roomId);
  if (context?.unitId) refs.push("Unidade " + context.unitId);
  return refs;
}

export function negotiationEventLabels(events) {
  const names = { created: "Criada", revised: "Revisada", issued: "Contrato emitido",
    reopened: "Reaberta", sold: "Venda confirmada" };
  if (!Array.isArray(events)) return [];
  return events.filter(event => event && Object.prototype.hasOwnProperty.call(names, event.type)
    && Number.isSafeInteger(event.revision) && event.revision > 0
    && Number.isFinite(Date.parse(event.at)))
    .map(event => "Revisão " + event.revision + " · " + names[event.type] + " · "
      + new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(event.at)));
}

export function contractScopeLines(contract) {
  const configuration = contract?.configuration;
  if (!configuration || !Array.isArray(configuration.modules) || !Array.isArray(configuration.globalItems)) return [];
  return [
    ...configuration.modules.filter(row => typeof row?.id === "string" && Number.isSafeInteger(row.totalCents) && row.totalCents >= 0)
      .map(row => "Módulo " + row.id + " · " + moneyBRL(row.totalCents)),
    ...configuration.globalItems.filter(row => typeof row?.id === "string" && typeof row.scope === "string"
      && Number.isSafeInteger(row.cents) && row.cents >= 0)
      .map(row => (row.scope === "service" ? "Serviço" : "Item adicional") + " · " + row.id + " · " + moneyBRL(row.cents))
  ];
}

// Issuance must use the saved client, never an uncommitted edit.
export function hasUnsavedCommercialDraft(current,clientId,staged){
  return Boolean(current?.state==="draft" && (staged || clientId.trim()!==(current.client?.id || "")));
}

// Rebase only a client edit when the server has not changed its underlying draft.
export function canRecoverClientEdit(base,latest,staged){
  return Boolean(!staged && base?.state==="draft" && latest?.state==="draft"
    && base.id===latest.id && latest.revision>base.revision
    && base.client?.id===latest.client?.id
    && base.ownerSellerId===latest.ownerSellerId
    && JSON.stringify(base.configuration)===JSON.stringify(latest.configuration));
}

export function confirmedSaleSummary(negotiation){
  const sale=negotiation?.sale;
  if(negotiation?.state!=="sold" || !sale?.id || !sale.contractId || !Number.isFinite(Date.parse(sale.confirmedAt)))return null;
  const contract=negotiation.contracts?.find(c=>c.id===sale.contractId);
  if(!contract || !Number.isSafeInteger(contract.financial?.netCents))return null;
  return {id:sale.id,contractId:sale.contractId,confirmedAt:sale.confirmedAt,netCents:contract.financial.netCents};
}

export function compareContractSnapshots(previous,current){
  if(!previous?.id||!current?.id||previous.id===current.id)return null;
  function items(contract){
    const config=contract.configuration;
    if(!Array.isArray(config?.modules)||!Array.isArray(config?.globalItems))return null;
    const map=new Map();
    for(const [kind,rows,amount] of [["module",config.modules,"totalCents"],["global",config.globalItems,"cents"]]){
      for(const row of rows){
        const key=kind+":"+(kind==="global"?row?.scope+":":"")+row?.id;
        if(typeof row?.id!=="string"||(kind==="global" && typeof row.scope!=="string")||!Number.isSafeInteger(row[amount])||map.has(key))return null;
        map.set(key,row[amount]);
      }
    }
    return map;
  }
  const before=items(previous),after=items(current);
  if(!before||!after||!Number.isSafeInteger(previous.financial?.netCents)||!Number.isSafeInteger(current.financial?.netCents))return null;
  const changes=[];
  for(const key of new Set([...before.keys(),...after.keys()])){
    const from=before.get(key)??null,to=after.get(key)??null;
    if(from!==to)changes.push({key,from,to});
  }
  return {changes,documentChanges:compareDocumentSections(previous.document,current.document),
    netDifference:current.financial.netCents-previous.financial.netCents};
}

/** Compare the actual rendered text stored in each immutable contract. */
export function compareDocumentSections(previous,current){
  function entries(document){
    if(!Array.isArray(document?.sections)) return null;
    const result=new Map(), sectionIds=new Set(), clauseIds=new Set();
    for(const [index,section] of document.sections.entries()){
      if(typeof section?.id!=="string"||typeof section.title!=="string"||!Array.isArray(section.clauses)||sectionIds.has(section.id))return null;
      sectionIds.add(section.id);
      result.set("section:"+section.id, "Seção "+(index+1)+" · "+section.title);
      for(const [position,clause] of section.clauses.entries()){
        if(typeof clause?.id!=="string"||typeof clause.text!=="string"||clauseIds.has(clause.id))return null;
        clauseIds.add(clause.id);
        result.set("clause:"+clause.id,"Seção "+section.id+" · posição "+(position+1)+" · "+clause.text);
      }
    }
    return result;
  }
  const before=entries(previous),after=entries(current);
  if(!before||!after)return [];
  const changes=[];
  for(const key of new Set([...before.keys(),...after.keys()])){
    const from=before.get(key)??null,to=after.get(key)??null;
    if(from!==to)changes.push({key,from,to});
  }
  return changes;
}
