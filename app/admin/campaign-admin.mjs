import "../core/campaign-disclosure-review.js";
const { disclosuresRequiringReview } = globalThis.CasaCampaignDisclosureReview;
export { disclosuresRequiringReview };
// A confirmation applies only to the exact draft displayed to the operator.
export function hasCurrentDisclosureApproval(base, candidate, reviewed) {
  return disclosuresRequiringReview(base, candidate).length > 0 && reviewed === JSON.stringify(candidate);
}
// A 422 is a definitive rejection, so the draft can be corrected and resubmitted.
export function campaignPublicationRejection(status, code) {
  return status === 422 && code === "campaign_price_coverage_missing"
    ? "Confira as tabelas de preços dos vínculos. Cada módulo precisa de uma regra na revisão correta e de um preço-base explícito, inclusive quando for zero."
    : null;
}
const text = (label, type = "text") => ({ label, type });
const number = label => text(label, "number");
const object = fields => ({ type: "object", fields });
const list = item => ({ type: "list", item });
const map = item => ({ type: "map", item });
const optional = item => ({ type: "optional", item });
const choice = (label, values) => ({ label, type: "choice", values });
const period = object({ start: text("Início", "date"), end: text("Fim", "date") });
const id = text("Identificador");
const revision = number("Revisão");
const amount = object({ type: { type: "constant", value: "amount" }, cents: number("Valor em centavos") });
const priceRule = { type: "priceRule" };
const pricing = object({
  schemaVersion: { type: "constant", value: "CommercialPricingRules 1.0" },
  roles: object({
    itemBase: map(amount), handleChoiceTotal: map(amount), frontFinishAdjustment: map(priceRule),
    localAdjustment: map(amount), globalAdjustment: map(amount)
  }),
  allocation: object({ handleFrontTotal: number("Total de frentes por puxador") })
});
const schemas = {
  campaigns: object({
    id, revision, name: text("Nome"), timeZone: text("Fuso horário IANA"),
    addresses: list(object({ id, street: text("Logradouro"), number: text("Número"), city: text("Cidade"),
      region: text("UF ou região"), postalCode: text("CEP") })),
    originalPeriod: period,
    changes: list(object({ kind: choice("Alteração", ["extended", "reduced"]), recordedAt: text("Registro UTC"),
      reason: text("Motivo"), period }))
  }),
  developments: object({ id, campaignId: text("ID da campanha"), addressId: text("ID do endereço na campanha"), name: text("Nome") }),
  towers: object({ id, developmentId: text("ID do empreendimento"), name: text("Nome") }),
  floorPlans: object({ id, towerId: text("ID da torre"), name: text("Nome") }),
  rooms: object({ id, floorPlanId: text("ID da planta"), name: text("Nome") }),
  units: object({ id, floorPlanId: text("ID da planta"), name: text("Nome") }),
  collections: object({ id, revision, sceneId: text("ID da cena"), sceneVersion: number("Versão da cena"),
    modules: list(object({ id, revision, priceKey: text("Chave de preço") })) }),
  priceBooks: object({ campaignId: text("ID da campanha"), collectionId: text("ID da coleção"),
    collectionRevision: number("Revisão da coleção"), revision, pricing,
    moduleRules: map(object({
      moduleRevision: number("Revisão do módulo"),
      postCampaign: optional(object({ enabled: text("Preço pós-campanha ativo", "boolean"),
        cents: number("Preço pós-campanha em centavos"), startsOn: text("Início explícito (opcional)", "nullableDate") })),
      availability: optional(object({ mode: choice("Disponibilidade", ["campaign", "override"]),
        active: text("Ativo no override", "boolean"), period }))
    }))
  }),
  bindings: object({ campaignId: text("ID da campanha"), roomId: text("ID do ambiente"),
    unitId: text("ID da unidade (vazio para a planta)", "nullableText"), collectionId: text("ID da coleção"),
    collectionRevision: number("Revisão da coleção"), priceBookRevision: number("Revisão da tabela de preços") }),
  disclosures: object({ campaignId: text("ID da campanha"), collectionId: text("ID da coleção"),
    collectionRevision: number("Revisão da coleção"), enabled: text("Divulgação ativa", "boolean"),
    approved: text("Divulgação aprovada", "boolean"), showPrices: text("Exibir preços dos módulos", "boolean") })
};
const labels = {
  campaigns:"Campanhas", developments:"Empreendimentos", towers:"Torres", floorPlans:"Plantas",
  rooms:"Ambientes", units:"Unidades", collections:"Coleções", priceBooks:"Tabelas de preços",
  bindings:"Vínculos", disclosures:"Divulgação de preços"
};
const fieldLabels = { addresses:"Endereços", originalPeriod:"Vigência original", changes:"Histórico de vigência",
  period:"Período", modules:"Módulos", pricing:"Preços V5", roles:"Regras de preço", itemBase:"Preços base",
  handleChoiceTotal:"Puxadores", frontFinishAdjustment:"Acabamentos", localAdjustment:"Adicionais locais",
  globalAdjustment:"Adicionais globais", allocation:"Distribuição", moduleRules:"Regras por módulo" };
