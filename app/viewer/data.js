/* Page composition only; module data comes from Scene2D and ProductCatalog2D. */
window.CASA_PUBLIC_VIEWER = {
  adapterContractVersion: "PublicSceneAdapter 0.5",
  sourceContracts: { scene: "Scene2D 1.0", catalog: "ProductCatalog2D 1.0" },
  layout: ["overview", "scene", "views", "details"],
  viewTypes: {
    focus: { kind: "focus" },
    open: { kind: "isometric-open" },
    internal: { kind: "internal" },
    front: { kind: "front" },
    side: { kind: "side" },
    "internal-front": { kind: "internal-front" },
    isometric: { kind: "isometric" }
  },
  detailLayout: [
    { id: "components", source: "components", placeholder: "assets/icon-placeholder.svg" },
    { id: "requirements", source: "requirements", placeholder: "assets/icon-placeholder.svg" }
  ]
};
