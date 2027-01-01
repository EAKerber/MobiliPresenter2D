import test from "node:test";
import assert from "node:assert/strict";
import { reconcileCommercialResources as merge } from "../app/admin/commercial-resources-admin.mjs";
const empty=()=>({clients:[],sellers:[],policies:[],templates:[]});
test("merges independent immutable versions without mutating inputs",()=>{
  const base=empty();base.templates.push({id:"t",revision:1,status:"approved"});
  const local=structuredClone(base),remote=structuredClone(base);
  local.templates.push({id:"t",revision:2,status:"draft",approval:null});
  remote.clients.push({id:"c",revision:1});
  const merged=merge(base,local,remote);
  assert.equal(merged.templates.length,2);assert.equal(merged.clients.length,1);
  assert.equal(base.templates.length,1);assert.equal(remote.templates.length,1);
});
test("rejects conflicting versions and changes to published records",()=>{
  const base=empty();base.templates.push({id:"t",revision:1});
  const local=structuredClone(base),remote=structuredClone(base);
  local.templates.push({id:"t",revision:2,text:"local"});
  remote.templates.push({id:"t",revision:2,text:"remote"});
  assert.equal(merge(base,local,remote),null);
  local.templates.pop();local.templates[0].text="changed";
  assert.equal(merge(base,local,remote),null);
});
test("first publication merges distinct records and rejects version gaps",()=>{
  const local=empty(),remote=empty();local.clients.push({id:"a",revision:1});
  remote.clients.push({id:"b",revision:1});
  assert.equal(merge(null,local,remote).clients.length,2);
  local.clients.push({id:"a",revision:3});assert.equal(merge(null,local,remote),null);
});
