import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

test("directory links retain exact scope, paginate and clear on access loss", async () => {
  class Element {
    constructor() { this.children = []; this.events = {}; }
    addEventListener(name, fn) { this.events[name] = fn; }
    append(child) { this.children.push(child); }
    replaceChildren() { this.children = []; }
    get childElementCount() { return this.children.length; }
  }
  const ids = ["listWorkspaces", "nextWorkspaces", "workspaceDirectoryStatus", "workspaceDirectoryList"];
  const nodes = Object.fromEntries(ids.map(id => [id, new Element()]));
  const requests = [];
  const replies = [
    { ok: true, json: async () => ({ ok: true, nextOffset: 1, workspaces: [{
      campaignId: "alpha", campaignName: "Privada", roomId: "r", unitId: null,
      collectionId: "kitchen", collectionRevision: 2 }] }) },
    { status: 403, ok: false }
  ];
  const document = { getElementById: id => nodes[id], createElement: () => new Element() };
  const fetch = async (url, options) => { requests.push([url, options]); return replies.shift(); };
  vm.runInNewContext(readFileSync(new URL("../app/commercial/workspace-directory.mjs", import.meta.url), "utf8"),
    { document, fetch, URLSearchParams });
  const tick = () => new Promise(resolve => setImmediate(resolve));
  nodes.listWorkspaces.events.click(); await tick();
  const link = nodes.workspaceDirectoryList.children[0].children[0];
  assert.equal(link.href, "/config/?campaignId=alpha&roomId=r&collectionId=kitchen&collectionRevision=2");
  assert.equal(nodes.nextWorkspaces.hidden, false);
  nodes.nextWorkspaces.events.click(); await tick();
  assert.equal(requests[1][0], "/api/campaign-configurator?list=1&offset=1");
  assert.equal(requests[0][1].cache, "no-store");
  assert.equal(nodes.workspaceDirectoryList.childElementCount, 0);
  assert.equal(nodes.nextWorkspaces.hidden, true);
});
