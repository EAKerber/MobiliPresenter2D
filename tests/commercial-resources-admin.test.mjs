import assert from "node:assert/strict";
import {createCommercialResourcesHandler} from "../netlify/access/commercial-resources-handler.mjs";
import campaign from "../app/core/campaign-publication.js";
import contract from "../app/core/campaign-contract.js";

function memoryStore(){
  let value=null,version=0;
  return {
    async getWithMetadata(){return value===null?null:{data:JSON.stringify(value),etag:String(version)};},
    async setJSON(key,next,condition){
      if((condition.onlyIfNew && value!==null)||(condition.onlyIfMatch && condition.onlyIfMatch!==String(version)))return {modified:false};
      value=structuredClone(next);return {modified:true,etag:String(++version)};
    }
  };
}
const stores={"commercial-resources-v1":memoryStore(),"campaign-catalog-v1":memoryStore()};
const catalog={schemaVersion:contract.SCHEMA,campaigns:[{id:"campaign-1",revision:1,name:"Campanha",timeZone:"America/Sao_Paulo",
  addresses:[{id:"address-1",street:"Rua",number:"1",city:"Cidade",region:"SP",postalCode:"01000-000"}],
  originalPeriod:{start:"2027-01-01",end:"2027-12-31"},changes:[]}],
  developments:[{id:"development-1",campaignId:"campaign-1",addressId:"address-1"}],
  towers:[{id:"tower-1",developmentId:"development-1"}],floorPlans:[{id:"floor-1",towerId:"tower-1"}],
  rooms:[{id:"room-1",floorPlanId:"floor-1"}],units:[],
  collections:[{id:"collection-1",revision:1,sceneId:"kitchen-scene",sceneVersion:1,
    modules:[{id:"module-01",revision:1,priceKey:"price-1"}]}],
  priceBooks:[{campaignId:"campaign-1",collectionId:"collection-1",collectionRevision:1,revision:1,
    pricing:{schemaVersion:"CommercialPricingRules 1.0",roles:{itemBase:{"price-1":{type:"amount",cents:100}},
      handleChoiceTotal:{},frontFinishAdjustment:{},localAdjustment:{},globalAdjustment:{}},allocation:{handleFrontTotal:1}},
    moduleRules:{"module-01":{moduleRevision:1}}}],
  bindings:[{campaignId:"campaign-1",roomId:"room-1",unitId:null,collectionId:"collection-1",
    collectionRevision:1,priceBookRevision:1}],disclosures:[]};
assert.equal((await campaign.publishCampaignCatalog({ actorId: "synthetic-fixture",store:stores["campaign-catalog-v1"],expectedRevision:0,catalog})).ok,true);
let user=null;
const handler=createCommercialResourcesHandler({getUser:async()=>user,storeFor:(_,name)=>stores[name]});
const req=(method,body,origin="https://example.test")=>new Request("https://example.test/api/commercial-resources",{
  method,headers:{"Content-Type":"application/json",origin},...(body?{body:JSON.stringify(body)}:{})
});
assert.equal((await handler(req("GET"))).status,401);
user={id:"staff-1",roles:["staff"]};assert.equal((await handler(req("GET"))).status,403);
user={id:"admin-1",roles:["admin"]};
assert.equal((await handler(req("PUT",{},"https://other.test"))).status,403);
let response=await handler(req("GET"));let data=await response.json();
assert.equal(data.revision,0);assert.equal(data.resources,null);assert.equal(data.choices.campaigns[0].id,"campaign-1");
const resources={clients:[{id:"client-1",revision:1,name:"Cliente",active:true,campaignIds:["campaign-1"]}],sellers:[],policies:[],
  templates:[{id:"template-1",revision:1,campaignId:"campaign-1",status:"approved",approval:null,
    sections:[{id:"section-1",title:"Termos",clauses:[{id:"clause-1",text:"Olá {{clientName}}",when:null}]}]}]};
assert.equal((await handler(req("PUT",{expectedRevision:0,resources}))).status,422);
response=await handler(req("PUT",{expectedRevision:0,resources,reviewedTemplates:[{id:"template-1",revision:1}]}));assert.equal(response.status,200);
data=await response.json();assert.equal(data.resources.templates[0].approval.actorId,"admin-1");
assert.equal((await handler(req("PUT",{expectedRevision:0,resources}))).status,409);
const tampered=structuredClone(data.resources);tampered.clients[0].name="Alterado";
assert.equal((await handler(req("PUT",{expectedRevision:1,resources:tampered}))).status,409);
const forged=structuredClone(data.resources);forged.templates.push({...forged.templates[0],revision:2});
assert.equal((await handler(req("PUT",{expectedRevision:1,resources:forged}))).status,422);
const unknown=structuredClone(data.resources);unknown.clients.push({id:"client-2",revision:1,name:"Outro",active:true,campaignIds:["missing"]});
assert.equal((await handler(req("PUT",{expectedRevision:1,resources:unknown}))).status,422);
console.log("Commercial resources administrative boundary PASS");

const valid=structuredClone(data.resources);
valid.templates.push({...structuredClone(valid.templates[0]),revision:2,approval:null});
valid.templates[1].sections[0].clauses[0].when={kind:"module",id:"module-01",present:true};
const invalid=structuredClone(valid);
invalid.templates[1].sections[0].clauses[0].when.id="module-02";
response=await handler(req("PUT",{expectedRevision:1,resources:invalid,reviewedTemplates:[{id:"template-1",revision:2}],
  campaignCatalog:{bindings:[],collections:[{id:"collection-1",modules:[{id:"module-02"}]}]}}));
assert.equal(response.status,422);
assert.equal((await response.json()).error,"unknown_template_condition");
response=await handler(req("PUT",{expectedRevision:1,resources:valid,reviewedTemplates:[{id:"template-1",revision:2}]}));
assert.equal(response.status,200);
