import { getDeployStore, getStore } from "@netlify/blobs";

export function privateStore(context, name) {
  const options = { name, consistency: "strong" };
  return context?.deploy?.context === "production" ? getStore(options) : getDeployStore(options);
}