const choiceLabels = { extended:"Estendida", reduced:"Reduzida", campaign:"Seguir campanha", override:"Período específico" };
const errorLabels = {
  catalog_schema:"Versão de catálogo inválida.", campaign_identity:"Confira o identificador, a revisão e o nome da campanha.",
  campaign_time_zone:"Informe um fuso horário IANA válido.", campaign_addresses:"Adicione um endereço completo.",
  campaign_address:"Confira os endereços e seus identificadores.", campaign_original_period:"Confira o período original.",
  campaign_changes:"Confira o histórico de vigência.", campaign_change:"Confira data, motivo e período da alteração.",
  campaign_change_kind:"A classificação deve corresponder à extensão ou redução do período."
};
// Reference choices come from the draft, so newly added records can be linked
// before publication. The server still validates every reference.
export function campaignReferenceOptions(catalog, field, owner = {}) {
  const lists = { campaignId: "campaigns", developmentId: "developments", towerId: "towers",
    floorPlanId: "floorPlans", roomId: "rooms", unitId: "units", collectionId: "collections" };
  let rows;
  if (field === "addressId") {
    rows = catalog?.campaigns?.find(row => row.id === owner.campaignId)?.addresses || [];
  } else if (Object.prototype.hasOwnProperty.call(lists, field)) {
    rows = catalog?.[lists[field]] || [];
    if (field === "unitId" && owner.roomId) {
      const room = catalog?.rooms?.find(row => row.id === owner.roomId);
      if (room) rows = rows.filter(row => row.floorPlanId === room.floorPlanId);
    }
  } else return null;
  const unique = new Map();
  for (const row of rows) {
    if (!row || typeof row.id !== "string" || !row.id || unique.has(row.id)) continue;
    const name = row.name || (field === "addressId" ? [row.street, row.number, row.city].filter(Boolean).join(", ") : "");
    unique.set(row.id, name ? name + " (" + row.id + ")" : row.id);
  }
  return [...unique].map(([id, label]) => ({ id, label }));
}

export function campaignRevisionOptions(catalog, field, owner = {}) {
  if (field !== "collectionRevision" && field !== "priceBookRevision") return null;
  const rows = field === "collectionRevision"
    ? (catalog?.collections || []).filter(row => row.id === owner.collectionId)
    : (catalog?.priceBooks || []).filter(row => row.campaignId === owner.campaignId
      && row.collectionId === owner.collectionId && row.collectionRevision === owner.collectionRevision);
  return [...new Set(rows.map(row => row.revision).filter(n => Number.isSafeInteger(n) && n > 0))].sort((a,b) => a-b);
}

// A changed public disclosure needs a fresh review, including price visibility.
function blank(schema) {
  switch (schema.type) {
    case "constant": return schema.value;
    case "object": return Object.fromEntries(Object.entries(schema.fields).filter(([,v]) => v.type !== "optional").map(([k,v]) => [k, blank(v)]));
    case "list": return [];
    case "map": return {};
    case "priceRule": return { type:"amount", cents:null };
    case "choice": return schema.values[0];
    case "number": case "nullableDate": case "nullableText": return null;
    case "boolean": return false;
    default: return "";
  }
}
export function emptyCampaignCatalog(schemaVersion) {
  return { schemaVersion, campaigns:[], developments:[], towers:[], floorPlans:[], rooms:[], units:[],
    collections:[], priceBooks:[], bindings:[], disclosures:[] };
}
const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const clone = value => structuredClone(value);

// A readback can confirm only the exact attempted revision and content.
// A later revision needs normal conflict reconciliation.
export function classifyCampaignReadback(attempt, payload, contract) {
  if (!attempt || !Number.isSafeInteger(attempt.revision) || attempt.revision < 0 ||
      !payload || !Number.isSafeInteger(payload.revision) || payload.revision < 0 ||
      (payload.catalog === null ? payload.revision !== 0 :
        !payload.catalog || contract.validateCatalog(payload.catalog, { allowLegacyDevelopmentAddress: true }).length)) {
    return "unconfirmed";
  }
  if (payload.revision === attempt.revision + 1 && equal(payload.catalog, attempt.candidate)) return "confirmed";
  if (payload.revision === attempt.revision && equal(payload.catalog, attempt.base)) return "unchanged";
  if (payload.revision > attempt.revision) return "conflict";
  return "unconfirmed";
}
const keyOf = (kind, row) => kind === "priceBooks" ? JSON.stringify([row.campaignId,row.collectionId,row.collectionRevision,row.revision])
  : kind === "collections" ? JSON.stringify([row.id,row.revision])
  : kind === "bindings" ? JSON.stringify([row.campaignId,row.roomId,row.unitId])
  : kind === "disclosures" ? JSON.stringify([row.campaignId,row.collectionId,row.collectionRevision]) : row.id;

