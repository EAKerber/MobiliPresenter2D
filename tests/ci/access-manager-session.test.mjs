import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

const source = (await readFile(new URL("../../app/access/manage.js", import.meta.url), "utf8"))
  .replace(/^import[^\n]+\n/, "");
const tick = () => new Promise((resolve) => setImmediate(resolve));
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function harness(theme) {
  const elements = new Map();
  function element() {
    return {
      hidden: false, disabled: false, textContent: "", children: [], listeners: {}, attributes: {},
      setAttribute(name, value) { this.attributes[name] = String(value); },
      replaceChildren(...children) { this.children = children; this.textContent = ""; },
      append(...children) { this.children.push(...children); },
      addEventListener(event, callback) { this.listeners[event] = callback; },
      reset() {},
    };
  }
  const byId = (id) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const initial = deferred();
  const requests = [];
  const lookups = [];
  const pageEvents = {};
  let authChanged;
  runInNewContext(source, {
    document: { getElementById: byId, createElement: element },
    getUser: () => { const lookup = lookups.length ? deferred() : initial; lookups.push(lookup); return lookup.promise; },
    onAuthChange: (callback) => { authChanged = callback; },
    login: async () => {}, logout: async () => {},
    fetch: (path, options) => {
      const pending = deferred();
      requests.push({ path, options, ...pending });
      return pending.promise;
    },
    window: { CASA_UI_THEME: theme, location: { replace() {} }, addEventListener(name, fn) { pageEvents[name] = fn; } }, Date, Set,
  });
  return {
    byId, initial, requests, lookups,
    page(name) { pageEvents[name]({ persisted: true }); },
    auth(user) { authChanged("change", user); },
    respond(index, grants) { requests[index].resolve({ ok: true, json: async () => ({ grants }) }); },
  };
}
const admin = { roles: ["admin"] };
const grant = (email) => ({ id: email, recipient_email: email, expires_at: "2099-01-01T00:00:00Z" });
function recipient(h) { return h.byId("grantList").children[0]?.children[0]?.children[0]?.textContent; }

test("failed refresh retains the last list, marks it stale and prevents revocation until recovery", async () => {
  const h = harness();
  h.auth(admin);
  h.respond(0, [grant("buyer@example.test")]);
  await tick();
  const revoke = h.byId("grantList").children[0].children[1];
  void h.byId("refreshButton").listeners.click();
  assert.equal(recipient(h), "buyer@example.test");
  assert.equal(revoke.disabled, true);
  assert.equal(h.byId("grantList").attributes["aria-busy"], "true");
  assert.match(h.byId("grantsRefreshStatus").textContent, /Carregando/);
  h.requests[1].reject(new Error("private transport detail"));
  await tick();
  assert.equal(recipient(h), "buyer@example.test");
  assert.match(h.byId("grantsLoadStatus").textContent, /desatualizada/);
  assert.equal(h.byId("grantList").attributes["aria-busy"], "false");
  await revoke.listeners.click();
  assert.equal(h.requests.length, 2);
  void h.byId("refreshButton").listeners.click();
  h.respond(2, [grant("updated@example.test")]);
  await tick();
  assert.equal(recipient(h), "updated@example.test");
  assert.equal(h.byId("grantList").children[0].children[1].disabled, false);
  assert.equal(h.byId("grantsLoadStatus").textContent, "");
});

test("an obsolete initial identity cannot reopen the manager after logout", async () => {
  const h = harness();
  h.auth(null);
  h.initial.resolve(admin);
  await tick();
  assert.equal(h.byId("managerPanel").hidden, true);
  assert.equal(h.requests.length, 0);
});

test("a grant response and error from a signed-out session cannot update the panel", async () => {
  const h = harness();
  h.initial.resolve(admin);
  await tick();
  assert.equal(h.requests.length, 1);
  h.auth(null);
  h.respond(0, [grant("old@example.test")]);
  await tick();
  assert.equal(h.byId("managerPanel").hidden, true);
  assert.equal(h.byId("grantList").children.length, 0);
  assert.equal(h.byId("managerStatus").textContent, "");
  h.auth(admin);
  await tick();
  h.auth(null);
  h.requests[1].reject(new Error("offline"));
  await tick();
  assert.equal(h.byId("managerStatus").textContent, "");
});

test("only the latest session and latest refresh may render grants", async () => {
  const h = harness();
  h.initial.resolve(admin);
  await tick();
  h.auth({ roles: ["staff"] });
  await tick();
  h.respond(1, [grant("new@example.test")]);
  await tick();
  h.respond(0, [grant("old@example.test")]);
  await tick();
  assert.equal(recipient(h), "new@example.test");
  void h.byId("refreshButton").listeners.click();
  void h.byId("refreshButton").listeners.click();
  h.respond(3, [grant("latest@example.test")]);
  await tick();
  h.respond(2, [grant("stale@example.test")]);
  await tick();
  assert.equal(recipient(h), "latest@example.test");
});

