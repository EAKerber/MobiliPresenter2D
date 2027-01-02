(function registerLaundryStudy(global) {
  "use strict";
  // Original schematic study. No commercial or public capability is implied.
  const scene = {
    schemaVersion: "Scene2D 1.0", manifestVersion: "lavanderia-estudo@r1",
    id: "lavanderia-estudo", label: "Lavanderia · estudo local",
    canvas: { width: 800, height: 600 },
    baseAsset: "assets/laundry-study/room.svg",
    defaultConfiguration: { visible: ["laundry-upper", "laundry-base"], decorVisible: [], gridVisible: false,
      globalSelections: { finishId: "base-light", handleId: "none", stonePackageId: "none", serviceIds: [] } },
    entities: [
      { id: "laundry-upper", alias: "01", label: "Aéreo", kind: "module", zIndex: 1,
        asset: "assets/laundry-study/upper.svg", maskAsset: null, alphaBounds: { x: 238, y: 73, width: 324, height: 154 },
        defaultVisible: true, controllable: true, finishGroups: [] },
      { id: "laundry-base", alias: "02", label: "Bancada", kind: "module", zIndex: 2,
        asset: "assets/laundry-study/base.svg", maskAsset: null, alphaBounds: { x: 173, y: 318, width: 454, height: 234 },
        defaultVisible: true, controllable: true, finishGroups: [] }
    ],
    finishGroups: [], substitutionGroups: []
  };
  const catalog = {
    schemaVersion: "ProductCatalog2D 1.0",
    modules: [
      { entityId: "laundry-upper", referenceLabel: "01", title: "Aéreo", category: "Aéreo", commercial: { finishEligible: false } },
      { entityId: "laundry-base", referenceLabel: "02", title: "Bancada", category: "Bancada", commercial: { finishEligible: false } }
    ]
  };
  global.CASA_LAUNDRY_STUDY = Object.freeze({ scene, catalog, masks: {}, priceBook: null,
    source: "Original local schematic r1; no commercial source or published prices",
    capabilities: { render: true, selection: true, visibility: true, finishes: false, pricing: false, public: false, seller: false } });
})(typeof window === "undefined" ? globalThis : window);
