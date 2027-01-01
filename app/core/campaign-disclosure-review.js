(function registerCampaignDisclosureReview(global) {
  "use strict";

  // Review covers the public policy and the exact scope it can disclose.
  // A changed period can extend exposure, even if the address is unchanged.
  function disclosuresRequiringReview(base, candidate) {
    const key = row => JSON.stringify([row.campaignId, row.collectionId, row.collectionRevision]);
    const previous = new Map((base?.disclosures || []).map(row => [key(row), row]));
    const scope = (catalog, row) => {
      const campaign = catalog?.campaigns?.find(c => c.id === row.campaignId);
      const bindings = (catalog?.bindings || []).filter(b => b.campaignId === row.campaignId
        && b.collectionId === row.collectionId && b.collectionRevision === row.collectionRevision);
      const rooms = (catalog?.rooms || []).filter(r => bindings.some(b => b.roomId === r.id));
      const floors = (catalog?.floorPlans || []).filter(f => rooms.some(r => r.floorPlanId === f.id));
      const towers = (catalog?.towers || []).filter(t => floors.some(f => f.towerId === t.id));
      const developments = (catalog?.developments || []).filter(d => towers.some(t => t.developmentId === d.id));
      return [campaign?.addresses, campaign?.timeZone, campaign?.originalPeriod, campaign?.changes,
        bindings, rooms, floors, towers, developments];
    };
    return (candidate?.disclosures || []).filter(row => row.enabled === true && row.approved === true
      && (JSON.stringify(previous.get(key(row))) !== JSON.stringify(row)
        || JSON.stringify(scope(base, row)) !== JSON.stringify(scope(candidate, row))));
  }

  const api = Object.freeze({ disclosuresRequiringReview });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.CasaCampaignDisclosureReview = api;
})(globalThis);
