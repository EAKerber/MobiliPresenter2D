const test = require("node:test");
const assert = require("node:assert/strict");
const configuration = require("../app/core/configuration.js");
const catalog = require("../app/data/catalog-data.js");
const priceBook = require("../app/data/mock-price-book.js");
const scene = require("../app/data/scene-data.js");
const settings = require("../app/data/configurator-settings.js");

test("default administration does not carry kitchen rules into another scene", () => {
  const other = structuredClone(catalog);
  other.modules.forEach((module, i) => { module.entityId = "other-module-" + i; });
  other.accessories = [];
  other.services = [];
  other.options.stonePackages = [{ ...other.options.stonePackages[0], id: "other-stone" }];
  const stages = [
    { id: "modules", label: "Módulos", enabled: true, items: other.modules.map(m => m.entityId) },
    { id: "summary", label: "Resumo", enabled: true, items: ["summary"] }
  ];
  const defaults = configuration.createDefaultAdministration({ stages }, other, priceBook, { ...scene, entities: [] });
  assert.deepEqual(defaults.dependencies, []);
  assert.deepEqual(defaults.events, []);
  assert.equal(defaults.initialState.stonePackageId, "other-stone");
  assert.deepEqual(configuration.validateConfiguratorSettings(defaults, other, priceBook, { ...scene, entities: [] }), []);
});

test("kitchen defaults retain their existing rules and selection", () => {
  const defaults = configuration.createDefaultAdministration(settings, catalog, priceBook, scene);
  assert.equal(defaults.dependencies[0].dependentId, "lighting-08");
  assert.equal(defaults.events[0].targetId, "module-07");
  assert.equal(defaults.initialState.stonePackageId, "stone-existing");
});