test("an old grant submission cannot reset or announce in a new session", async () => {
  const h = harness();
  h.initial.resolve(admin);
  await tick();
  h.respond(0, []);
  await tick();
  h.byId("recipient").value = "recipient@example.test";
  let resets = 0;
  h.byId("grantForm").reset = () => { resets += 1; };
  const pending = h.byId("grantForm").listeners.submit({ preventDefault() {} });
  h.auth(null);
  h.requests[1].resolve({ ok: true, json: async () => ({}) });
  await pending;
  assert.equal(resets, 1, "sign-out clears the form once; the old response cannot reset it again");
  assert.equal(h.byId("managerStatus").textContent, "");
  assert.equal(h.byId("managerPanel").hidden, true);
});

test("management statuses resolve catalog copy without changing grant data or errors", async () => {
  const catalogSource = await readFile(new URL("../../app/core/ui-copy.js", import.meta.url), "utf8");
  const catalog = new Function("module", "window", catalogSource + "; return module.exports;")({ exports: {} }, {});
  const seen = [];
  const h = harness({ getCopy(path) { const key = path.split(".").at(-1); seen.push(key); return catalog.accessManagement[key]; } });
  h.auth(admin);
  h.respond(0, [grant("buyer@example.test")]);
  await tick();
  const item = h.byId("grantList").children[0];
  assert.equal(item.children[0].children[0].textContent, "buyer@example.test");
  assert.equal(item.children[0].children[1].textContent, catalog.accessManagement.pending.replace("{expires}", new Date("2099-01-01T00:00:00Z").toLocaleString("pt-BR")));
  const revoke = item.children[1];
  const pendingRevoke = revoke.listeners.click();
  h.requests[1].reject(new Error("private transport detail"));
  await tick();
  h.respond(2, [grant("buyer@example.test")]);
  await pendingRevoke;
  assert.equal(h.byId("managerStatus").textContent, catalog.accessManagement.revokeUnconfirmed);
  assert.ok(seen.includes("pending") && seen.includes("revokeUnconfirmed"));
});

test("cached access manager clears private data and rechecks identity before restoring", async () => {
  const h = harness();
  h.initial.resolve(admin);
  await tick();
  h.respond(0, [grant("private@example.test")]);
  await tick();
  assert.equal(recipient(h), "private@example.test");
  void h.byId("refreshButton").listeners.click();
  h.page("pagehide");
  assert.equal(h.byId("managerPanel").hidden, true);
  assert.equal(h.byId("grantList").children.length, 0);
  h.auth(admin);
  h.respond(1, [grant("stale@example.test")]);
  await tick();
  assert.equal(h.byId("managerPanel").hidden, true);
  assert.equal(h.byId("grantList").children.length, 0);
  h.page("pageshow");
  h.lookups[1].resolve(null);
  await tick();
  assert.equal(h.byId("loginPanel").hidden, false);
  assert.equal(h.byId("managerPanel").hidden, true);
  assert.equal(h.requests.length, 2);
});

test("refreshing the list cannot submit the same revocation twice", async () => {
  const h = harness();
  h.auth(admin);
  h.respond(0, [grant("buyer@example.test")]);
  await tick();
  const first = h.byId("grantList").children[0].children[1].listeners.click();
  assert.equal(h.requests[1].options.method, "DELETE");
  void h.byId("refreshButton").listeners.click();
  h.respond(2, [grant("buyer@example.test")]);
  await tick();
  const replacement = h.byId("grantList").children[0].children[1];
  assert.equal(replacement.disabled, true);
  await replacement.listeners.click();
  assert.equal(h.requests.length, 3);
  h.requests[1].reject(new Error("offline"));
  await tick();
  h.respond(3, [grant("buyer@example.test")]);
  await first;
  const current = h.byId("grantList").children[0].children[1];
  assert.equal(current.disabled, false);
  const retry = current.listeners.click();
  h.requests[4].resolve({ ok: true, json: async () => ({ ok: true, grantId: "buyer@example.test" }) });
  await tick();
  h.respond(5, []);
  await retry;
  assert.equal(h.byId("grantList").children.length, 1);
});

