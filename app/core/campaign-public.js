"use strict";

const contract = require("./campaign-contract.js");
const sceneBindings = require("./campaign-scene-bindings.js");
const physicalScene = require("../data/scene-data.js");

// Disclosure is opt-in per campaign/collection revision. Prices remain private
// unless a separately approved display policy is recorded.
const searchText = value => String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase("pt-BR").trim().replace(/\s+/g, " ");

function projectPublicCampaigns(catalog, query = "", at = new Date().toISOString()) {
  if (contract.validateCatalog(catalog).length) return { ok: false, code: "invalid_catalog" };
  const needle = searchText(String(query).slice(0, 160));
  const digits = needle.replace(/\D/g, "");
  const campaigns = [];
  const rooms = new Map(catalog.rooms.map(row => [row.id, row]));
  const floors = new Map(catalog.floorPlans.map(row => [row.id, row]));
  const towers = new Map(catalog.towers.map(row => [row.id, row]));
  const developments = new Map(catalog.developments.map(row => [row.id, row]));
  for (const campaign of catalog.campaigns) {
    // Disclosure expires at the campaign's local end date, including extensions.
    let timing;
    try { timing = contract.campaignStatus(campaign, at); }
    catch { continue; }
    if (timing.status === "ended") continue;
    const addressById = new Map(campaign.addresses.map(row => [row.id, row]));
    const contexts = [];
    for (const binding of catalog.bindings) {
      if (binding.campaignId !== campaign.id || !catalog.disclosures?.some(policy =>
        policy.campaignId === campaign.id && policy.collectionId === binding.collectionId
        && policy.collectionRevision === binding.collectionRevision && policy.enabled === true && policy.approved === true)) continue;
      const collection = catalog.collections.find(row =>
        row.id === binding.collectionId && row.revision === binding.collectionRevision);
      // Disclosure approval alone cannot make an unverified physical scene public.
      const bindingScene = collection && sceneBindings.resolve(collection.id, collection.revision,
        collection.sceneId, collection.sceneVersion);
      if (!bindingScene || bindingScene.sceneId !== physicalScene.id
        || bindingScene.manifestVersion !== physicalScene.manifestVersion) continue;
      const room = rooms.get(binding.roomId), floor = floors.get(room?.floorPlanId);
      const tower = towers.get(floor?.towerId), development = developments.get(tower?.developmentId);
      const address = addressById.get(development?.addressId);
      if (!development || !address) continue;
      const matches = !needle || searchText(campaign.name).includes(needle)
        || searchText(development.name || "").includes(needle)
        || searchText([address.street, address.number, address.city, address.region, address.postalCode].join(" ")).includes(needle)
        || (digits.length >= 3 && /^\d[\d .-]*$/.test(needle) && address.postalCode.replace(/\D/g, "").includes(digits));
      if (!matches) continue;
      const { roomId, unitId, collectionId, collectionRevision } = binding;
      contexts.push({ roomId, unitId, collectionId, collectionRevision,
        developmentId: development.id, developmentName: development.name || development.id, addressId: address.id,
        towerId: tower.id, floorPlanId: floor.id });
    }
    if (!contexts.length) continue;
    const addressIds = new Set(contexts.map(context => context.addressId));
    const addresses = campaign.addresses.filter(address => addressIds.has(address.id))
      .map(({ id, street, number, city, region, postalCode }) => ({ id, street, number, city, region, postalCode }));
    campaigns.push({ id: campaign.id, name: campaign.name, addresses, contexts });
  }
  return { ok: true, campaigns };
}

function publicCampaignContext(catalog, selection, at) {
  const resolved = contract.resolveCampaignContext(catalog, selection, at);
  if (!resolved.ok) return { ok: false, code: resolved.code };
  const projection = projectPublicCampaigns(catalog, "", at);
  if (!projection.ok) return projection;
  const campaign = projection.campaigns.find(row => row.id === resolved.campaignId);
  // Unit enrollment is explicit. A plant binding never grants a unit access.
  const binding = catalog.bindings.find(row => row.campaignId === resolved.campaignId
    && row.roomId === resolved.roomId && row.unitId === resolved.unitId
    && row.collectionId === resolved.collectionId && row.collectionRevision === resolved.collectionRevision);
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
