import { mountCommercialAssignments } from "./commercial-assignments-admin.mjs";
import "../core/commercial-template-render.js";

// Preview uses synthetic values only and never approves or publishes a model.
export function previewCommercialTemplate(template, { modules = [], services = [] } = {}) {
  const id = value => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value);
  const revision = value => Number.isSafeInteger(value) && value > 0;
  const text = value => typeof value === "string" && value.trim().length > 0;
  const requireValue = (condition, code) => { if (!condition) throw new Error(code); };
  requireValue(Array.isArray(modules) && modules.every(id) && Array.isArray(services) && services.every(id)
    && id(template?.campaignId), "invalid_preview");
  const render = globalThis.CasaCommercialTemplateRenderer.createRenderer({ requireValue, id, revision, text });
  return render(template, { modules: modules.map(id => ({ id })),
    state: { globalSelections: { serviceIds: services } }, context: { campaignId: template.campaignId } },
    { id: "preview-client", name: "Cliente de exemplo" }, { netCents: 100000 });
}

const labels={clients:"Clientes",sellers:"Vendedores",policies:"Políticas comerciais",templates:"Modelos de contrato"};
const empty=()=>({clients:[],sellers:[],policies:[],templates:[]});
const clone=value=>structuredClone(value);
const newRow=kind=>kind==="clients" || kind==="sellers"
  ? {id:"",revision:1,name:"",active:false,campaignIds:[]}
  : kind==="policies"
    ? {id:"",revision:1,campaignId:"",collectionId:"",collectionRevision:1,status:"draft",approval:null,
      discount:{basis:"configuration-total",maxBps:0},cost:{basis:"module-and-global",moduleCents:{},globalCents:{}},
      commission:{basis:"net-sale",bps:0},bonus:{basis:"fixed",cents:0}}
    : {id:"",revision:1,campaignId:"",status:"draft",approval:null,sections:[]};