test("duplicate invitations are suppressed without blocking a later session", async () => {
  const h = harness();
  h.auth(admin);
  h.respond(0, []);
  await tick();
  h.byId("recipient").value = "buyer@example.test";
  const submit = () => h.byId("grantForm").listeners.submit({ preventDefault() {} });
  const first = submit();
  await submit();
  assert.equal(h.requests.length, 2);
  h.auth(null);
  h.auth(admin);
  h.respond(2, []);
  await tick();
  const second = submit();
  assert.equal(h.requests.length, 4);
  h.requests[1].resolve({ ok: true, json: async () => ({}) });
  await first;
  assert.equal(h.byId("sendButton").disabled, true);
  h.requests[3].resolve({ ok: true, json: async () => ({ ok: true, grantId: "new-grant" }) });
  await tick();
  h.respond(4, []);
  await second;
  assert.equal(h.byId("sendButton").disabled, false);
});


test("grant-list failure is separate from action feedback and clears after a successful retry", async () => {
  const h = harness();
  h.auth(admin);
  h.byId("managerStatus").textContent = "Link enviado.";
  h.requests[0].reject(new Error("offline"));
  await tick();
  assert.equal(h.byId("managerStatus").textContent, "Link enviado.");
  assert.match(h.byId("grantsLoadStatus").textContent, /carregar os acessos/);
  void h.byId("refreshButton").listeners.click();
  h.respond(1, [grant("buyer@example.test")]);
  await tick();
  assert.equal(h.byId("grantsLoadStatus").textContent, "");
  assert.equal(h.byId("managerStatus").textContent, "Link enviado.");
  assert.equal(recipient(h), "buyer@example.test");
});

test("the grant-list error has a dedicated accessible alert", async () => {
  const html = await readFile(new URL("../../app/access/manage.html", import.meta.url), "utf8");
  assert.match(html, /<p id="grantsLoadStatus" role="alert" aria-atomic="true"><\/p>/);
  assert.match(html, /<p id="managerStatus" role="status" aria-live="polite"><\/p>/);
});

test("an unreadable invitation receipt never announces success and refreshes without resending", async () => {
  const h = harness();
  h.auth(admin);
  h.respond(0, []);
  await tick();
  h.byId("recipient").value = "buyer@example.test";
  let resets = 0;
  h.byId("grantForm").reset = () => { resets++; };
  const pending = h.byId("grantForm").listeners.submit({ preventDefault() {} });
  h.requests[1].resolve({ ok: true, json: async () => { throw new Error("private proxy detail"); } });
  await tick();
  assert.equal(h.requests[2].options.method, undefined);
  assert.equal(h.requests[2].path, "/api/access/grants");
  assert.match(h.byId("managerStatus").textContent, /confirmar o envio/);
  assert.equal(h.byId("sendButton").disabled, true);
  h.respond(2, [grant("buyer@example.test")]);
  await pending;
  assert.equal(resets, 0);
  assert.equal(h.requests.length, 3);
  assert.equal(h.byId("sendButton").disabled, false);
});

test("an uncertain revocation rereads the list and does not claim success", async () => {
  const h = harness();
  h.auth(admin);
  h.respond(0, [grant("buyer@example.test")]);
  await tick();
  const pending = h.byId("grantList").children[0].children[1].listeners.click();
  h.requests[1].reject(new Error("private transport detail"));
  await tick();
  assert.match(h.byId("managerStatus").textContent, /confirmar a revoga\u00e7\u00e3o/);
  assert.equal(h.requests[2].path, "/api/access/grants");
  h.respond(2, []);
  await pending;
  assert.equal(h.requests.length, 3);
});

test("malformed or duplicate grant rows keep the previous list stale and non-revocable", async () => {
  for (const invalid of [
    null,
    { ...grant("bad@example.test"), id: " " },
    { ...grant("bad@example.test"), expires_at: "invalid" },
    grant("buyer@example.test"),
  ]) {
    const h = harness();
    h.auth(admin);
    h.respond(0, [grant("buyer@example.test")]);
    await tick();
    const previous = h.byId("grantList").children[0].children[1];
    void h.byId("refreshButton").listeners.click();
    h.respond(1, [grant("buyer@example.test"), invalid]);
    await tick();
    assert.equal(recipient(h), "buyer@example.test");
    assert.equal(previous.disabled, true);
    assert.match(h.byId("grantsLoadStatus").textContent, /desatualizada/);
    void previous.listeners.click();
    assert.equal(h.requests.length, 2);
  }
});

test("a blank invitation receipt cannot announce success", async () => {
  const h = harness();
  h.auth(admin);
  h.respond(0, []);
  await tick();
  h.byId("recipient").value = "buyer@example.test";
  const pending = h.byId("grantForm").listeners.submit({ preventDefault() {} });
  h.requests[1].resolve({ ok: true, json: async () => ({ ok: true, grantId: " " }) });
  await tick();
  assert.match(h.byId("managerStatus").textContent, /confirmar o envio/);
  h.respond(2, []);
  await pending;
});


