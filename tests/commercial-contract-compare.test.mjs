import test from "node:test";
import assert from "node:assert/strict";
import {compareContractSnapshots as compare} from "../app/commercial/commercial-client.mjs";
test("comparison reports changed, added and removed items from immutable snapshots",()=>{
  const a={id:"a",financial:{netCents:100},configuration:{modules:[{id:"m",totalCents:100}],globalItems:[{id:"g",scope:"service",cents:0}]}};
  const b={id:"b",financial:{netCents:180},configuration:{modules:[{id:"m",totalCents:150},{id:"n",totalCents:30}],globalItems:[]}};
  const before=structuredClone(a);
  const diff=compare(a,b);
  assert.equal(diff.netDifference,80);
  assert.deepEqual(diff.changes,[{key:"module:m",from:100,to:150},{key:"global:service:g",from:0,to:null},{key:"module:n",from:null,to:30}]);
  assert.deepEqual(a,before);
  assert.equal(compare(a,a),null);
  assert.equal(compare(a,{id:"bad"}),null);
});

test("comparison uses immutable rendered clauses and detects edits, moves and removal",()=>{
  const base={id:"a",financial:{netCents:100},configuration:{modules:[],globalItems:[]},
    document:{id:"template",revision:1,sections:[{id:"terms",title:"Termos",clauses:[
      {id:"payment",text:"Pagamento anterior"},{id:"delivery",text:"Entrega"}]}]}};
  const next=structuredClone(base);next.id="b";next.document.revision=2;
  next.document.sections[0].clauses=[{id:"delivery",text:"Entrega"},{id:"payment",text:"Pagamento atualizado"}];
  const diff=compare(base,next);
  assert.equal(diff.netDifference,0);
  assert.deepEqual(diff.documentChanges.map(row=>row.key).sort(),["clause:delivery","clause:payment"]);
  assert.match(diff.documentChanges.find(row=>row.key==="clause:payment").from,/Pagamento anterior/);
  assert.match(diff.documentChanges.find(row=>row.key==="clause:payment").to,/Pagamento atualizado/);
  const removed=structuredClone(next);removed.id="c";removed.document.sections[0].clauses.pop();
  assert.ok(compare(next,removed).documentChanges.some(row=>row.key==="clause:payment"&&row.to===null));
  assert.equal(base.document.sections[0].clauses[0].text,"Pagamento anterior");
});
