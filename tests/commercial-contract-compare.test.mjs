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
