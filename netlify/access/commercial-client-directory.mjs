import { hasCapability, identityRoles } from "./identity-policy.mjs";

const id=value=>typeof value==="string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value);

// Resources and grants must be loaded from private server stores.
export function projectClientDirectory({user,grants=[],resources,campaignId="",query="",after="",now=Date.now()}) {
  const roles=identityRoles(user);
  if(!user?.id || (!roles.has("admin") && !roles.has("seller"))) return {ok:false,status:user?.id?403:401,code:"forbidden"};
  if((campaignId && !id(campaignId)) || typeof query!=="string" || query.length>160 ||
    typeof after!=="string" || (after && !id(after))) return {ok:false,status:400,code:"invalid_filter"};
  const allowed=campaign=>hasCapability({user,capability:"commercial.negotiation.read",sellerAssignments:grants,
    resource:{campaignId:campaign,ownerSellerId:user.id},now});
  if(campaignId && !allowed(campaignId)) return {ok:false,status:403,code:"forbidden"};
  const latest=new Map();
  for(const row of resources?.clients||[]) if(!latest.has(row.id)||latest.get(row.id).revision<row.revision) latest.set(row.id,row);
  const needle=query.trim().toLocaleLowerCase("pt-BR");
  const clients=[];
  for(const row of latest.values()){
    const campaigns=row.campaignIds.filter(c=>allowed(c)&&(!campaignId||c===campaignId));
    if(!row.active || !campaigns.length || (needle && !(row.name+" "+row.id).toLocaleLowerCase("pt-BR").includes(needle))) continue;
    clients.push({id:row.id,name:row.name,campaignIds:campaigns});
  }
  clients.sort((a,b)=>a.name.localeCompare(b.name,"pt-BR")||a.id.localeCompare(b.id));
  // A cursor must still identify a visible result in the current scope.
  const index=after?clients.findIndex(row=>row.id===after):-1;
  if(after && index<0) return {ok:false,status:409,code:"directory_changed"};
  const page=clients.slice(index+1,index+101);
  const nextAfter=index+1+page.length<clients.length?page[page.length-1].id:null;
  return {ok:true,data:{clients:page,nextAfter,truncated:!!nextAfter}};
}
