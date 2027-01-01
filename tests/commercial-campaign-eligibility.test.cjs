const test = require("node:test");
const assert = require("node:assert/strict");
const campaign = require("../app/core/campaign-contract.js");
const pricing = require("../app/core/pricing-contract.js");

function catalog() {
  const makeCampaign = id => ({id,revision:1,name:id,timeZone:"America/Sao_Paulo",
    addresses:[{id:"address",street:"Rua A",number:"1",city:"São Paulo",region:"SP",postalCode:"01001000"}],
    originalPeriod:{start:"2027-01-01",end:"2027-01-31"},changes:[]});
  const book = (campaignId,base,post) => ({campaignId,collectionId:"kitchen",collectionRevision:1,revision:1,
    pricing:{schemaVersion:pricing.SCHEMA,roles:{itemBase:{"cabinet-v1":{type:"amount",cents:base}},
      handleChoiceTotal:{},frontFinishAdjustment:{},localAdjustment:{},globalAdjustment:{}},
      allocation:{handleFrontTotal:1}},
    moduleRules:{cabinet:{moduleRevision:2,postCampaign:{enabled:true,cents:post,startsOn:null}}}});
  const binding = (campaignId,roomId) => ({campaignId,roomId,unitId:null,collectionId:"kitchen",
    collectionRevision:1,priceBookRevision:1});
  return {schemaVersion:campaign.SCHEMA,campaigns:[makeCampaign("alpha"),makeCampaign("beta")],
    developments:[{id:"d1",campaignId:"alpha",addressId:"address"},{id:"d2",campaignId:"beta",addressId:"address"}],
    towers:[{id:"t1",developmentId:"d1"},{id:"t2",developmentId:"d2"}],
    floorPlans:[{id:"f1",towerId:"t1"},{id:"f2",towerId:"t2"}],
    rooms:[{id:"r1",floorPlanId:"f1"},{id:"r2",floorPlanId:"f2"}],
    units:[{id:"u1",floorPlanId:"f1"}],
    collections:[{id:"kitchen",revision:1,sceneId:"scene",sceneVersion:1,modules:[{id:"cabinet",revision:2,priceKey:"cabinet-v1"}]}],
    priceBooks:[book("alpha",10000,15000),book("beta",20000,25000)],
    bindings:[binding("alpha","r1"),binding("beta","r2")]};
}

test("two campaigns keep independent prices across changed periods and explicit unit enrollment", () => {
  const data=catalog();
  assert.deepEqual(campaign.validateCatalog(data),[]);
  const resolve=(campaignId,roomId,unitId,at)=>campaign.resolveCampaignContext(data,{campaignId,roomId,unitId},at);
  const amount=result=>result.pricing?.roles.itemBase["cabinet-v1"]?.cents;
  const feb="2027-02-04T12:00:00.000Z";
  assert.equal(amount(resolve("alpha","r1",null,feb)),15000);
  assert.equal(amount(resolve("beta","r2",null,feb)),25000);
  data.campaigns[0].changes.push({kind:"extended",recordedAt:"2027-01-10T12:00:00.000Z",reason:"Extensão",
    period:{start:"2027-01-01",end:"2027-02-10"}});
  assert.deepEqual(campaign.validateCatalog(data),[]);
  assert.equal(amount(resolve("alpha","r1",null,feb)),10000);
  assert.equal(amount(resolve("beta","r2",null,feb)),25000);
  assert.equal(resolve("alpha","r1","u1",feb).code,"binding_unavailable");
  data.bindings.push({...data.bindings[0],unitId:"u1"});
  assert.equal(amount(resolve("alpha","r1","u1",feb)),10000);
  assert.equal(resolve("beta","r1",null,feb).code,"binding_unavailable");
});
