import test from "node:test";
import assert from "node:assert/strict";
import {canRecoverClientEdit as can} from "../app/commercial/commercial-client.mjs";
test("client recovery requires unchanged underlying draft and a newer revision",()=>{
  const base={id:"n",revision:2,state:"draft",client:{id:"c"},ownerSellerId:"s",configuration:{totalCents:100}};
  const latest={...base,revision:3};
  assert.equal(can(base,latest,null),true);
  for(const patch of [{id:"other"},{state:"issued"},{client:{id:"other"}},{ownerSellerId:"other"},
    {configuration:{totalCents:101}},{revision:2}])assert.equal(can(base,{...latest,...patch},null),false);
  assert.equal(can(base,latest,{}),false);
});
