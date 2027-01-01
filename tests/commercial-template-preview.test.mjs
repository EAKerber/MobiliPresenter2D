import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { previewCommercialTemplate } from "../app/admin/commercial-resources-admin.mjs";

const require = createRequire(import.meta.url);
const contract = require("../app/core/commercial-contract.js");
const template = () => ({ id:"t1", revision:1, campaignId:"c1", status:"draft", approval:null, sections:[
  { id:"s1", title:"Escopo", clauses:[
    {id:"base", text:"{{clientName}} · {{campaignId}} · {{totalBRL}}",when:null},
    {id:"module", text:"Módulo presente",when:{kind:"module",id:"cabinet",present:true}},
    {id:"absent", text:"Sem instalação",when:{kind:"service",id:"installation",present:false}}
  ]}
] });

test("draft preview renders the same conditional clauses as issuance without approving or mutating", () => {
  const draft=template(), before=structuredClone(draft);
  const selection={modules:["cabinet"],services:[]};
  const preview=previewCommercialTemplate(draft,selection);
  const configuration={modules:[{id:"cabinet"}],state:{globalSelections:{serviceIds:[]}},context:{campaignId:"c1"}};
  assert.throws(()=>contract.renderTemplate(draft,configuration,{id:"preview-client",name:"Cliente de exemplo"},{netCents:100000}),
    error=>error.code==="invalid_template");
  assert.deepEqual(preview,contract.renderTemplate({...draft,status:"approved"},configuration,
    {id:"preview-client",name:"Cliente de exemplo"},{netCents:100000}));
  assert.deepEqual(preview.sections[0].clauses.map(c=>c.id),["base","module","absent"]);
  assert.deepEqual(previewCommercialTemplate(draft,{modules:[],services:["installation"]}).sections[0].clauses.map(c=>c.id),["base"]);
  assert.deepEqual(draft,before);
});

test("preview rejects malformed selections and invalid variables even in hidden clauses", () => {
  assert.throws(()=>previewCommercialTemplate(template(),{modules:["bad id"]}),/invalid_preview/);
  const draft=template(); draft.sections[0].clauses[2].text="{{unknown}}";
  assert.throws(()=>previewCommercialTemplate(draft,{services:["installation"]}),/unknown_template_variable/);
});
