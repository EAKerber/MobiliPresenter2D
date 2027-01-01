import { getStore, getDeployStore } from "@netlify/blobs";
import { getUser } from "@netlify/identity";
import { createCommercialResourcesHandler } from "../access/commercial-resources-handler.mjs";

const storeFor = (context, name) => {
  const options = { name, consistency: "strong" };
  return context?.deploy?.context === "production" ? getStore(options) : getDeployStore(options);
};
export default createCommercialResourcesHandler({getUser,storeFor});
