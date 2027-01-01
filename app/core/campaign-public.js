"use strict";

const contract = require("./campaign-contract.js");

// Disclosure is opt-in per campaign/collection revision. Prices remain private
// unless a separately approved display policy is recorded.
function projectPublicCampaigns(catalog, query = "") {
  if (contract.validateCatalog(catalog).length) return { ok: false, code: "invalid_catalog" };
  const needle = String(query).trim().slice(0, 160).toLocaleLowerCase("pt-BR");
  const digits = needle.replace(/\D/g, "");
  const campaigns = [];
  for (const campaign of catalog.campaigns) {
    const bindings = catalog.bindings.filter(binding => binding.campaignId === campaign.id
      && Array.isArray(catalog.disclosures) && catalog.disclosures.some(policy =>
        policy.campaignId === campaign.id && policy.collectionId === binding.collectionId
        && policy.collectionRevision === binding.collectionRevision && policy.enabled === true
        && policy.approved === true));
    if (!bindings.length) continue;
    const addresses = campaign.addresses.filter(address => !needle
      || [campaign.name, address.street, address.number, address.city, address.region, address.postalCode]
        .join(" ").toLocaleLowerCase("pt-BR").includes(needle)
      || (digits.length >= 3 && /^\d[\d .-]*$/.test(needle) && address.postalCode.replace(/\D/g, "").includes(digits)));
    if (!addresses.length) continue;
    campaigns.push({
      id: campaign.id, name: campaign.name,
      addresses: addresses.map(({ id, street, number, city, region, postalCode }) =>
        ({ id, street, number, city, region, postalCode })),
      contexts: bindings.map(({ roomId, unitId, collectionId, collectionRevision }) =>
        ({ roomId, unitId, collectionId, collectionRevision }))
    });
  }
  return { ok: true, campaigns };
}

function publicCampaignContext(catalog, selection, at) {
  const resolved = contract.resolveCampaignContext(catalog, selection, at);
  if (!resolved.ok) return { ok: false, code: resolved.code };
  const projection = projectPublicCampaigns(catalog);
  if (!projection.ok) return projection;
  const campaign = projection.campaigns.find(row => row.id === resolved.campaignId);
  // A unit may inherit a room binding, whose disclosure still applies.
  const binding = (resolved.unitId && catalog.bindings.find(row => row.campaignId === resolved.campaignId
    && row.roomId === resolved.roomId && row.unitId === resolved.unitId))
    || catalog.bindings.find(row => row.campaignId === resolved.campaignId && row.roomId === resolved.roomId && row.unitId === null);
  if (!binding || !campaign?.contexts.some(row => row.roomId === binding.roomId && row.unitId === binding.unitId
    && row.collectionId === resolved.collectionId && row.collectionRevision === resolved.collectionRevision)) {
    return { ok: false, code: "context_not_disclosed" };
  }
  const pricePolicy = catalog.disclosures?.find(policy => policy.campaignId === resolved.campaignId
    && policy.collectionId === resolved.collectionId && policy.collectionRevision === resolved.collectionRevision
    && policy.enabled === true && policy.approved === true && policy.showPrices === true);
  // Only the explicitly approved scalar is projected. Costs, margins, rules
  // and unrelated campaign prices never cross this boundary.
  return { ok: true, campaignId: resolved.campaignId, campaignRevision: resolved.campaignRevision,
    campaignStatus: resolved.campaignStatus, roomId: resolved.roomId, unitId: resolved.unitId,
    collectionId: resolved.collectionId, collectionRevision: resolved.collectionRevision,
    sceneId: resolved.sceneId, sceneVersion: resolved.sceneVersion,
    modules: resolved.modules.map(({ id, status, priceKey, priceKind }) => {
      const price = Object.hasOwn(resolved.pricing.roles.itemBase, priceKey) ? resolved.pricing.roles.itemBase[priceKey] : null;
      return { id, status, ...(pricePolicy && status === "available" && price?.type === "amount"
        && Number.isSafeInteger(price.cents) && price.cents >= 0 ? { priceCents: price.cents, priceKind } : {}) };
    }) };
}

module.exports = Object.freeze({ projectPublicCampaigns, publicCampaignContext });
