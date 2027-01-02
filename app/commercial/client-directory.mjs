export function sameDirectoryContext(requested, current) {
  return (requested || "") === (current || "");
}

export function mountClientDirectory({target, getCampaignId, fetcher=globalThis.fetch}) {
  const doc=target.ownerDocument;
  const el=(tag,text)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const box=el("div");box.className="client-directory";
  const label=el("label","Buscar cliente por nome ou ID ");
  const query=el("input");query.type="search";query.maxLength=160;label.append(query);
  const search=el("button","Buscar clientes");search.type="button";
  const status=el("p");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
  const list=el("ul");list.setAttribute("aria-label","Clientes autorizados");
  const more=el("button","Carregar mais clientes");more.type="button";more.hidden=true;
  box.append(label,search,status,list,more);(target.closest("label") || target).after(box);
  let generation=0, cursor=null, lastQuery="", lastCampaign="";
  async function load(append=false){
    const requestedCampaign=getCampaignId(), requestedQuery=query.value.trim();
    if(append && (!cursor || !sameDirectoryContext(lastCampaign,requestedCampaign) || lastQuery!==requestedQuery)){
      cursor=null;more.hidden=true;status.textContent="O contexto mudou. Faça uma nova busca.";return;
    }
    const run=++generation;
    if(!append){list.replaceChildren();cursor=null;more.hidden=true;}
    status.textContent="Buscando clientes…";search.disabled=true;more.disabled=true;
    try{
      const params=new URLSearchParams(), campaignId=requestedCampaign;
      if(campaignId)params.set("campaignId",campaignId);
      if(requestedQuery)params.set("q",requestedQuery);
      if(append)params.set("after",cursor);
      const response=await fetcher("/api/commercial-clients?"+params,{credentials:"same-origin",cache:"no-store"});
      if(run!==generation)return;
      if(response.status===401 || response.status===403 || response.status===409){
        list.replaceChildren();cursor=null;more.hidden=true;
        status.textContent="A consulta mudou ou o acesso terminou. Faça uma nova busca.";return;
      }
      const data=await response.json();
      if(run!==generation)return;
      if(!sameDirectoryContext(requestedCampaign,getCampaignId())){
        list.replaceChildren();cursor=null;more.hidden=true;status.textContent="A campanha mudou. Faça uma nova busca.";return;
      }
      if(!response.ok||!Array.isArray(data.clients))throw Error();
      cursor=typeof data.nextAfter==="string"?data.nextAfter:null;
      lastQuery=requestedQuery;lastCampaign=requestedCampaign;more.hidden=!cursor;
      let firstAdded=null;
      for(const client of data.clients){
        if(typeof client.id!=="string"||typeof client.name!=="string")continue;
        const item=el("li"),button=el("button",client.name+" · "+client.id);button.type="button";
        button.addEventListener("click",()=>{
          if(target.disabled || !sameDirectoryContext(requestedCampaign,getCampaignId())){
            list.replaceChildren();status.textContent="O contexto mudou. Faça uma nova busca.";return;
          }
          target.value=client.id;target.dispatchEvent(new Event("input",{bubbles:true}));
          status.textContent="Cliente selecionado: "+client.name;list.replaceChildren();target.focus();
        });
        item.append(button);list.append(item);firstAdded ||= button;
      }
      status.textContent=list.children.length?"Clientes encontrados: "+list.children.length+(cursor?" ou mais.":""):"Nenhum cliente autorizado encontrado.";
      if(append && firstAdded) firstAdded.focus();
    }catch{if(run===generation)status.textContent="Não foi possível consultar os clientes autorizados.";}
    finally{if(run===generation){search.disabled=false;more.disabled=false;}}
  }
  search.addEventListener("click",()=>load());
  more.addEventListener("click",()=>load(true));
  query.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();load();}});
  return ()=>{++generation;cursor=null;list.replaceChildren();more.hidden=true;more.disabled=false;status.textContent="";query.value="";search.disabled=false;};
}
