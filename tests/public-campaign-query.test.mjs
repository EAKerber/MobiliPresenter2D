import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import campaignContext from "../app/core/public-campaign-context.js";

test("public campaign API rejects ambiguous contexts before accessing publication", async () => {
  const source = await readFile(new URL("../netlify/functions/public-campaigns.mjs", import.meta.url), "utf8");
  const body = source.replace(/^import .*;\r?$/gm, "").replace("export default async", "return async");
  assert.doesNotMatch(body, /^import |export default/m);
  let opens = 0;
  const selections = [];
  const open = () => { opens++; return {}; };
  const handler = new Function("getDeployStore", "getStore", "publication", "projection", "campaignContext", body)(
    open, open, { readCampaignPublication: async () => ({ kind: "valid", value: { catalog: {} } }) },
    { publicCampaignContext: (_, selection) => { selections.push(selection); return { ok: true }; },
      projectPublicCampaigns: (_, query) => ({ ok: true, query }) }, campaignContext);
  const request = query => handler(new Request("https://site.test/api/public-campaigns?" + query), {});
  for (const query of [
    "campaignId=a&campaignId=b&roomId=r", "campaignId=a", "roomId=r",
    "campaignId=a&roomId=r&unitId=", "campaignId=a&roomId=r&q=x", "q=a&q=b",
    "campaignId=a&roomId=r&unexpected=1"
  ]) {
    const response = await request(query);
    assert.equal(response.status, 400, query);
    assert.deepEqual(await response.json(), { error: "invalid_query" });
  }
  assert.equal(opens, 0);
  assert.equal((await request("campaignId=a&roomId=r&unitId=u")).status, 200);
  assert.deepEqual(selections, [{ campaignId: "a", roomId: "r", unitId: "u" }]);
  assert.equal((await request("q=Rua")).status, 200);
  assert.equal(opens, 2);
});
