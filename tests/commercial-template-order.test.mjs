import test from "node:test";
import assert from "node:assert/strict";
import {moveTemplateItem} from "../app/admin/commercial-resources-admin.mjs";
import contract from "../app/core/commercial-contract.js";
test("draft ordering is reflected in rendered contract without mutating historical document",()=>{
  const template={id:"t",revision:1,status:"approved",sections:[
    {id:"s1",title:"Primeira",clauses:[{id:"a",text:"A"},{id:"b",text:"B"}]},
    {id:"s2",title:"Segunda",clauses:[]}]};
  const config={modules:[],state:{globalSelections:{serviceIds:[]}},context:{campaignId:"c"}};
  const render=()=>contract.renderTemplate(template,config,{id:"client",name:"Cliente"},{netCents:100});
  const historic=render();
  assert.equal(moveTemplateItem(template.sections,0,-1),false);
  assert.equal(moveTemplateItem(template.sections,0,1),true);
  assert.equal(moveTemplateItem(template.sections[1].clauses,1,-1),true);
  assert.deepEqual(render().sections.map(s=>s.id),["s2","s1"]);
  assert.deepEqual(render().sections[1].clauses.map(c=>c.id),["b","a"]);
  assert.deepEqual(historic.sections.map(s=>s.id),["s1","s2"]);
  assert.deepEqual(historic.sections[0].clauses.map(c=>c.id),["a","b"]);
});
