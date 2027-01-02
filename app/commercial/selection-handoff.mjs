const KEY = "m2d:commercial-selection:v1";
const validId = value => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value);

// Stage only configurator selections. Prices, roles and account information
// never cross this handoff. The server independently validates every value.
export function normalizeSelection(value) {
  const state = value?.state;
  const record = item => item !== null && typeof item === "object" && !Array.isArray(item);
  if (!validId(value?.campaignId) || !validId(value?.roomId)
    || !(value.unitId == null || validId(value.unitId))
    || ((value.collectionId != null || value.collectionRevision != null) &&
      (!validId(value.collectionId) || !Number.isSafeInteger(value.collectionRevision) || value.collectionRevision < 1))
    || state?.schemaVersion !== "ViewerState2D 2.2" || !record(state.visibilityByEntity)
    || !record(state.globalSelections) || !record(state.localSelections?.finishByEntityId)) return null;
  const global = state.globalSelections;
  if (![global.finishId, global.handleId, global.stonePackageId].every(validId)
    || !Array.isArray(global.serviceIds) || !global.serviceIds.every(validId)
    || !Object.entries(state.visibilityByEntity).every(([id, visible]) => validId(id) && typeof visible === "boolean")
    || !Object.entries(state.localSelections.finishByEntityId).every(([id, finish]) => validId(id) && validId(finish))) return null;
  return { campaignId: value.campaignId, roomId: value.roomId, unitId: value.unitId ?? null, ...(value.collectionId != null ? { collectionId: value.collectionId, collectionRevision: value.collectionRevision } : {}),
    state: { schemaVersion: state.schemaVersion, visibilityByEntity: { ...state.visibilityByEntity },
      globalSelections: { finishId: global.finishId, handleId: global.handleId, stonePackageId: global.stonePackageId,
        serviceIds: [...global.serviceIds] }, localSelections: { finishByEntityId: { ...state.localSelections.finishByEntityId } } } };
}
export function stageCommercialSelection(value, storage = globalThis.sessionStorage) {
  const selection = normalizeSelection(value);
  if (!selection) throw new TypeError("invalid_selection");
  storage.setItem(KEY, JSON.stringify(selection));
}
export function readCommercialSelection(storage = globalThis.sessionStorage) {
  try { return normalizeSelection(JSON.parse(storage.getItem(KEY))); } catch { return null; }
}
export function clearCommercialSelection(storage = globalThis.sessionStorage) { storage.removeItem(KEY); }

// Rebuild only the persisted selection when refreshing an existing draft.
export function selectionFromNegotiation(negotiation) {
  const configuration = negotiation?.configuration;
  return normalizeSelection({ ...configuration?.context, state: configuration?.state });
}