// Merge whole records only. Concurrent edits to the same record require review.
export function reconcileCampaignDraft(base, local, remote, schemaVersion) {
  const empty = () => emptyCampaignCatalog(schemaVersion);
  const original = base || empty(), latest = remote || empty();
  const result = clone(latest), conflicts = [], details = [];
  if ([original, local, latest].some(c => !c || c.schemaVersion !== schemaVersion)) {
    return { catalog: null, conflicts: ["schemaVersion"] };
  }
  for (const kind of Object.keys(schemas)) {
    const index = rows => {
      if (!Array.isArray(rows)) return null;
      const map = new Map();
      for (const row of rows) {
        if (!row || typeof row !== "object") return null;
        const key = keyOf(kind, row);
        if (!key || map.has(key)) return null;
        map.set(key, row);
      }
      return map;
    };
    const before = index(original[kind]), ours = index(local[kind]), theirs = index(latest[kind]);
    if (!before || !ours || !theirs) { conflicts.push(kind); continue; }
    const merged = new Map(theirs);
    for (const key of new Set([...before.keys(), ...ours.keys()])) {
      const old = before.get(key), mine = ours.get(key), current = theirs.get(key);
      if (equal(mine, old) || equal(mine, current)) continue;
      if (!equal(current, old)) { conflicts.push(kind); details.push({ kind, key }); continue; }
      if (mine === undefined) merged.delete(key);
      else merged.set(key, clone(mine));
    }
    result[kind] = [...merged.values()];
  }
  return { catalog: conflicts.length ? null : result, conflicts: [...new Set(conflicts)], details };
}

export function prepareCampaignDraft(draft, base) {
  const result = clone(draft);
  for (const row of result.campaigns) {
    const old = base?.campaigns.find(item => item.id === row.id);
    if (old && !equal(old, row)) row.revision = old.revision + 1;
  }
  return result;
}

let reset = () => {};
export function resetCampaignEditor() { reset(); }

