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
  box.append(label,search,status,list);(target.closest("label") || target).after(box);
  let generation=0;
  async function load(){
    const run=++generation, requestedCampaign=getCampaignId();list.replaceChildren();status.textContent="Buscando clientes…";search.disabled=true;
    try{
      const params=new URLSearchParams(), campaignId=requestedCampaign;
      if(campaignId)params.set("campaignId",campaignId);
      if(query.value.trim())params.set("q",query.value.trim());
      const response=await fetcher("/api/commercial-clients?"+params,{credentials:"same-origin",cache:"no-store"});
      const data=await response.json();
      if(run!==generation)return;
      if(!sameDirectoryContext(requestedCampaign,getCampaignId())){
        status.textContent="A campanha mudou. Faça uma nova busca.";return;
      }
      if(!response.ok||!Array.isArray(data.clients))throw Error();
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
        item.append(button);list.append(item);
      }
      status.textContent=data.truncated?"Mostrando os primeiros 100 resultados. Refine a busca."
        :list.children.length?"Clientes encontrados: "+list.children.length:"Nenhum cliente autorizado encontrado.";
    }catch{if(run===generation)status.textContent="Não foi possível consultar os clientes autorizados.";}
    finally{if(run===generation)search.disabled=false;}
  }
  search.addEventListener("click",load);
  query.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();load();}});
  return ()=>{++generation;list.replaceChildren();status.textContent="";query.value="";search.disabled=false;};
}
