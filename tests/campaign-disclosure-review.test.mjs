import test from "node:test";
import assert from "node:assert/strict";
import { disclosuresRequiringReview as review } from "../app/admin/campaign-admin.mjs";
const row = {campaignId:"a",collectionId:"k",collectionRevision:1,enabled:true,approved:true,showPrices:false};
test("new or expanded public disclosure requires review", () => {
  assert.deepEqual(review(null,{disclosures:[row]}),[row]);
  const expanded = {...row,showPrices:true};
  assert.deepEqual(review({disclosures:[row]},{disclosures:[expanded]}),[expanded]);
});
test("unchanged and withdrawn disclosures need no new approval", () => {
  assert.deepEqual(review({disclosures:[row]},{disclosures:[row]}),[]);
  assert.deepEqual(review({disclosures:[row]},{disclosures:[{...row,enabled:false}]}),[]);
});

test("changed address requires renewed review even when policy is unchanged", () => {
  const base = { disclosures:[row], campaigns:[{id:"a",addresses:[{street:"Rua A",number:"1",postalCode:"111"}]}] };
  const next = structuredClone(base);
  next.campaigns[0].addresses[0].number = "2";
  assert.deepEqual(review(base,next),[row]);
});
