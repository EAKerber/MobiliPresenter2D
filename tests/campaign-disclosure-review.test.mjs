import test from "node:test";
import assert from "node:assert/strict";
import { disclosuresRequiringReview as review, hasCurrentDisclosureApproval } from "../app/admin/campaign-admin.mjs";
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

test("changed binding or development requires renewed public review", () => {
  const base = { disclosures:[row], campaigns:[{id:"a",addresses:[]}],
    bindings:[{campaignId:"a",collectionId:"k",collectionRevision:1,roomId:"r"}],
    rooms:[{id:"r",floorPlanId:"f"}], floorPlans:[{id:"f",towerId:"t"}],
    towers:[{id:"t",developmentId:"d"}], developments:[{id:"d",addressId:"one"}] };
  const next = structuredClone(base);
  next.developments[0].addressId = "two";
  assert.deepEqual(review(base,next),[row]);
  next.developments[0].addressId = "one";
  next.bindings[0].unitId = "unit";
  assert.deepEqual(review(base,next),[row]);
});

test("changes to the disclosure window or hierarchy require renewed review", () => {
  const base = { disclosures: [row], campaigns: [{ id: "a", addresses: [], timeZone: "America/Sao_Paulo",
    originalPeriod: { start: "2027-01-01", end: "2027-01-31" }, changes: [] }],
    bindings: [{ campaignId: "a", collectionId: "k", collectionRevision: 1, roomId: "r" }],
    rooms: [{ id: "r", floorPlanId: "f" }], floorPlans: [{ id: "f", towerId: "t" }],
    towers: [{ id: "t", developmentId: "d" }], developments: [{ id: "d", addressId: "addr" }] };
  const extended = structuredClone(base);
  extended.campaigns[0].changes.push({ kind: "extended", period: { start: "2027-01-01", end: "2027-02-10" } });
  assert.deepEqual(review(base, extended), [row]);
  const moved = structuredClone(base);
  moved.rooms[0].floorPlanId = "another";
  assert.deepEqual(review(base, moved), [row]);
});

test("the editor never sends approval for a changed or unreviewed draft", () => {
  const candidate = { disclosures: [row], campaigns: [{ id: "a", addresses: [{ street: "Rua A" }] }] };
  assert.equal(hasCurrentDisclosureApproval(null, candidate, null), false);
  const reviewed = JSON.stringify(candidate);
  assert.equal(hasCurrentDisclosureApproval(null, candidate, reviewed), true);
  const changed = structuredClone(candidate);
  changed.campaigns[0].addresses[0].street = "Rua B";
  assert.equal(hasCurrentDisclosureApproval(null, changed, reviewed), false);
  assert.equal(hasCurrentDisclosureApproval(candidate, candidate, reviewed), false);
});
