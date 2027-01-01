import test from "node:test";
import assert from "node:assert/strict";
import {confirmedSaleSummary as summary} from "../app/commercial/commercial-client.mjs";
test("receipt uses the confirmed contract, never the selected historical contract",()=>{
  const n={state:"sold",sale:{id:"sale",contractId:"c2",confirmedAt:"2027-01-01T12:00:00Z"},
    contracts:[{id:"c1",financial:{netCents:100}},{id:"c2",financial:{netCents:250}}]};
  assert.equal(summary(n).netCents,250);
  assert.equal(summary({...n,state:"issued"}),null);
  assert.equal(summary({...n,contracts:n.contracts.slice(0,1)}),null);
  assert.equal(summary({...n,sale:{...n.sale,confirmedAt:"invalid"}}),null);
});
