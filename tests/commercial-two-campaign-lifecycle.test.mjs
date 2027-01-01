import test from "node:test";
import assert from "node:assert/strict";
import domain from "../app/core/commercial-contract.js";
import resources from "../app/core/commercial-resources.js";

const at="2027-01-01T12:00:00.000Z";
const approved={actorId:"admin",at};
function config(campaignId, cents){
  return domain.captureConfiguration({ok:true,campaignId,campaignRevision:1,collectionId:"kitchen",
    collectionRevision:1,sceneId:"scene",sceneVersion:1,priceBookRevision:1,roomId:"room",unitId:null,
    date:"2027-01-01",campaignStatus:"active",modules:[{id:"cabinet",revision:1,status:"available",priceKind:"base"}]},
    {schemaVersion:"ViewerState2D 2.2",visibilityByEntity:{cabinet:true},globalSelections:{finishId:"base",
      handleId:"none",stonePackageId:"stone",serviceIds:[]},localSelections:{finishByEntityId:{}}},
    {status:"estimate",totalCents:cents,moduleEstimates:[{item:{entityId:"cabinet"},estimate:{status:"ready",
      baseCents:cents,finishCents:0,handleCents:0,localCents:0,totalCents:cents}}],global:{totalCents:0,items:[]}});
}
function policy(campaignId,cost){
  return {id:"policy-"+campaignId,revision:1,campaignId,collectionId:"kitchen",collectionRevision:1,
    status:"approved",approval:approved,discount:{basis:"configuration-total",maxBps:1000},
    cost:{basis:"module-and-global",moduleCents:{cabinet:cost},globalCents:{}},
    commission:{basis:"net-sale",bps:500},bonus:{basis:"fixed",cents:0}};
}
function template(campaignId){
  return {id:"template-"+campaignId,revision:1,campaignId,status:"approved",approval:approved,
    sections:[{id:"terms",title:"Termos",clauses:[{id:"total",text:"{{clientName}} {{campaignId}} {{totalBRL}}"}]}]};
}
test("two campaign sales retain issued snapshots after resource revisions",()=>{
  const data={clients:[{id:"client",revision:1,name:"Ana",active:true,campaignIds:["alpha","beta"]}],
    sellers:[],policies:[policy("alpha",4000),policy("beta",6000)],templates:[template("alpha"),template("beta")]};
  assert.ok(resources.validResources(data));
  function issue(campaignId,cents){
    const configuration=config(campaignId,cents);
    const resource={campaignId};
    const client=resources.resolveClient(data,{clientId:"client",resource});
    const policy=resources.resolvePolicy(data,{resource,negotiation:{configuration}});
    const template=resources.resolveTemplate(data,{templateId:"template-"+campaignId,resource});
    const draft=domain.createNegotiation({id:"neg-"+campaignId,sellerId:"seller",client,configuration,actorId:"seller",at});
    return domain.issueContract(draft,{expectedRevision:1,actorId:"seller",at,contractId:"contract-"+campaignId,
      policy,template,discountBps:500});
  }
  const alpha=issue("alpha",10000),beta=issue("beta",20000);
  assert.equal(alpha.contracts[0].financial.commissionCents,475);
  assert.equal(beta.contracts[0].financial.commissionCents,950);
  assert.equal(alpha.contracts[0].financial.costCents,4000);
  assert.equal(beta.contracts[0].financial.costCents,6000);
  const original=structuredClone(alpha.contracts[0]);
  data.templates.push({...template("alpha"),revision:2,sections:[{id:"new",title:"Novo",clauses:[]}]});
  data.policies.push({...policy("alpha",5000),revision:2});
  const reopened=domain.reopenNegotiation(alpha,{expectedRevision:2,actorId:"seller",at});
  const updated=domain.issueContract(reopened,{expectedRevision:3,actorId:"seller",at,contractId:"contract-alpha-2",
    policy:resources.resolvePolicy(data,{resource:{campaignId:"alpha"},negotiation:reopened}),
    template:resources.resolveTemplate(data,{templateId:"template-alpha",resource:{campaignId:"alpha"}}),discountBps:0});
  assert.deepEqual(updated.contracts[0],original);
  const sold=domain.confirmSale(updated,{expectedRevision:4,actorId:"seller",at,contractId:"contract-alpha-2",
    saleId:"sale-alpha",idempotencyKey:"confirm-alpha"});
  assert.equal(sold.state,"sold");assert.deepEqual(sold.contracts[0],original);
  assert.equal(resources.resolveTemplate(data,{templateId:"template-alpha",resource:{campaignId:"beta"}}),null);
});

test("commission includes resolved services in net sale after discount",()=>{
  const configuration=domain.captureConfiguration({ok:true,campaignId:"alpha",campaignRevision:1,
    collectionId:"kitchen",collectionRevision:1,sceneId:"scene",sceneVersion:1,priceBookRevision:1,
    roomId:"room",unitId:null,date:"2027-01-01",campaignStatus:"active",
    modules:[{id:"cabinet",revision:1,status:"available",priceKind:"base"}]},
    {schemaVersion:"ViewerState2D 2.2",visibilityByEntity:{cabinet:true},
      globalSelections:{finishId:"base",handleId:"none",stonePackageId:"stone",serviceIds:["installation"]},
      localSelections:{finishByEntityId:{}}},
    {status:"estimate",totalCents:12000,moduleEstimates:[{item:{entityId:"cabinet"},estimate:{status:"ready",
      baseCents:10000,finishCents:0,handleCents:0,localCents:0,totalCents:10000}}],
      global:{totalCents:2000,items:[{id:"installation",scope:"service",cents:2000}]}});
  const p=policy("alpha",4000);
  p.cost.globalCents={service:{installation:800}};
  const data={clients:[{id:"client",revision:1,name:"Ana",active:true,campaignIds:["alpha"]}],
    sellers:[],policies:[p],templates:[template("alpha")]};
  const client=resources.resolveClient(data,{clientId:"client",resource:{campaignId:"alpha"}});
  const draft=domain.createNegotiation({id:"neg",sellerId:"seller",client,configuration,actorId:"seller",at});
  const resolved=resources.resolvePolicy(data,{resource:{campaignId:"alpha"},negotiation:draft});
  const issued=domain.issueContract(draft,{expectedRevision:1,actorId:"seller",at,contractId:"contract",
    policy:resolved,template:resources.resolveTemplate(data,{templateId:"template-alpha",resource:{campaignId:"alpha"}}),
    discountBps:1000});
  const financial=issued.contracts[0].financial;
  assert.equal(financial.grossCents,12000);assert.equal(financial.discountCents,1200);
  assert.equal(financial.netCents,10800);assert.equal(financial.commissionCents,540);
  assert.equal(financial.costCents,4800);
});
