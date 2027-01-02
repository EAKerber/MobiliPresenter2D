import { getUser } from "@netlify/identity";
import { privateStore } from "../access/commercial-stores.mjs";
import { identityRoles } from "../access/identity-policy.mjs";
import { jsonResponse } from "../access/http.mjs";
import { projectClientDirectory } from "../access/commercial-client-directory.mjs";
import assignments from "../../app/core/commercial-assignments.js";
import resources from "../../app/core/commercial-resources.js";

export default async (request,context)=>{
  if(request.method!=="GET") return jsonResponse({error:"method_not_allowed"},405);
  const params=new URL(request.url).searchParams;
  if([...params.keys()].some(k=>!["campaignId","q","after"].includes(k)) ||
    ["campaignId","q","after"].some(k=>params.getAll(k).length>1)) return jsonResponse({error:"unsupported_query"},400);
  let user;
  try { user=await getUser(); } catch { return jsonResponse({error:"identity_unavailable"},503); }
  const roles=identityRoles(user);
  if(!user?.id || (!roles.has("admin")&&!roles.has("seller"))) return jsonResponse({error:user?.id?"forbidden":"unauthorized"},user?.id?403:401);
  try{
    const [directory,grants]=await Promise.all([
      resources.readCommercialResources(privateStore(context,"commercial-resources-v1")),
      assignments.readAssignments(privateStore(context,"commercial-assignments-v1"))
    ]);
    if(directory.kind==="invalid"||grants.kind==="invalid") return jsonResponse({error:"directory_unavailable"},503);
    const result=projectClientDirectory({user,grants:grants.assignments,resources:directory.value?.resources,
      campaignId:params.get("campaignId")||"",query:params.get("q")||"",after:params.get("after")||""});
    return result.ok?jsonResponse(result.data):jsonResponse({error:result.code},result.status);
  }catch{return jsonResponse({error:"directory_unavailable"},503);}
};