function initialize() {
  const root = document.querySelector("[data-campaign-editor]");
  const tab = document.querySelector('[data-admin-tab="campaigns"]');
  if (!root || !tab) return;
  const contract = window.CasaModulesCampaignContract;
  if (!contract) return;
  let epoch = 0, revision = 0, base = null, draft = null, kind = "campaigns", selected = -1;
  let busy = false, uncertain = false, conflict = false, reconciliation = null, confirmPublish = false, notice = "";
  let historyView = null, reviewedDisclosure = null;
  let pendingPublication = null;
  const element = (tag, textContent, attrs = {}) => {
    const node = document.createElement(tag);
    if (textContent != null) node.textContent = textContent;
    for (const [key,value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };
  const button = (label, action, className = "button button--secondary") => {
    const node = element("button", label, {type:"button", class:className});
    node.addEventListener("click", action);
    return node;
  };
  const dirty = () => draft && !equal(prepareCampaignDraft(draft, base), base || emptyCampaignCatalog(contract.SCHEMA));
  const refreshStatus = () => {
    const status = root.querySelector("[data-campaign-status]");
    if (status) status.textContent = notice || (dirty() ? "Há alterações de campanha não publicadas." : "");
    const publish = root.querySelector("[data-campaign-publish]");
    if (publish) publish.disabled = busy || uncertain || conflict || !dirty();
  };
  function field(parent, label, input) {
    const wrapper = element("label", null, {class:"admin-field"});
    wrapper.append(element("span",label), input); parent.append(wrapper);
  }
  function renderValue(parent, schema, value, update, locked = false, label = "") {
    if (schema.type === "constant") return;
    if (schema.type === "object") {
      if (label) {
        const group = element("fieldset",null,{class:"campaign-fieldset"});
        group.append(element("legend",fieldLabels[label] || label));
        parent.append(group); parent = group;
      }
      for (const [name, child] of Object.entries(schema.fields)) {
        // Published campaign originals and historical changes are immutable.
        const immutable = locked || (name === "originalPeriod" && selectedPublishedCampaign());
        renderValue(parent, child, value?.[name], next => { value[name] = next; changed(); }, immutable, name);
      }
      return;
    }
    if (schema.type === "optional") {
      const box = element("input",null,{type:"checkbox"});
      box.checked = value !== undefined; box.disabled = locked;
      field(parent, "Configurar " + (fieldLabels[label] || label), box);
      box.addEventListener("change", () => { update(box.checked ? blank(schema.item) : undefined); render(); });
      if (box.checked) {
        const inner = element("div",null,{class:"editor-card"}); parent.append(inner);
        renderValue(inner,schema.item,value,update,locked,label);
      }
      return;
    }
    if (schema.type === "list" || schema.type === "map") {
      const group = element("fieldset",null,{class:"campaign-fieldset"});
      group.append(element("legend", fieldLabels[label] || label)); parent.append(group);
      const entries = schema.type === "list" ? value.map((v,i) => [i,v]) : Object.entries(value || {});
      entries.forEach(([key,item], index) => {
        const card = element("div",null,{class:"editor-card campaign-entry"}); group.append(card);
        const entryLocked = locked || (label === "changes" && selectedPublishedCampaign() && index < base.campaigns.find(x => x.id === draft.campaigns[selected]?.id)?.changes.length);
        if (schema.type === "map") {
          const input = element("input",null,{type:"text"}); input.value = key; input.disabled = entryLocked;
          field(card,"Identificador",input);
          input.addEventListener("change", () => {
            const next = input.value.trim();
            if (!next || ["__proto__","constructor","prototype"].includes(next) || (next !== key && Object.hasOwn(value,next))) {
              input.value = key; notice = "Identificador vazio ou repetido."; refreshStatus(); return;
            }
            if (next !== key) { value[next] = value[key]; delete value[key]; changed(); render(); }
          });
        }
        const childUpdate = next => {
          if (schema.type === "list") value[key] = next;
          else if (next === undefined) delete value[key]; else value[key] = next;
          changed();
        };
        renderValue(card,schema.item,item,childUpdate,entryLocked,label);
        if (!entryLocked) card.append(button("Remover", () => {
          if (schema.type === "list") value.splice(key,1); else delete value[key];
          changed(); render();
        }));
      });
      if (!locked) group.append(button("Adicionar", () => {
        if (schema.type === "list") {
          const entry = blank(schema.item);
          if (label === "changes") entry.recordedAt = new Date().toISOString();
          value.push(entry);
        }
        else {
          if (Object.hasOwn(value,"")) { notice = "Informe o identificador da entrada existente."; refreshStatus(); return; }
          value[""] = blank(schema.item);
        }
        changed(); render();
      }));
      return;
    }
    if (schema.type === "priceRule") {
      const type = element("select");
      for (const option of ["amount","percentage"]) {
        const opt = element("option", option === "amount" ? "Valor" : "Percentual"); opt.value = option; type.append(opt);
      }
      type.value = value.type; type.disabled = locked; field(parent,"Tipo",type);
      type.addEventListener("change", () => {
        update(type.value === "amount" ? {type:"amount",cents:null} : {type:"percentage",bps:null,basis:"eligible-module-base"}); render();
      });
      renderValue(parent, number(value.type === "amount" ? "Valor em centavos" : "Percentual em pontos-base"),
        value.type === "amount" ? value.cents : value.bps,
        next => { if (value.type === "amount") value.cents=next; else value.bps=next; changed(); },locked);
      return;
    }
    let input;
    const references = ["text","nullableText"].includes(schema.type)
      ? campaignReferenceOptions(draft, label, draft?.[kind]?.[selected]) : null;
    const revisions = schema.type === "number" ? campaignRevisionOptions(draft, label, draft?.[kind]?.[selected]) : null;
    if (revisions !== null) {
      input = element("select");
      const placeholder = element("option", "Selecione uma revisão"); placeholder.value = ""; input.append(placeholder);
      for (const revision of revisions) {
        const option = element("option", "Revisão " + revision); option.value = String(revision); input.append(option);
      }
      if (value && !revisions.includes(value)) {
        const missing = element("option", "Revisão " + value + " (indisponível)"); missing.value = String(value); input.append(missing);
      }
      input.value = value == null ? "" : String(value);
    } else if (references !== null) {
      input = element("select");
      const placeholder = element("option", schema.type === "nullableText" ? "Sem unidade específica" : "Selecione uma referência");
      placeholder.value = ""; input.append(placeholder);
      for (const ref of references) {
        const option = element("option", ref.label); option.value = ref.id; input.append(option);
      }
      if (value && !references.some(ref => ref.id === value)) {
        const missing = element("option", value + " (referência indisponível)");
        missing.value = value; input.append(missing);
      }
      input.value = value ?? "";
    } else if (schema.type === "choice") {
      input = element("select");
      for (const v of schema.values) { const opt = element("option", choiceLabels[v] || v); opt.value=v; input.append(opt); }
      input.value = value ?? "";
    } else {
      const type = schema.type === "boolean" ? "checkbox" : schema.type === "number" ? "number"
        : ["date","nullableDate"].includes(schema.type) ? "date" : "text";
      input = element("input",null,{type});
      if (type === "checkbox") input.checked = Boolean(value);
      else input.value = value ?? "";
      if (type === "number") { input.min = "0"; input.step = "1"; }
    }
    input.disabled = locked || (label === "revision" && kind === "campaigns");
    field(parent, schema.label || label, input);
    input.addEventListener("input", () => {
      let next = input.type === "checkbox" ? input.checked : input.value;
      if (schema.type === "number") next = next === "" ? null : Number(next);
      if (["nullableDate","nullableText"].includes(schema.type) && next === "") next = null;
      update(next); changed();
    });
    if (references !== null || revisions !== null) input.addEventListener("change", () => render());
  }
  function selectedPublishedCampaign() {
    return kind === "campaigns" && selected >= 0 && Boolean(base?.campaigns.some(x => x.id === draft?.campaigns[selected]?.id));
  }
  function changed() {
    notice = ""; confirmPublish = false; reconciliation = null; reviewedDisclosure = null;
    root.querySelector("[data-campaign-confirm]")?.remove();
    root.querySelector("[data-campaign-reconciliation]")?.remove();
    refreshStatus();
  }
  function render() {
    const controls = [...root.querySelectorAll("button,input,select")];
    const focusIndex = controls.indexOf(document.activeElement);
    const restoreFocus = () => {
      if (focusIndex < 0 || busy) return;
      const next = [...root.querySelectorAll("button,input,select")][focusIndex];
      if (next && !next.disabled) next.focus();
    };
    root.replaceChildren();
    root.setAttribute("aria-busy",String(busy));
    root.append(element("h2","Catálogo de campanhas"));
    root.append(element("p","Edite o rascunho e publique explicitamente após validar referências e preços.",{class:"admin-note"}));
    const status = element("p",null,{"data-campaign-status":"",role:"status","aria-live":"polite",class:"message"}); root.append(status);
    if (!draft) {
      const loadButton = button(busy ? "Carregando…" : "Carregar catálogo",load);
      loadButton.disabled = busy; root.append(loadButton);
      refreshStatus(); restoreFocus(); return;
    }
    const selector = element("select");
    for (const [k,label] of Object.entries(labels)) { const opt=element("option",label); opt.value=k; selector.append(opt); }
    selector.value=kind; field(root,"Tipo de registro",selector);
    selector.addEventListener("change", () => { kind=selector.value; selected=-1; render(); });
    const rows = draft[kind] || (draft[kind]=[]);
    const picker=element("select");
    const placeholder=element("option","Selecione um registro"); placeholder.value="-1"; picker.append(placeholder);
    rows.forEach((row,i) => { const opt=element("option",row.name || keyOf(kind,row) || "Registro sem identificador"); opt.value=String(i); picker.append(opt); });
    picker.value=String(selected); field(root,"Registro",picker);
    picker.addEventListener("change", () => { selected=Number(picker.value); render(); });
    root.append(button("Adicionar registro", () => { const row=blank(schemas[kind]);
      if (["campaigns","collections","priceBooks"].includes(kind)) row.revision=1;
      rows.push(row); selected=rows.length-1; changed(); render(); }));
    const row=rows[selected];
    if (row) {
      const published = Boolean(base?.[kind]?.some(old => keyOf(kind,old) === keyOf(kind,row)));
      const immutableVersion = published && ["collections","priceBooks"].includes(kind);
      const card=element("fieldset",null,{class:"campaign-fieldset"}); card.append(element("legend",labels[kind])); root.append(card);
      // Keep published campaign IDs and original periods intact.
      if (immutableVersion) {
        card.append(element("p","Versão publicada. Crie uma nova versão para editar."));
        card.append(button("Criar nova versão", () => {
          const next=clone(row);
          const revisions=rows.filter(x => kind === "collections" ? x.id === row.id :
            x.campaignId === row.campaignId && x.collectionId === row.collectionId && x.collectionRevision === row.collectionRevision).map(x => x.revision);
          next.revision=Math.max(...revisions)+1; rows.push(next); selected=rows.length-1; changed(); render();
        }));
      } else {
        const schema=schemas[kind];
        for (const [name,child] of Object.entries(schema.fields)) {
          if (!(name in row) && child.type === "optional") {
            renderValue(card,child,undefined,next => { if (next !== undefined) row[name]=next; else delete row[name]; changed(); },false,name);
          } else renderValue(card,child,row[name],next => { row[name]=next; changed(); },published && kind === "campaigns" && name === "id",name);
        }
        if (!(published && kind === "campaigns")) card.append(button("Remover registro", () => {
          rows.splice(selected,1); selected=-1; changed(); render();
        }));
      }
    }
    const actions=element("div",null,{class:"editor-actions__buttons"}); root.append(actions);
    actions.append(button("Recarregar catálogo", () => {
      if (!dirty() || window.confirm("Descartar o rascunho local e recarregar?")) load();
    }));
    actions.append(button("Validar rascunho", () => { const errors=validate(); notice=errors.length ? errors.join(" ") : "Rascunho válido."; refreshStatus(); }));
    const publish=button("Publicar catálogo", () => {
      const errors=validate(); if (errors.length) { notice=errors.join(" "); refreshStatus(); return; }
      confirmPublish=true; render();
    },"button button--primary");
    publish.setAttribute("data-campaign-publish","");
    publish.disabled=busy || uncertain || conflict || !dirty(); actions.append(publish);
    if (revision > 1) {
      actions.append(button(historyView ? "Fechar histórico" : "Consultar histórico", () => {
        historyView = historyView ? null : { revision: String(revision - 1), snapshot: null, message: "", loading: false };
        render();
      }));
      if (historyView) {
        const view = historyView;
        const panel = element("div", null, { class: "editor-card", "data-campaign-history": "" });
        const label = element("label", "Revisão publicada ");
        const input = element("input", null, { type: "number", min: "1", max: String(revision - 1), step: "1" });
        input.value = view.revision;
        input.addEventListener("input", () => { view.revision = input.value; });
        label.append(input); panel.append(label);
        const consult = button("Consultar revisão", async () => {
          const requested = view.revision;
          if (!/^[1-9][0-9]*$/.test(requested) || !Number.isSafeInteger(Number(requested)) || Number(requested) >= revision) {
            view.message = "Informe uma revisão anterior válida."; view.snapshot = null; render(); return;
          }
          view.loading = true; view.snapshot = null; view.message = "Consultando…"; render();
          try {
            const response = await fetch("/api/campaign-catalog?revision=" + encodeURIComponent(requested),
              { credentials: "same-origin", cache: "no-store" });
            if (historyView !== view) return;
            if (clearDeniedAccess(response, Boolean(pendingPublication))) return;
            const payload = await response.json();
            if (historyView !== view) return;
            if (!response.ok || payload.revision !== Number(requested) ||
                contract.validateCatalog(payload.catalog, { allowLegacyDevelopmentAddress: true }).length) throw new Error("invalid");
            view.snapshot = payload.catalog; view.message = "Revisão " + requested + " (somente leitura).";
          } catch { view.message = "Não foi possível consultar essa revisão."; }
          finally { view.loading = false; if (historyView === view) render(); }
        });
        consult.disabled = view.loading; panel.append(consult);
        if (view.message) panel.append(element("p", view.message));
        if (view.snapshot) panel.append(element("pre", JSON.stringify(view.snapshot, null, 2)));
        root.append(panel);
      }
    }
    if (uncertain && pendingPublication) {
      const verify = button("Verificar resultado da publicação", verifyPublication);
      verify.disabled = busy; actions.append(verify);
    }
    if (conflict) {
      const recover = button("Comparar com catálogo publicado", compareLatest);
      recover.disabled = busy; actions.append(recover);
      if (reconciliation) {
        const panel = element("div", null, { class: "editor-card", "data-campaign-reconciliation": "" }); root.append(panel);
        panel.append(element("p", "Rascunho reconciliado disponível. Revise os registros antes de publicar."));
        panel.append(button("Usar rascunho reconciliado", () => {
          if (!reconciliation) return;
          revision = reconciliation.revision; base = clone(reconciliation.base);
          draft = clone(reconciliation.catalog); reconciliation = null;
          conflict = uncertain = confirmPublish = false; selected = -1;
          notice = "Rascunho reconciliado. Valide e publique explicitamente quando estiver pronto."; render();
        }));
      }
    }
    if (confirmPublish) {
      const confirm=element("div",null,{class:"editor-card","data-campaign-confirm":""}); root.append(confirm);
      confirm.append(element("p","A publicação altera o catálogo ativo para esta revisão. Confirmar?"));
      const disclosures = disclosuresRequiringReview(base, prepareCampaignDraft(draft, base));
    const confirmButton = button("Confirmar publicação",publishDraft,"button button--primary");
    if (disclosures.length) {
      confirmButton.disabled = true;
      const list = element("ul");
      for (const row of disclosures) {
        const campaign = draft.campaigns.find(c => c.id === row.campaignId);
        const addresses = (campaign?.addresses || []).map(a =>
          [a.street, a.number, a.city, a.region, a.postalCode].filter(Boolean).join(", ")).join(" · ");
        list.append(element("li", row.campaignId + " / " + row.collectionId + " revisão " + row.collectionRevision
          + " — " + addresses + (row.showPrices ? " — preços públicos" : " — sem preços públicos")));
      }
      confirm.append(element("p","Revise os endereços completos e preços que ficarão públicos."), list);
      const label = element("label",null,{class:"admin-field"});
      const check = element("input",null,{type:"checkbox"});
      label.append(check, element("span","Confirmo a divulgação pública destes endereços e preços."));
      check.addEventListener("change", () => {
        reviewedDisclosure = check.checked ? JSON.stringify(prepareCampaignDraft(draft, base)) : null;
        confirmButton.disabled = !check.checked;
      });
      confirm.append(label);
    }
    confirm.append(confirmButton,button("Cancelar",() => {confirmPublish=false;reviewedDisclosure=null;render();}));
    }
    if (busy) root.querySelectorAll("input,select,button").forEach(control => { control.disabled=true; });
    refreshStatus(); restoreFocus();
  }
  function validate() {
    const result=prepareCampaignDraft(draft,base);
    const errors=contract.validateCatalog(result);
    if (!result.campaigns.length) errors.push("campaign_required");
    if (JSON.stringify(result).includes('"":')) errors.push("empty_key");
    return errors.map(code => errorLabels[code] || "Verifique o campo ou vínculo (" + code + ").");
  }
  function clearDeniedAccess(response, publicationMayHaveOccurred = false) {
    if (response.status !== 401 && response.status !== 403) return false;
    ++epoch; busy=false;
    historyView=null; pendingPublication=null; reviewedDisclosure=null;
    revision=0; base=draft=null; selected=-1; kind="campaigns";
    uncertain=conflict=confirmPublish=false; reconciliation=null;
    notice=(response.status === 401 ? "Sessão expirada. Entre novamente para carregar o catálogo."
      : "Sem permissão para gerenciar campanhas.")
      + (publicationMayHaveOccurred ? " A publicação pode ter ocorrido. Confira o catálogo após entrar." : "");
    render();
    return true;
  }
  async function load() {
    const current=++epoch; busy=true; notice="Carregando catálogo…"; render();
    try {
      const response=await fetch("/api/campaign-catalog",{credentials:"same-origin",cache:"no-store"});
      if (current !== epoch || clearDeniedAccess(response, Boolean(pendingPublication))) return;
      const payload=await response.json();
      if (current !== epoch) return;
      if (!response.ok) throw new Error("Não foi possível carregar o catálogo.");
      if (!Number.isSafeInteger(payload.revision) || payload.revision < 0 ||
        (payload.catalog === null ? payload.revision !== 0 : contract.validateCatalog(payload.catalog, { allowLegacyDevelopmentAddress: true }).length > 0)) throw new Error("Resposta de catálogo inválida.");
      historyView=null; revision=payload.revision; base=payload.catalog ? clone(payload.catalog) : null;
      draft=base ? clone(base) : emptyCampaignCatalog(contract.SCHEMA);
      selected=-1; pendingPublication=null; uncertain=false; conflict=false; reconciliation=null; confirmPublish=false; notice=base ? "Catálogo carregado." : "Nenhum catálogo publicado.";
    } catch (error) { if (current === epoch) { notice=error.message || "Falha ao carregar."; } }
    finally { if (current === epoch) { busy=false; render(); } }
  }
  async function compareLatest() {
    if (busy || !conflict || !draft) return;
    const current = ++epoch; busy = true; reconciliation = null;
    notice = "Comparando catálogo publicado…"; render();
    try {
      const response = await fetch("/api/campaign-catalog", { credentials: "same-origin", cache: "no-store" });
      if (current !== epoch || clearDeniedAccess(response, Boolean(pendingPublication))) return;
      const payload = await response.json();
      if (current !== epoch) return;
      if (!response.ok || !Number.isSafeInteger(payload.revision) || payload.revision < revision
        || (payload.catalog === null ? payload.revision !== 0 : contract.validateCatalog(payload.catalog, { allowLegacyDevelopmentAddress: true }).length > 0)) {
        throw new Error("Não foi possível conferir o catálogo publicado.");
      }
      const merged = reconcileCampaignDraft(base, draft, payload.catalog, contract.SCHEMA);
      if (!merged.catalog) {
        notice = "Há alterações simultâneas nos mesmos registros: "
          + (merged.details?.length ? merged.details.map(d => (labels[d.kind] || d.kind) + " " + d.key).join(", ")
            : merged.conflicts.map(k => labels[k] || k).join(", "))
          + ". O rascunho foi preservado. Revise os registros ou recarregue descartando o rascunho.";
        return;
      }
      const candidate = prepareCampaignDraft(merged.catalog, payload.catalog);
      const errors = contract.validateCatalog(candidate);
      if (errors.length || !candidate.campaigns.length || JSON.stringify(candidate).includes('"":')) {
        notice = "A combinação contém vínculos inválidos. O rascunho foi preservado. Revise os registros antes de tentar novamente.";
        return;
      }
      reconciliation = { revision: payload.revision, base: payload.catalog, catalog: merged.catalog };
      notice = "Comparação concluída. Nenhuma publicação foi feita.";
    } catch (error) {
      if (current === epoch) notice = error.message || "Falha na comparação. O rascunho foi preservado.";
    } finally { if (current === epoch) { busy = false; render(); } }
  }
  async function verifyPublication() {
    if (busy || !uncertain || !pendingPublication) return;
    const attempt = pendingPublication, current = ++epoch;
    busy = true; notice = "Verificando publicação…"; render();
    try {
      const response = await fetch("/api/campaign-catalog", { credentials: "same-origin", cache: "no-store" });
      if (current !== epoch || clearDeniedAccess(response, Boolean(pendingPublication))) return;
      const payload = await response.json();
      if (current !== epoch) return;
      if (!response.ok) throw new Error("unconfirmed");
      const result = classifyCampaignReadback(attempt, payload, contract);
      if (result === "confirmed") {
        const edited = !equal(prepareCampaignDraft(draft, base), attempt.candidate);
        if (edited) {
          uncertain = false; conflict = true; reconciliation = null;
          notice = "A publicação foi confirmada, mas o rascunho mudou. Compare com o catálogo publicado antes de continuar.";
        } else {
          revision = payload.revision; base = clone(payload.catalog); draft = clone(base);
          selected = -1; uncertain = conflict = false; pendingPublication = null;
          notice = "Publicação confirmada pela leitura do catálogo.";
        }
      } else if (result === "unchanged") {
        uncertain = false; pendingPublication = null;
        notice = "A revisão anterior continua publicada. O rascunho foi preservado; valide antes de tentar novamente.";
      } else if (result === "conflict") {
        uncertain = false; conflict = true; reconciliation = null; pendingPublication = null;
        notice = "Outra revisão foi publicada. Compare o catálogo antes de continuar; o rascunho foi preservado.";
      } else throw new Error("unconfirmed");
    } catch {
      if (current === epoch) notice = "Não foi possível confirmar a publicação. O rascunho foi preservado. Verifique novamente.";
    } finally {
      if (current === epoch) { busy = false; render(); }
    }
  }
  async function publishDraft() {
    if (busy || uncertain || conflict || validate().length) return;
    const current=++epoch, candidate=prepareCampaignDraft(draft,base);
    const disclosures = disclosuresRequiringReview(base, candidate);
    const disclosureApproved = hasCurrentDisclosureApproval(base, candidate, reviewedDisclosure);
    if (disclosures.length && !disclosureApproved) return;
    reviewedDisclosure = null;
    pendingPublication = { revision, base: clone(base), candidate: clone(candidate) };
    busy=true; confirmPublish=false; notice="Publicando…"; render();
    try {
      const response=await fetch("/api/campaign-catalog",{method:"PUT",credentials:"same-origin",cache:"no-store",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({expectedRevision:revision,catalog:candidate,disclosureApproved})});
      if (current !== epoch || clearDeniedAccess(response)) return;
      const payload=await response.json();
      if (current !== epoch) return;
      if (response.status === 409 && ["revision_conflict", "source_etag_conflict", "readback_etag_conflict"].includes(payload.error)) { conflict=true; reconciliation=null; notice="Conflito de revisão. Compare o catálogo publicado para recuperar o rascunho."; return; }
      if (response.status === 409 && payload.error === "disclosure_review_required") { notice="Confirme novamente a divulgação pública antes de publicar."; return; }
      if (response.status === 409 && payload.error === "history_conflict") { notice="A alteração modificaria o histórico publicado. Revise o rascunho antes de publicar."; return; }
      const rejection=campaignPublicationRejection(response.status,payload.error);
      if (rejection) { pendingPublication=null; notice=rejection; return; }
      if (!response.ok || payload.revision !== revision+1 || !equal(payload.catalog,candidate)) throw new Error("unconfirmed");
      const read=await fetch("/api/campaign-catalog",{credentials:"same-origin",cache:"no-store"});
      if (current !== epoch || clearDeniedAccess(read, true)) return;
      const confirmed=await read.json();
      if (current !== epoch) return;
      if (!read.ok || confirmed.revision !== payload.revision || !equal(confirmed.catalog,candidate)) throw new Error("unconfirmed");
      historyView=null; pendingPublication=null; revision=confirmed.revision; base=clone(confirmed.catalog); draft=clone(base);
      notice="Publicação confirmada.";
    } catch { if (current === epoch) { uncertain=true; notice="Resultado da publicação não confirmado. Recarregue para verificar antes de tentar novamente."; } }
    finally { if (current === epoch) { busy=false; render(); } }
  }
  reset = () => { ++epoch; historyView=null; pendingPublication=null; reviewedDisclosure=null; revision=0; base=draft=null; selected=-1; kind="campaigns"; busy=uncertain=conflict=confirmPublish=false; reconciliation=null; notice=""; root.replaceChildren(); };
  tab.addEventListener("click", () => { if (!draft && !busy) load(); });
  window.addEventListener("beforeunload", event => { if (dirty()) { event.preventDefault(); event.returnValue=""; } });
}
if (typeof document !== "undefined") initialize();
