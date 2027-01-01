import test from "node:test";
import assert from "node:assert/strict";
import {hasUnsavedCommercialDraft as dirty} from "../app/commercial/commercial-client.mjs";
test("issuance is blocked for unsaved client or configuration changes only on drafts",()=>{
  const draft={state:"draft",client:{id:"client-1"}};
  assert.equal(dirty(draft,"client-1",null),false);
  assert.equal(dirty(draft," client-2 ",null),true);
  assert.equal(dirty(draft,"client-1",{campaignId:"c"}),true);
  assert.equal(dirty({...draft,state:"issued"},"client-2",null),false);
  assert.equal(dirty(null,"client-2",null),false);
});
