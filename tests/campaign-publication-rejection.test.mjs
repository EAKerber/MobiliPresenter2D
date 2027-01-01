import test from "node:test";
import assert from "node:assert/strict";
import { campaignPublicationRejection } from "../app/admin/campaign-admin.mjs";

test("missing bound prices give actionable correction only for a definitive rejection", () => {
  const notice = campaignPublicationRejection(422, "campaign_price_coverage_missing");
  assert.match(notice, /regra na revisão correta/);
  assert.match(notice, /preço-base explícito/);
  assert.equal(campaignPublicationRejection(503, "campaign_price_coverage_missing"), null);
  assert.equal(campaignPublicationRejection(422, "unknown"), null);
});
