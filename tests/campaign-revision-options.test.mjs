import test from "node:test";
import assert from "node:assert/strict";
import { campaignRevisionOptions as options } from "../app/admin/campaign-admin.mjs";

const catalog = { collections: [{id:"k",revision:1},{id:"k",revision:2},{id:"other",revision:3}],
  priceBooks: [{campaignId:"a",collectionId:"k",collectionRevision:1,revision:2},
    {campaignId:"b",collectionId:"k",collectionRevision:1,revision:8},
    {campaignId:"a",collectionId:"k",collectionRevision:2,revision:9}] };
test("collection revisions are scoped to the selected collection", () => {
  assert.deepEqual(options(catalog,"collectionRevision",{collectionId:"k"}),[1,2]);
  assert.deepEqual(options(catalog,"collectionRevision",{collectionId:"missing"}),[]);
});
test("price book revisions require matching campaign and collection revision", () => {
  assert.deepEqual(options(catalog,"priceBookRevision",{campaignId:"a",collectionId:"k",collectionRevision:1}),[2]);
  assert.deepEqual(options(catalog,"priceBookRevision",{campaignId:"a",collectionId:"k",collectionRevision:2}),[9]);
  assert.deepEqual(options(catalog,"priceBookRevision",{campaignId:"a",collectionId:"other",collectionRevision:1}),[]);
  assert.equal(options(catalog,"revision",{}),null);
});
