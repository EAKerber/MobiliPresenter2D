const capabilities=[
  ["commercial.negotiation.read","Consultar negociações"],
  ["commercial.negotiation.write","Editar negociações"],
  ["commercial.sale.confirm","Confirmar vendas"]
];
const idPattern=/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;
const clone=value=>structuredClone(value);
const normalize=rows=>rows.map(({identityId,campaignId,active,expiresAt,capabilities})=>
  ({identityId,campaignId,active,expiresAt,capabilities:[...capabilities]}));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function validCommercialAssignments(rows,campaignIds){
  if(!Array.isArray(rows)||rows.length>500)return false;
  const keys=new Set();
  for(const r of rows){
    if(!r||typeof r.identityId!=="string"||typeof r.campaignId!=="string"||!idPattern.test(r.identityId)||!idPattern.test(r.campaignId)||!campaignIds.has(r.campaignId)
      ||typeof r.active!=="boolean"||!Array.isArray(r.capabilities)||!r.capabilities.length
      ||new Set(r.capabilities).size!==r.capabilities.length
      ||r.capabilities.some(c=>!capabilities.some(([id])=>id===c)))return false;
    if(r.expiresAt!==null && (typeof r.expiresAt!=="string" || !Number.isFinite(Date.parse(r.expiresAt))
      ||new Date(r.expiresAt).toISOString()!==r.expiresAt))return false;
    const key=JSON.stringify([r.identityId,r.campaignId]);if(keys.has(key))return false;keys.add(key);
  }
  return true;
}
// Merge only independent identity/campaign records. Concurrent changes to the
// same grant require manual review, including revocation versus modification.
export function reconcileCommercialAssignments(base, local, remote, campaignIds) {
  if (![base, local, remote].every(rows => validCommercialAssignments(rows, campaignIds))) {
    return { assignments: null, conflicts: ["invalid_assignments"] };
  }
  const key = row => JSON.stringify([row.identityId, row.campaignId]);
  const canonical = row => row === undefined ? undefined : JSON.stringify({
    identityId: row.identityId, campaignId: row.campaignId, active: row.active,
    expiresAt: row.expiresAt, capabilities: [...row.capabilities].sort()
  });
  const index = rows => new Map(rows.map(row => [key(row), row]));
  const before = index(base), ours = index(local), theirs = index(remote);
  const merged = new Map(theirs), conflicts = [];
  for (const id of new Set([...before.keys(), ...ours.keys()])) {
    const old = before.get(id), mine = ours.get(id), current = theirs.get(id);
    if (canonical(mine) === canonical(old) || canonical(mine) === canonical(current)) continue;
    if (canonical(current) !== canonical(old)) { conflicts.push(id); continue; }
    if (mine === undefined) merged.delete(id);
    else merged.set(id, clone(mine));
  }
  return { assignments: conflicts.length ? null : [...merged.values()], conflicts };
}
export function mountCommercialAssignments(root,tab){
  let epoch=0,revision=0,base=null,draft=null,campaigns=[],busy=false,uncertain=false,conflict=false,recovery=null,confirm=false,notice="";
  const el=(tag,text,attrs={})=>{
    const node=document.createElement(tag);if(text!==null&&text!==undefined)node.textContent=text;
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);return node;
  };
  const btn=(label,action,primary=false)=>{
    const node=el("button",label,{type:"button",class:"button "+(primary?"button--primary":"button--secondary")});
    node.addEventListener("click",action);return node;
  };
  const dirty=()=>draft!==null && !same(normalize(draft),normalize(base||[]));
  function changed(){
    confirm=false;notice="";recovery=null;
    root.querySelector("[data-assignment-confirm]")?.remove();
    const publish=root.querySelector("[data-assignment-publish]");if(publish)publish.disabled=busy||uncertain||conflict||!dirty();
    const status=root.querySelector("[data-assignment-status]");if(status)status.textContent=dirty()?"Alterações não publicadas.":"";
  }
  function field(parent,label,control){
    control.setAttribute("aria-label",label);
    const wrap=el("label",null,{class:"admin-field"});wrap.append(el("span",label),control);parent.append(wrap);return control;
  }
  function input(parent,label,value,update,type="text"){
    const node=el("input",null,{type});
    if(type==="checkbox")node.checked=Boolean(value);else node.value=value??"";
    field(parent,label,node);node.addEventListener("input",()=>{update(type==="checkbox"?node.checked:node.value);changed();});return node;
  }
  function render(){
    const focus=[...root.querySelectorAll("button,input,select")].indexOf(document.activeElement);
    root.replaceChildren();root.setAttribute("aria-busy",String(busy));
    root.append(el("h2","Atribuições comerciais"));
    root.append(el("p","Defina as permissões de cada identidade por campanha. O identificador deve corresponder ao usuário no provedor de identidade, com papel de vendedor. A existência da conta não é consultada aqui.",{class:"admin-note"}));
    root.append(el("p",notice,{"data-assignment-status":"",role:"status","aria-live":"polite",class:"message"}));
    if(!draft){const loadButton=btn(busy?"Carregando…":"Carregar atribuições",load);loadButton.disabled=busy;root.append(loadButton);return;}
    if(!campaigns.length)root.append(el("p","Nenhuma campanha publicada disponível. Publique uma campanha antes de criar atribuições.",{class:"admin-note"}));
    draft.forEach((row,index)=>{
      const group=el("fieldset",null,{class:"campaign-fieldset"});group.append(el("legend","Atribuição "+(index+1)));root.append(group);
      input(group,"ID da identidade",row.identityId,v=>{row.identityId=v.trim();});
      const select=el("select");select.append(el("option","Selecione uma campanha",{value:""}));
      for(const c of campaigns)select.append(el("option",c.name+" ("+c.id+")",{value:c.id}));
      if(row.campaignId && !campaigns.some(c=>c.id===row.campaignId))select.append(el("option",row.campaignId+" (indisponível)",{value:row.campaignId}));
      select.value=row.campaignId;field(group,"Campanha",select);
      select.addEventListener("change",()=>{row.campaignId=select.value;changed();});
      input(group,"Ativa",row.active,v=>{row.active=v;},"checkbox");
      input(group,"Expira em UTC (ISO, vazio sem prazo)",row.expiresAt,v=>{row.expiresAt=v.trim()||null;});
      const caps=el("fieldset",null,{class:"campaign-fieldset"});caps.append(el("legend","Permissões"));group.append(caps);
      for(const [id,label] of capabilities)input(caps,label,row.capabilities.includes(id),v=>{
        row.capabilities=v?[...row.capabilities,id]:row.capabilities.filter(c=>c!==id);
      },"checkbox");
      group.append(btn("Remover atribuição",()=>{draft.splice(index,1);changed();render();}));
    });
    const add=btn("Adicionar atribuição",()=>{draft.push({identityId:"",campaignId:"",active:false,expiresAt:null,capabilities:[]});changed();render();});
    add.disabled=!campaigns.length||draft.length>=500;root.append(add);
    const actions=el("div",null,{class:"editor-actions__buttons"});root.append(actions);
    actions.append(btn("Recarregar atribuições",()=>{if(!dirty()||window.confirm("Descartar alterações locais e recarregar?"))load();}));
    const publish=btn("Publicar atribuições",()=>{
      if(!validCommercialAssignments(draft,new Set(campaigns.map(c=>c.id)))){
        notice="Confira os IDs, a campanha, a validade UTC e as permissões. A combinação identidade/campanha deve ser única.";
        root.querySelector("[data-assignment-status]").textContent=notice;return;
      }
      confirm=true;render();
    },true);
    publish.setAttribute("data-assignment-publish","");publish.disabled=busy||uncertain||conflict||!dirty();actions.append(publish);
    if(conflict||uncertain){
      actions.append(btn("Comparar com atribuições publicadas",compareLatest));
      if(recovery){
        const box=el("div",null,{class:"editor-card","data-assignment-recovery":""});root.append(box);
        box.append(el("p","Combinação disponível. Revise as permissões antes de publicar."));
        box.append(btn("Usar rascunho combinado",()=>{
          if(!recovery)return;
          revision=recovery.revision;base=clone(recovery.base);draft=clone(recovery.draft);campaigns=recovery.campaigns;
          recovery=null;conflict=uncertain=confirm=false;notice="Rascunho recuperado. Revise antes de publicar.";render();
        }));
      }
    }
    if(confirm){
      const box=el("div",null,{class:"editor-card","data-assignment-confirm":""});root.append(box);
      box.append(el("p","Confirmar a alteração das permissões comerciais?"));
      box.append(btn("Confirmar publicação",save,true),btn("Cancelar",()=>{confirm=false;render();}));
    }
    if(busy)root.querySelectorAll("button,input,select").forEach(n=>{n.disabled=true;});
    else if(focus>=0){const next=[...root.querySelectorAll("button,input,select")][focus];if(next&&!next.disabled)next.focus();}
  }
  async function load(){
    const run=++epoch;busy=true;notice="Carregando atribuições…";render();
    try{
      const [response,catalog]=await Promise.all([
        fetch("/api/commercial-assignments",{credentials:"same-origin",cache:"no-store"}),
        fetch("/api/campaign-catalog",{credentials:"same-origin",cache:"no-store"})
      ]);
      const [data,publication]=await Promise.all([response.json(),catalog.json()]);
      if(run!==epoch)return;
      if(!response.ok||!catalog.ok||!Number.isSafeInteger(data.revision)||data.revision<0
        ||!Array.isArray(data.assignments)||!Array.isArray(publication.catalog?.campaigns??[]))throw Error();
      campaigns=(publication.catalog?.campaigns||[]).map(({id,name})=>({id,name}));
      revision=data.revision;base=normalize(data.assignments);draft=clone(base);
      uncertain=conflict=confirm=false;recovery=null;notice="Atribuições carregadas.";
    }catch{if(run===epoch)notice="Não foi possível carregar atribuições e campanhas.";}
    finally{if(run===epoch){busy=false;render();}}
  }
  async function compareLatest(){
    if(busy||(!conflict&&!uncertain)||!draft)return;
    const run=++epoch;busy=true;recovery=null;notice="Comparando atribuições…";render();
    try{
      const [response,catalog]=await Promise.all([
        fetch("/api/commercial-assignments",{credentials:"same-origin",cache:"no-store"}),
        fetch("/api/campaign-catalog",{credentials:"same-origin",cache:"no-store"})
      ]);
      const [data,publication]=await Promise.all([response.json(),catalog.json()]);
      if(run!==epoch)return;
      if(!response.ok||!catalog.ok||!Number.isSafeInteger(data.revision)||data.revision<revision
        ||!Array.isArray(data.assignments)||!Array.isArray(publication.catalog?.campaigns??[]))throw Error();
      const latest=(publication.catalog?.campaigns||[]).map(({id,name})=>({id,name}));
      const merged=reconcileCommercialAssignments(base||[],draft,data.assignments,new Set(latest.map(c=>c.id)));
      if(!merged.assignments){notice="Há alterações concorrentes nas mesmas atribuições ou vínculos inválidos. O rascunho foi preservado.";return;}
      recovery={revision:data.revision,base:normalize(data.assignments),draft:normalize(merged.assignments),campaigns:latest};
      notice="Comparação concluída. Nenhuma permissão foi publicada.";
    }catch{if(run===epoch)notice="Falha na comparação. O rascunho foi preservado.";}
    finally{if(run===epoch){busy=false;render();}}
  }
  async function save(){
    if(busy||uncertain||conflict||!dirty())return;
    const run=++epoch, assignments=normalize(draft);
    busy=true;confirm=false;notice="Publicando…";render();
    try{
      const response=await fetch("/api/commercial-assignments",{method:"PUT",credentials:"same-origin",cache:"no-store",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({expectedRevision:revision,assignments})});
      const data=await response.json();if(run!==epoch)return;
      if(response.status===409){conflict=true;notice="Conflito de revisão. Compare para recuperar o rascunho.";return;}
      if(response.status===422){notice="A publicação foi rejeitada. Confira as atribuições.";return;}
      if(!response.ok||data.revision!==revision+1||!same(normalize(data.assignments),assignments))throw Error();
      const read=await fetch("/api/commercial-assignments",{credentials:"same-origin",cache:"no-store"});
      const confirmed=await read.json();if(run!==epoch)return;
      if(!read.ok||confirmed.revision!==data.revision||!same(normalize(confirmed.assignments),assignments))throw Error();
      revision=confirmed.revision;base=clone(assignments);draft=clone(base);notice="Publicação confirmada.";
    }catch{if(run===epoch){uncertain=true;notice="Resultado não confirmado. Recarregue antes de tentar novamente.";}}
    finally{if(run===epoch){busy=false;render();}}
  }
  function reset(){++epoch;revision=0;base=draft=null;campaigns=[];busy=uncertain=conflict=confirm=false;recovery=null;notice="";root.replaceChildren();}
  tab.addEventListener("click",()=>{if(!draft&&!busy)load();});
  window.addEventListener("beforeunload",event=>{if(dirty()){event.preventDefault();event.returnValue="";}});
  return reset;
}
