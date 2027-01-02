import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

test("campaign workspace selects only registered physical scene resources", async () => {
  let payload;
  const browser = {URLSearchParams, fetch: async () => ({ok:true,json:async()=>payload})};
  browser.window = browser;
  for (const file of ["app/data/scene-data.js","app/data/catalog-data.js","app/data/mask-data.js",
    "app/data/laundry-study.js","app/core/campaign-scene-bindings.js","app/core/public-campaign-context.js"]) {
    vm.runInNewContext(readFileSync(new URL("../"+file,import.meta.url),"utf8"),browser);
  }
  const bindings=browser.CasaCampaignSceneBindings;
  const kitchen={scene:browser.CASA_EM_MODULOS_SCENE,catalog:browser.CASA_EM_MODULOS_CATALOG,
    masks:browser.CASA_EM_MODULOS_MASK_DATA};
  const laundry=browser.CASA_LAUNDRY_STUDY;
  const requested={campaignId:"alpha",roomId:"room-1",unitId:null};
  payload={ok:true,...requested,campaignRevision:1,campaignStatus:"active",
    collectionId:"laundry",collectionRevision:1,sceneId:"laundry-scene",sceneVersion:1,
    modules:[{id:"laundry-upper",status:"available"}]};
  const onlyKitchen=bindings.createResourceRegistry([kitchen]);
  await assert.rejects(browser.CasaPublicCampaignContext.loadScene(requested,onlyKitchen),/unsupported_campaign_scene/);
  const definitions=[{sourceSceneId:"kitchen-scene",sourceSceneVersion:1,sceneId:kitchen.scene.id,manifestVersion:kitchen.scene.manifestVersion},
    {sourceSceneId:"laundry-scene",sourceSceneVersion:1,sceneId:laundry.scene.id,manifestVersion:laundry.scene.manifestVersion}];
  // The study is registered only inside this synthetic test, never in production.
  browser.CasaCampaignSceneBindings={...bindings,resolve:bindings.createRegistry(definitions).resolve};
  const both=bindings.createResourceRegistry([kitchen,laundry]);
  const loaded=await browser.CasaPublicCampaignContext.loadScene(requested,both);
  assert.equal(loaded.resources.scene.id,"lavanderia-estudo");
  assert.equal(loaded.resources.catalog.modules[0].entityId,"laundry-upper");
  assert.equal(Object.keys(loaded.resources.masks).length,0);
  payload={...payload,sceneVersion:2};
  await assert.rejects(browser.CasaPublicCampaignContext.loadScene(requested,both),/unsupported_campaign_scene/);
  payload={...payload,sceneVersion:1,modules:[{id:"module-01",status:"available"}]};
  await assert.rejects(browser.CasaPublicCampaignContext.loadScene(requested,both),/invalid_campaign_modules/);
  assert.throws(()=>bindings.createResourceRegistry([kitchen,kitchen]),/Duplicate/);
  assert.throws(()=>bindings.createResourceRegistry([{...kitchen,masks:{}}]),/Missing scene mask/);
  assert.throws(()=>bindings.createResourceRegistry([{...laundry,catalog:{modules:[]}}]),/Incomplete/);
});