export function moveTemplateItem(items,index,offset){
  const target=index+offset;
  if(!Array.isArray(items)||!Number.isInteger(index)||![-1,1].includes(offset)
    ||index<0||index>=items.length||target<0||target>=items.length)return false;
  [items[index],items[target]]=[items[target],items[index]];
  return true;
}
export function reconcileCommercialResources(base,local,remote){
  const result={}, key=r=>JSON.stringify([r.id,r.revision]), same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  for(const kind of ["clients","sellers","policies","templates"]){
    const index=rows=>{
      if(!Array.isArray(rows))return null;
      const map=new Map();
      for(const row of rows){if(!row||map.has(key(row)))return null;map.set(key(row),row);}
      return map;
    };
    const before=index(base?.[kind]||[]), ours=index(local?.[kind]), theirs=index(remote?.[kind]||[]);
    if(!before||!ours||!theirs)return null;
    for(const [k,row] of before)if(!same(ours.get(k),row)||!same(theirs.get(k),row))return null;
    for(const [k,row] of ours){
      if(theirs.has(k)&&!same(theirs.get(k),row))return null;
      if(!theirs.has(k))theirs.set(k,structuredClone(row));
    }
    result[kind]=[...theirs.values()];
    const versions=new Map();
    for(const row of result[kind]){
      if(!versions.has(row.id))versions.set(row.id,[]);
      versions.get(row.id).push(row.revision);
    }
    for(const revs of versions.values())if(revs.some((_,i)=>!revs.includes(i+1)))return null;
  }
  return result;
}
let reset=()=>{};
export function resetCommercialResources(){reset();}
function initialize(){
  const root=document.querySelector("[data-commercial-resources]");
  const tab=document.querySelector('[data-admin-tab="commercial-resources"]');
  if(!root || !tab)return;
  const assignmentRoot=elForAssignments();
  function elForAssignments(){
    const section=document.createElement("section");
    section.setAttribute("data-commercial-assignments","");
    root.after(section);return section;
  }
  const resetAssignments=mountCommercialAssignments(assignmentRoot,tab);
  let epoch=0, revision=0, base=null, draft=null, choices={campaigns:[],collections:[]};
  let kind="clients", selected=-1, busy=false, uncertain=false, confirmation=false, notice="";
  const reviewedTemplates=new Map();
  let conflict=false,recovery=null;
  function el(tag,text,attrs={}){
    const node=document.createElement(tag);
    if(text!==null && text!==undefined)node.textContent=text;
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
    return node;
  }
  function button(text,fn,primary=false){
    const node=el("button",text,{type:"button",class:"button "+(primary?"button--primary":"button--secondary")});
    node.addEventListener("click",fn);return node;
  }
  const dirty=()=>draft && JSON.stringify(draft)!==JSON.stringify(base || empty());
  function changed(){
    confirmation=false;notice="";
    root.querySelectorAll("[data-template-preview]").forEach(node=>node.replaceChildren());
    reviewedTemplates.clear();recovery=null;
    root.querySelector("[data-commercial-recovery]")?.remove();
    root.querySelectorAll("[data-template-review]").forEach(node=>{node.checked=false;});
    root.querySelector("[data-commercial-confirm]")?.remove();
    const publish=root.querySelector("[data-commercial-publish]");
    if(publish)publish.disabled=busy||uncertain||conflict||!dirty();
    const status=root.querySelector("[data-commercial-status]");
    if(status)status.textContent=dirty()?"Alterações locais não publicadas.":"";
  }
  function field(parent,label,input){
    input.setAttribute("aria-label",label);
    const wrap=el("label",null,{class:"admin-field"});
    wrap.append(el("span",label),input);parent.append(wrap);return input;
  }
  function input(parent,label,value,update,type="text",disabled=false){
    const node=el("input",null,{type});
    if(type==="checkbox")node.checked=Boolean(value);else node.value=value??"";
    if(type==="number"){node.min="0";node.step="1";}
    node.disabled=disabled;
    node.addEventListener("input",()=>{update(type==="checkbox"?node.checked:type==="number"?(node.value===""?null:Number(node.value)):node.value);changed();});
    return field(parent,label,node);
  }
  function select(parent,label,value,options,update,disabled=false,track=true){
    const node=el("select");node.disabled=disabled;
    for(const [key,name] of options){const option=el("option",name);option.value=key;node.append(option);}
    node.value=value??"";
    node.addEventListener("change",()=>{update(node.value);if(track)changed();render();});
    return field(parent,label,node);
  }
  function group(parent,title){
    const node=el("fieldset",null,{class:"campaign-fieldset"});
    node.append(el("legend",title));parent.append(node);return node;
  }
  function mapEditor(parent,values,title,nested=false){
    const box=group(parent,title);
    for(const [key,value] of Object.entries(values)){
      const row=el("div",null,{class:"editor-card campaign-entry"});box.append(row);
      const keyInput=field(row,"Identificador",el("input",null,{type:"text"}));keyInput.value=key;
      keyInput.addEventListener("change",()=>{
        const next=keyInput.value.trim();
        if(!next || ["__proto__","constructor","prototype"].includes(next) || (next!==key && Object.hasOwn(values,next))){keyInput.value=key;return;}
        if(next!==key){values[next]=values[key];delete values[key];changed();render();}
      });
      if(nested)mapEditor(row,value,"Valores globais");
      else input(row,"Valor em centavos",value,v=>{values[key]=v;},"number");
      row.append(button("Remover",()=>{delete values[key];changed();render();}));
    }
    box.append(button("Adicionar",()=>{
      if(Object.hasOwn(values,""))return;
      values[""]=nested?{}:null;changed();render();
    }));
  }
  function campaignSelect(parent,row,locked){
    select(parent,"Campanha",row.campaignId,[["","Selecione"],...choices.campaigns.map(c=>[c.id,c.name+" ("+c.id+")"])],
      v=>{row.campaignId=v;},locked);
  }
  function orderButtons(parent,items,index,label,key){
    for(const [offset,caption] of [[-1,"Mover "+label+" para cima"],[1,"Mover "+label+" para baixo"]]){
      const control=button(caption,()=>{
        if(moveTemplateItem(items,index,offset)){
          changed();render();
          const nextKey=key(index+offset);
          const controls=[...root.querySelectorAll("[data-template-order]")].filter(n=>n.dataset.templateOrder===nextKey);
          (controls.find(n=>n.dataset.direction===String(offset)&&!n.disabled)||controls.find(n=>!n.disabled))?.focus();
        }
      });
      control.dataset.templateOrder=key(index);control.dataset.direction=String(offset);
      control.disabled=index+offset<0||index+offset>=items.length;
      parent.append(control);
    }
  }
  function renderRow(parent,row,locked){
    input(parent,"Identificador",row.id,v=>{row.id=v;},"text",locked);
    input(parent,"Revisão",row.revision,()=>{},"number",true);
    if(kind==="clients" || kind==="sellers"){
      input(parent,"Nome",row.name,v=>{row.name=v;},"text",locked);
      input(parent,"Ativo",row.active,v=>{row.active=v;},"checkbox",locked);
      const box=group(parent,"Campanhas associadas");
      for(const c of choices.campaigns)input(box,c.name+" ("+c.id+")",row.campaignIds.includes(c.id),v=>{
        row.campaignIds=v?[...row.campaignIds,c.id]:row.campaignIds.filter(id=>id!==c.id);
      },"checkbox",locked);
      if(!choices.campaigns.length)box.append(el("p","Publique uma campanha primeiro."));
      return;
    }
    campaignSelect(parent,row,locked);
    select(parent,"Estado",row.status,[["draft","Rascunho"],["approved","Aprovado"],["retired","Retirado"]],
      v=>{row.status=v;row.approval=null;},locked);
    if(row.status==="approved")parent.append(el("p","A aprovação será registrada com o usuário e horário do servidor.",{class:"admin-note"}));
    if(kind==="policies"){
      select(parent,"Coleção e revisão",JSON.stringify([row.collectionId,row.collectionRevision]),
        [["","Selecione"],...choices.collections.map(c=>[JSON.stringify([c.id,c.revision]),c.id+" · revisão "+c.revision])],
        v=>{const [id,revision]=v?JSON.parse(v):["",1];row.collectionId=id;row.collectionRevision=revision;},locked);
      const discount=group(parent,"Desconto sobre o total");
      input(discount,"Máximo em pontos-base",row.discount.maxBps,v=>{row.discount.maxBps=v;},"number",locked);
      const cost=group(parent,"Custos");
      if(!locked){mapEditor(cost,row.cost.moduleCents,"Módulos");mapEditor(cost,row.cost.globalCents,"Itens globais por grupo",true);}
      else cost.append(el("pre",JSON.stringify(row.cost,null,2)));
      const commission=group(parent,"Comissão");
      commission.append(el("p",locked && row.commission.basis==="gross-sale"
        ? "Base histórica: venda bruta." : "Base fixa: venda líquida após desconto."));
      input(commission,"Pontos-base",row.commission.bps,v=>{row.commission.bps=v;},"number",locked);
      const bonus=group(parent,"Bônus");
      select(bonus,"Base",row.bonus.basis,[["fixed","Fixo"],["gross-sale","Venda bruta"],["net-sale","Venda líquida"]],v=>{
        row.bonus=v==="fixed"?{basis:v,cents:0}:{basis:v,bps:0};
      },locked);
      const fixed=row.bonus.basis==="fixed";
      input(bonus,fixed?"Valor em centavos":"Pontos-base",fixed?row.bonus.cents:row.bonus.bps,
        v=>{if(fixed)row.bonus.cents=v;else row.bonus.bps=v;},"number",locked);
    }else{
      if(!locked && row.status==="approved"){
        const review=el("input",null,{type:"checkbox","data-template-review":""});
        const key=JSON.stringify([row.id,row.revision]);
        review.checked=reviewedTemplates.get(key)===JSON.stringify(row);
        field(parent,"Revisei e aprovo manualmente o texto deste modelo",review);
        review.addEventListener("change",()=>{
          if(review.checked)reviewedTemplates.set(key,JSON.stringify(row));else reviewedTemplates.delete(key);
          confirmation=false;root.querySelector("[data-commercial-confirm]")?.remove();
        });
      }
      const preview=group(parent,"Prévia do modelo");
      preview.append(el("p","Simulação com Cliente de exemplo e total de R$ 1.000,00. Não publica nem aprova o texto.", {class:"admin-note"}));
      const moduleIds=field(preview,"IDs de módulos presentes, separados por vírgula",el("input",null,{type:"text"}));
      const serviceIds=field(preview,"IDs de serviços presentes, separados por vírgula",el("input",null,{type:"text"}));
      const output=el("div",null,{"aria-live":"polite","data-template-preview":""});
      for(const field of [moduleIds,serviceIds])field.addEventListener("input",()=>output.replaceChildren());
      preview.append(button("Gerar prévia",()=>{
        output.replaceChildren();
        const parse=value=>value.split(",").map(item=>item.trim()).filter(Boolean);
        try {
          const document=previewCommercialTemplate(row,{modules:parse(moduleIds.value),services:parse(serviceIds.value)});
          for(const section of document.sections){
            output.append(el("h4",section.title));
            for(const clause of section.clauses)output.append(el("p",clause.text));
          }
        } catch { output.append(el("p","Confira identificadores, seções, cláusulas e variáveis do modelo antes de gerar a prévia.")); }
      }),output);
      const sections=group(parent,"Seções");
      row.sections.forEach((section,index)=>{
        const card=el("div",null,{class:"editor-card campaign-entry"});sections.append(card);
        input(card,"Identificador da seção",section.id,v=>{section.id=v;},"text",locked);
        input(card,"Título",section.title,v=>{section.title=v;},"text",locked);
        if(!locked)orderButtons(card,row.sections,index,"seção",i=>"section:"+i);
        const clauses=group(card,"Cláusulas");
        section.clauses.forEach((clause,i)=>{
          const item=el("div",null,{class:"editor-card campaign-entry"});clauses.append(item);
          input(item,"Identificador da cláusula",clause.id,v=>{clause.id=v;},"text",locked);
          input(item,"Texto",clause.text,v=>{clause.text=v;},"text",locked);
          input(item,"Condicional",Boolean(clause.when),v=>{clause.when=v?{kind:"module",id:"",present:true}:null;},"checkbox",locked)
            .addEventListener("change",render);
          if(clause.when){
            select(item,"Tipo",clause.when.kind,[["module","Módulo"],["service","Serviço"]],v=>{clause.when.kind=v;},locked);
            input(item,"Identificador da condição",clause.when.id,v=>{clause.when.id=v;},"text",locked);
            input(item,"Deve estar presente",clause.when.present,v=>{clause.when.present=v;},"checkbox",locked);
          }
          if(!locked)orderButtons(item,section.clauses,i,"cláusula",j=>"clause:"+index+":"+j);
          if(!locked)item.append(button("Remover cláusula",()=>{section.clauses.splice(i,1);changed();render();}));
        });
        if(!locked)clauses.append(button("Adicionar cláusula",()=>{section.clauses.push({id:"",text:"",when:null});changed();render();}));
        if(!locked)card.append(button("Remover seção",()=>{row.sections.splice(index,1);changed();render();}));
      });
      if(!locked)sections.append(button("Adicionar seção",()=>{row.sections.push({id:"",title:"",clauses:[]});changed();render();}));
      parent.append(el("p","Variáveis disponíveis {{clientName}}, {{campaignId}} e {{totalBRL}}.",{class:"admin-note"}));
    }
  }
  function render(){
    const controls=[...root.querySelectorAll("button,input,select")], focus=controls.indexOf(document.activeElement);
    root.replaceChildren();root.setAttribute("aria-busy",String(busy));
    root.append(el("h2","Recursos comerciais"));
    root.append(el("p","Crie versões de clientes, vendedores, políticas e modelos. Versões publicadas são preservadas.",{class:"admin-note"}));
    root.append(el("p",notice,{"data-commercial-status":"",role:"status","aria-live":"polite"}));
    if(!draft){const loadButton=button(busy?"Carregando…":"Carregar recursos",load);loadButton.disabled=busy;root.append(loadButton);return;}
    select(root,"Tipo de recurso",kind,Object.entries(labels),v=>{kind=v;selected=-1;},false,false);
    const rows=draft[kind];
    select(root,"Registro",String(selected),[["-1","Selecione"],...rows.map((row,i)=>[String(i),(row.name||row.id||"Novo")+" · revisão "+row.revision])],
      v=>{selected=Number(v);},false,false);
    root.append(button("Adicionar registro",()=>{rows.push(newRow(kind));selected=rows.length-1;changed();render();}));
    const row=rows[selected];
    if(row){
      const published=Boolean(base?.[kind].some(old=>old.id===row.id && old.revision===row.revision));
      const card=group(root,labels[kind]);renderRow(card,row,published);
      if(published){
        card.append(button("Criar nova versão",()=>{
          const latest=Math.max(...rows.filter(r=>r.id===row.id).map(r=>r.revision));
          if(rows.some(r=>r.id===row.id && r.revision>row.revision))return;
          const next=clone(row);next.revision=latest+1;
          if(kind==="policies" || kind==="templates"){next.status="draft";next.approval=null;}
          if(kind==="policies")next.commission.basis="net-sale";
          rows.push(next);selected=rows.length-1;changed();render();
        }));
      }else card.append(button("Remover rascunho",()=>{rows.splice(selected,1);selected=-1;changed();render();}));
    }
    const actions=el("div",null,{class:"editor-actions__buttons"});root.append(actions);
    actions.append(button("Recarregar recursos",()=>{if(!dirty()||window.confirm("Descartar o rascunho local e recarregar?"))load();}));
    const publish=button("Publicar recursos",()=>{
      confirmation=true;render();
    },true);
    publish.setAttribute("data-commercial-publish","");publish.disabled=busy||uncertain||conflict||!dirty();actions.append(publish);
    if(conflict){
      const compare=button("Comparar com recursos publicados",compareLatest);compare.disabled=busy;actions.append(compare);
      if(recovery){
        const box=el("div",null,{class:"editor-card","data-commercial-recovery":""});root.append(box);
        box.append(el("p","Combinação disponível. Revise os registros e confirme novamente os textos antes de publicar."));
        box.append(button("Usar rascunho combinado",()=>{
          if(!recovery)return;
          revision=recovery.revision;base=clone(recovery.base);draft=clone(recovery.draft);
          choices=recovery.choices;recovery=null;conflict=uncertain=confirmation=false;
          reviewedTemplates.clear();selected=-1;notice="Rascunho recuperado. Revise antes de publicar.";render();
        }));
      }
    }
    if(confirmation){
      const box=el("div",null,{class:"editor-card","data-commercial-confirm":""});root.append(box);
      box.append(el("p","Confirmar a publicação destas novas versões?"));
      box.append(button("Confirmar publicação",save,true),button("Cancelar",()=>{confirmation=false;render();}));
    }
    if(busy)root.querySelectorAll("input,select,button").forEach(node=>{node.disabled=true;});
    else if(focus>=0){const next=[...root.querySelectorAll("button,input,select")][focus];if(next&&!next.disabled)next.focus();}
  }
  async function load(){
    const run=++epoch;busy=true;notice="Carregando recursos…";render();
    try{
      const response=await fetch("/api/commercial-resources",{credentials:"same-origin",cache:"no-store"});
      const data=await response.json();
      if(run!==epoch)return;
      if(response.status===401 || response.status===403){
        base=draft=null;revision=0;selected=-1;uncertain=confirmation=false;
        notice=response.status===401?"Entre novamente para consultar os recursos.":"Sua conta não tem permissão para consultar os recursos.";
        return;
      }
      if(!response.ok || !Number.isSafeInteger(data.revision) || data.revision<0 || !data.choices
        || (data.resources!==null && !Object.keys(labels).every(k=>Array.isArray(data.resources?.[k]))))throw Error();
      revision=data.revision;base=data.resources?clone(data.resources):null;draft=base?clone(base):empty();
      reviewedTemplates.clear();conflict=false;recovery=null;choices=data.choices;selected=-1;uncertain=confirmation=false;notice=base?"Recursos carregados.":"Nenhum recurso publicado.";
    }catch{if(run===epoch)notice="Não foi possível carregar os recursos.";}
    finally{if(run===epoch){busy=false;render();}}
  }
  async function compareLatest(){
    if(busy||!conflict)return;
    const run=++epoch;busy=true;recovery=null;notice="Comparando recursos…";render();
    try{
      const response=await fetch("/api/commercial-resources",{credentials:"same-origin",cache:"no-store"});
      const data=await response.json();
      if(run!==epoch)return;
      if(!response.ok||!Number.isSafeInteger(data.revision)||data.revision<revision||!data.choices
        ||(data.resources===null?data.revision!==0:!Object.keys(labels).every(k=>Array.isArray(data.resources?.[k]))))throw Error();
      const merged=reconcileCommercialResources(base,draft,data.resources);
      if(!merged){notice="Há versões concorrentes ou alterações em registros publicados. O rascunho foi preservado; revise ou recarregue descartando-o.";return;}
      recovery={revision:data.revision,base:data.resources,draft:merged,choices:data.choices};
      notice="Comparação concluída. Nenhum recurso foi publicado.";
    }catch{if(run===epoch)notice="Falha na comparação. O rascunho foi preservado.";}
    finally{if(run===epoch){busy=false;render();}}
  }
  async function save(){
    if(busy||uncertain||conflict||!dirty())return;
    const approved=draft.templates.filter(row=>row.status==="approved" && !base?.templates.some(old=>old.id===row.id && old.revision===row.revision));
    if(approved.some(row=>reviewedTemplates.get(JSON.stringify([row.id,row.revision]))!==JSON.stringify(row))){
      notice="Revise e confirme manualmente cada novo modelo aprovado antes de publicar.";render();return;
    }
    const reviewed=approved.map(({id,revision})=>({id,revision}));
    const run=++epoch;busy=true;confirmation=false;notice="Publicando…";render();
    try{
      const response=await fetch("/api/commercial-resources",{method:"PUT",credentials:"same-origin",cache:"no-store",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({expectedRevision:revision,resources:draft,reviewedTemplates:reviewed})});
      const data=await response.json();
      if(run!==epoch)return;
      if(response.status===409 && ["revision_conflict","source_etag_conflict"].includes(data.error)){conflict=true;notice="Conflito de revisão. Compare para recuperar o rascunho.";return;}
      if(response.status===422){notice="Dados inválidos. Confira os campos e referências ("+data.error+").";return;}
      if(!response.ok||data.revision!==revision+1||!data.resources)throw Error();
      const read=await fetch("/api/commercial-resources",{credentials:"same-origin",cache:"no-store"});
      const confirmed=await read.json();
      if(!read.ok||confirmed.revision!==data.revision||JSON.stringify(confirmed.resources)!==JSON.stringify(data.resources))throw Error();
      revision=data.revision;base=clone(data.resources);draft=clone(base);choices=confirmed.choices;reviewedTemplates.clear();notice="Publicação confirmada.";
    }catch{if(run===epoch){uncertain=true;notice="Resultado não confirmado. Recarregue antes de tentar novamente.";}}
    finally{if(run===epoch){busy=false;render();}}
  }
  reset=()=>{reviewedTemplates.clear();resetAssignments();++epoch;revision=0;base=draft=null;choices={campaigns:[],collections:[]};kind="clients";selected=-1;busy=uncertain=conflict=confirmation=false;recovery=null;notice="";root.replaceChildren();};
  tab.addEventListener("click",()=>{if(!draft&&!busy)load();});
  window.addEventListener("beforeunload",event=>{if(dirty()){event.preventDefault();event.returnValue="";}});
}
if(typeof document!=="undefined")initialize();
