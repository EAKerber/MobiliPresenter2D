import assert from "node:assert/strict";
import {validCommercialAssignments} from "../app/admin/commercial-assignments-admin.mjs";
import {checkAssignmentCampaigns} from "../netlify/access/assignment-campaign-scope.mjs";
const row={identityId:"identity-1",campaignId:"campaign-1",active:true,expiresAt:null,
  capabilities:["commercial.negotiation.read"]};
const ids=new Set(["campaign-1"]);
assert.equal(validCommercialAssignments([row],ids),true);
for(const bad of [{...row,identityId:null},{...row,campaignId:"unknown"},{...row,expiresAt:"tomorrow"},
  {...row,capabilities:[]},{...row,capabilities:["admin"]},{...row,capabilities:[...row.capabilities,...row.capabilities]}])
  assert.equal(validCommercialAssignments([bad],ids),false);
assert.equal(validCommercialAssignments([row,row],ids),false);
const catalog={schemaVersion:"CampaignCatalog 1.0",campaigns:[{id:"campaign-1",revision:1,name:"Campanha",
  timeZone:"America/Sao_Paulo",addresses:[{id:"address-1",street:"Rua",number:"1",city:"Cidade",region:"SP",postalCode:"01000-000"}],
  originalPeriod:{start:"2027-01-01",end:"2027-12-31"},changes:[]}],developments:[],towers:[],floorPlans:[],rooms:[],units:[],
  collections:[],priceBooks:[],bindings:[],disclosures:[]};
const envelope={schemaVersion:"CampaignPublication 1.0",revision:1,catalog,history:[]};
const store={async getWithMetadata(){return {data:JSON.stringify(envelope),etag:"1"};}};
assert.equal((await checkAssignmentCampaigns([row],store)).ok,true);
assert.equal((await checkAssignmentCampaigns([{...row,campaignId:"unknown"}],store)).code,"unknown_campaign");
assert.equal((await checkAssignmentCampaigns([row],{async getWithMetadata(){return null;}})).code,"unknown_campaign");
assert.equal((await checkAssignmentCampaigns([row],{async getWithMetadata(){throw Error();}})).status,503);
console.log("Commercial assignment scope PASS");