test("revocation requires a receipt for the same grant and refreshes on uncertainty", async () => {
  for (const receipt of [{ ok: true }, { ok: true, grantId: "other" }, { ok: false, grantId: "buyer@example.test" }]) {
    const h = harness();
    h.auth(admin);
    h.respond(0, [grant("buyer@example.test")]);
    await tick();
    const pending = h.byId("grantList").children[0].children[1].listeners.click();
    h.requests[1].resolve({ ok: true, json: async () => receipt });
    await tick();
    assert.match(h.byId("managerStatus").textContent, /confirmar a revoga/i);
    assert.equal(h.requests[2].options.method, undefined);
    h.respond(2, []);
    await pending;
  }
});

test("non-Error invitation failures still refresh and restore the form", async () => {
  const h = harness();
  h.auth(admin);
  h.respond(0, []);
  await tick();
  h.byId("recipient").value = "buyer@example.test";
  const pending = h.byId("grantForm").listeners.submit({ preventDefault() {} });
  h.requests[1].reject(null);
  await tick();
  assert.match(h.byId("managerStatus").textContent, /confirmar o envio/);
  h.respond(2, []);
  await pending;
  assert.equal(h.byId("sendButton").disabled, false);
});

test("manager failures announce urgently and a subsequent action restores status", async () => {
  const h = harness();
  h.auth(admin);
  h.respond(0, []);
  await tick();
  h.byId("recipient").value = "buyer@example.test";
  const submit = () => h.byId("grantForm").listeners.submit({ preventDefault() {} });
  const first = submit();
  h.requests[1].resolve({ ok: false, json: async () => ({ error: "invalid_email" }) });
  await first;
  assert.equal(h.byId("managerStatus").attributes.role, "alert");
  assert.equal(h.byId("managerStatus").attributes["aria-live"], "assertive");
  const second = submit();
  assert.equal(h.byId("managerStatus").attributes.role, "status");
  h.requests[2].resolve({ ok: true, json: async () => ({ ok: true, grantId: "synthetic" }) });
  await tick();
  h.respond(3, []);
  await second;
  assert.equal(h.byId("managerStatus").attributes["aria-live"], "polite");
});


test("repeated identity notifications preserve a pending invitation", async () => {
  const h = harness();
  const user = { id: "synthetic-admin", roles: ["admin"] };
  h.auth(user);
  h.respond(0, []);
  await tick();
  h.byId("recipient").value = "buyer@example.test";
  const submit = () => h.byId("grantForm").listeners.submit({ preventDefault() {} });
  const pending = submit();
  h.auth({ ...user, roles: ["admin"] });
  assert.equal(h.byId("sendButton").disabled, true);
  await submit();
  assert.equal(h.requests.length, 2, "an identity refresh cannot duplicate the invitation");
  h.requests[1].resolve({ ok: true, json: async () => ({ ok: true, grantId: "synthetic" }) });
  await tick();
  h.respond(2, [grant("buyer@example.test")]);
  await pending;
  assert.equal(h.byId("sendButton").disabled, false);
});

test("a changed principal or role clears the previous form and ignores its response", async () => {
  const h = harness();
  h.auth({ id: "first", roles: ["admin"] });
  h.respond(0, []);
  await tick();
  let resets = 0;
  h.byId("grantForm").reset = () => { resets++; };
  h.byId("recipient").value = "buyer@example.test";
  const pending = h.byId("grantForm").listeners.submit({ preventDefault() {} });
  h.auth({ id: "second", roles: ["staff"] });
  assert.equal(resets, 1);
  h.requests[1].resolve({ ok: true, json: async () => ({ ok: true, grantId: "old" }) });
  h.respond(2, []);
  await pending;
  await tick();
  assert.equal(resets, 1, "the old response cannot reset the new form");
  assert.equal(h.byId("managerStatus").textContent, "");
  h.auth({ id: "second", roles: [] });
  assert.equal(h.byId("managerPanel").hidden, true);
  assert.equal(resets, 2, "role changes invalidate the previous view");
});

test("a cached manager rechecks the same principal before restoring private data", async () => {
  const h = harness();
  const user = { id: "synthetic-admin", roles: ["admin"] };
  h.auth(user);
  h.respond(0, [grant("buyer@example.test")]);
  await tick();
  h.page("pagehide");
  assert.equal(h.byId("managerPanel").hidden, true);
  assert.equal(h.byId("grantList").children.length, 0);
  h.page("pageshow");
  h.lookups[1].resolve(user);
  await tick();
  assert.equal(h.byId("managerPanel").hidden, false);
  h.respond(1, [grant("new@example.test")]);
  await tick();
  assert.equal(recipient(h), "new@example.test");
});
