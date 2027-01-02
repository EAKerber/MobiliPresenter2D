import test from "node:test";
import assert from "node:assert/strict";
import { projectWorkspaceRules } from "../netlify/access/campaign-workspace-projection.mjs";
import context from "../app/core/public-campaign-context.js";

test("workspace rules use scene-declared lighting identities without admitting other scene IDs", () => {
  for (const id of ["lighting-08", "laundry-light"]) {
    const input = { objects: { cabinet: { title: "Módulo" } }, services: [], lightingIds: [id],
      dependencies: [{ id: "dep", dependentId: "cabinet", requires: [id] }], events: [] };
    assert.deepEqual(projectWorkspaceRules(input).dependencies[0].requires, [id]);
    assert.equal(projectWorkspaceRules({ ...input, lightingIds: [] }), null);
    assert.equal(projectWorkspaceRules({ ...input, lightingIds: ["other-light"] }), null);
    const dto = { schemaVersion: context.WORKSPACE_SCHEMA, objects: input.objects, canNegotiate: false,
      context: { campaignId: "c", roomId: "r", unitId: null, campaignRevision: 1,
        collectionId: "collection", collectionRevision: 1, sceneId: "scene", sceneVersion: 1 },
      lightingAvailable: true, lightingIds: [id], services: [], dependencies: [], events: [] };
    assert.equal(context.validateWorkspace(dto), dto);
    assert.throws(() => context.validateWorkspace({ ...dto, lightingIds: [id, id] }));
    assert.throws(() => context.validateWorkspace({ ...dto, lightingAvailable: false }));
  }
});
