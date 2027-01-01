import { getDeployStore, getStore } from "@netlify/blobs";
import { getUser } from "@netlify/identity";
import { campaignCatalogHandler } from "../access/campaign-catalog-handler.mjs";

export function campaignStore(context) {
  const options = { name: "campaign-catalog-v1", consistency: "strong" };
  return context?.deploy?.context === "production" ? getStore(options) : getDeployStore(options);
}

export default campaignCatalogHandler({ getUser, campaignStore });
