import test from "node:test";
import assert from "node:assert/strict";
import { campaignReferenceOptions as options } from "../app/admin/campaign-admin.mjs";

const catalog = {
  campaigns: [{ id: "c1", name: "Um", addresses: [{ id: "a1", street: "Rua A" }] },
    { id: "c2", addresses: [{ id: "a2", street: "Rua B" }] }],
  rooms: [{ id: "r1", floorPlanId: "f1" }],
  units: [{ id: "u1", floorPlanId: "f1" }, { id: "u2", floorPlanId: "f2" }],
  collections: [{ id: "k1", revision: 1 }, { id: "k1", revision: 2 }, { id: "k2", revision: 1 }]
};

test("address options are scoped to the selected campaign", () => {
  assert.deepEqual(options(catalog, "addressId", { campaignId: "c1" }), [{ id: "a1", label: "Rua A (a1)" }]);
  assert.deepEqual(options(catalog, "addressId", { campaignId: "missing" }), []);
});

test("unit choices follow the room floor plan without enrolling other units", () => {
  assert.deepEqual(options(catalog, "unitId", { roomId: "r1" }).map(x => x.id), ["u1"]);
});

test("collection identity is listed once and ordinary fields remain editable", () => {
  assert.deepEqual(options(catalog, "collectionId").map(x => x.id), ["k1", "k2"]);
  assert.equal(options(catalog, "name"), null);
});
