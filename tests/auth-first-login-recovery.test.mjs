import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fetchAdminBootstrap, AdminBootstrapRequestError, createAdminBootstrapSession } from "../app/core/admin-bootstrap-retry.mjs";
import uiCopy from "../app/core/ui-copy.js";

const failureMessages = uiCopy.admin.loadState.bootstrapFailures;

const response = (status, payload = { priceBook: { pricing: { schemaVersion: "CommercialPricingRules 1.0" } } }) =>
  ({ status, ok: status >= 200 && status < 300, json: async () => payload });
const run = ({ statuses, user = { id: "test" }, wait = async () => {}, payload } = {}) => {
  const calls = [];
  const queue = statuses.map(status => response(status,payload));
  return { calls, execute: () => fetchAdminBootstrap({
    fetchImpl: async (url,options) => { calls.push({url,options}); return queue.shift() || response(401); },
    getUserImpl: async () => user,
    failureMessages,
    wait,
  }) };
};

test("first authorized bootstrap requires one safe read", async()=>{
  const m=run({statuses:[200]});
  const result=await m.execute();
  assert.ok(result.priceBook.pricing);
  assert.equal(m.calls.length,1);
  assert.equal(m.calls[0].url,"/api/admin-bootstrap");
  assert.deepEqual(m.calls[0].options,{method:"GET",credentials:"same-origin",cache:"no-store"});
});
test("transient 401 after fresh Identity login retries exactly twice and recovers",async()=>{
  const waits=[];
  const m=run({statuses:[401,401,200],wait:async delay=>{waits.push(delay)}});
  assert.ok((await m.execute()).priceBook.pricing);
  assert.deepEqual(waits,[250,500]);
  assert.equal(m.calls.length,3);
});
test("repeated 401 is bounded and returns a named error",async()=>{
  const m=run({statuses:[401,401,401,200]});
  await assert.rejects(m.execute(),e=>e instanceof AdminBootstrapRequestError && e.code==="unauthorized");
  assert.equal(m.calls.length,3);
});
test("401 without a currently authenticated user is not retried",async()=>{
  const m=run({statuses:[401,200],user:null});
  await assert.rejects(m.execute(),e=>e.code==="unauthorized");
  assert.equal(m.calls.length,1);
});
test("403 is terminal even when Identity says admin",async()=>{
  const m=run({statuses:[403,200]});
  await assert.rejects(m.execute(),e=>e.code==="forbidden");
  assert.equal(m.calls.length,1);
});
test("503 and 500 are not retried blindly",async()=>{
  for(const first of [500,503]){
    const m=run({statuses:[first,200]});
    await assert.rejects(m.execute(),e=>e.code==="unavailable");
    assert.equal(m.calls.length,1);
  }
});
test("network failure is explicit and not automatically retried",async()=>{
  const e=()=>fetchAdminBootstrap({fetchImpl:async()=>{throw Error("offline")},getUserImpl:async()=>({id:"test"}),failureMessages});
  await assert.rejects(e(),err=>err.code==="network" && err.message===failureMessages.network);
});
test("malformed and missing pricing payloads fail closed",async()=>{
  for(const value of [{},{priceBook:{}},null]){
    const m=run({statuses:[200],payload:value});
    await assert.rejects(m.execute(),e=>e.code==="invalid" && e.message===failureMessages.invalid);
  }
  await assert.rejects(()=>fetchAdminBootstrap({fetchImpl:async()=>({status:200,ok:true,json:async()=>{throw Error("malformed")}}),getUserImpl:async()=>null,failureMessages}),e=>e.code==="invalid" && e.message===failureMessages.invalid);
});
test("bootstrap failure codes use the exact catalog copy", async()=>{
  const cases = [
    { code: "network", expected: failureMessages.network, execute: () => fetchAdminBootstrap({ fetchImpl: async () => { throw Error("offline"); }, getUserImpl: async () => null, failureMessages }) },
    { code: "unauthorized", expected: failureMessages.unauthorized, execute: () => run({ statuses: [401], user: null }).execute() },
    { code: "forbidden", expected: failureMessages.forbidden, execute: () => run({ statuses: [403] }).execute() },
    { code: "unavailable", expected: failureMessages.unavailable, execute: () => run({ statuses: [503] }).execute() },
    { code: "invalid", expected: failureMessages.invalid, execute: () => run({ statuses: [200], payload: {} }).execute() },
  ];
  for (const item of cases) {
    await assert.rejects(item.execute(), error => error.code === item.code && error.message === item.expected);
  }
});
test("menu revalidates session on open, without introducing reload or polling",()=>{
  const code=readFileSync(new URL("../app/core/private-navigation.js",import.meta.url),"utf8");
  assert.match(code,/if \(opening\) syncFromAuth\(null\)/);
  assert.match(code,/const revision = \+\+authRevision/);
  assert.match(code,/if \(revision === authRevision\) render\(session\)/);
  assert.doesNotMatch(code,/location\.reload\(/);
});
test("admin offers explicit recovery after non-permission errors",()=>{
  const code=readFileSync(new URL("../app/admin/admin.js",import.meta.url),"utf8");
  assert.match(code,/error instanceof AdminBootstrapRequestError && error\.code === "forbidden"/);
  assert.match(code,/retry\.textContent = adminLoadCopy\.retryLoad/);
  const copy = readFileSync(new URL("../app/core/ui-copy.js", import.meta.url), "utf8");
  assert.match(copy,/retryLoad: "Tentar novamente"/);
  assert.match(code,/fetchAdminBootstrap\(\{[\s\S]*?fetchImpl: fetch,[\s\S]*?getUserImpl: getUser,[\s\S]*?failureMessages: adminLoadCopy\.bootstrapFailures/);
});

test("an anonymous in-flight lookup is never reused for a newer auth revision", async()=>{
  const source=readFileSync(new URL("../app/core/private-navigation.js",import.meta.url),"utf8");
  const start=source.indexOf("    let authRevision = 0;");
  const end=source.indexOf("    function syncFromAuth(user)",start);
  assert.ok(start>=0&&end>start);
  const create=new Function("currentSession",source.slice(start,end)+"\nreturn resolveCurrentSession;");
  let resolveOld,resolveFresh,count=0;
  const old=new Promise(resolve=>{resolveOld=resolve;});
  const fresh=new Promise(resolve=>{resolveFresh=resolve;});
  const reconcile=create(()=>++count===1?old:fresh);
  const a=reconcile(1);
  const b=reconcile(2);
  assert.notStrictEqual(a,b);
  resolveFresh({id:"authenticated",roles:["admin"]});
  assert.equal((await b).id,"authenticated");
  resolveOld(null);
  assert.equal(await a,null);
  assert.equal(count,2);
});

test("admin bootstrap cache is scoped to the authenticated session", async () => {
  const session = createAdminBootstrapSession();
  await assert.rejects(session.load(async () => "unreachable"));
  session.select("id:a");
  let calls = 0;
  const first = session.load(async () => ++calls);
  assert.equal(first, session.load(async () => ++calls));
  assert.equal(await first, 1);
  assert.equal(session.select("id:a"), false);
  session.select(null);
  session.select("id:a");
  assert.equal(await session.load(async () => ++calls), 2);
});

test("late bootstrap cannot replace or clear a newer session", async () => {
  const session = createAdminBootstrapSession();
  session.select("id:a");
  let finish;
  const old = session.load(() => new Promise(resolve => { finish = resolve; }));
  await Promise.resolve();
  session.select("id:b");
  const current = session.load(async () => "b");
  finish("a");
  await assert.rejects(old, /Stale admin session/);
  assert.equal(await current, "b");
  assert.equal(session.load(async () => "wrong"), current);
});

test("failed bootstrap can be retried within the same session", async () => {
  const session = createAdminBootstrapSession();
  session.select("id:a");
  await assert.rejects(session.load(async () => { throw new Error("offline"); }));
  assert.equal(await session.load(async () => "ready"), "ready");
});


test("private menu distinguishes failed Identity from an anonymous session", async () => {
  const source = readFileSync(new URL("../app/core/private-navigation.js", import.meta.url), "utf8");
  const start = source.indexOf("    async function currentSession()");
  const end = source.indexOf("\n    }", start) + "\n    }".length;
  assert.ok(start >= 0 && end > start);
  const create = new Function("getUser", "fetch", source.slice(start, end) + ";return currentSession;");
  const response = (authenticated) => async () => ({ ok: true, json: async () => ({ authenticated, email: "fixture@example.test" }) });
  const failedIdentity = async () => { throw new Error("provider unavailable"); };
  assert.equal((await create(failedIdentity, response(true))()).temporarySession, true,
    "a valid scoped invitation remains usable without Identity");
  await assert.rejects(create(failedIdentity, response(false))(), Error,
    "an unavailable provider must not be presented as a confirmed anonymous session");
  assert.equal(await create(async () => null, response(false))(), null,
    "a confirmed anonymous session remains anonymous");
  await assert.rejects(create(async () => null, async () => ({ ok: false }))(), /session_lookup_failed/,
    "a failed scoped lookup remains retryable");
});

test("admin load messages never expose raw service errors", async () => {
  const vm = await import("node:vm");
  const source = readFileSync(new URL("../app/admin/admin.js", import.meta.url), "utf8");
  const start = source.indexOf("function showAdminLoadError(");
  const end = source.indexOf("\n// Restore focus", start);
  const helper = source.indexOf("function adminLoadErrorMessage(");
  assert.ok(start >= 0 && end > start && helper > end);
  const messages = [];
  const ctx = {
    AdminBootstrapRequestError, adminViewRun: 3, adminServiceError: { append() {} },
    adminLoadCopy: uiCopy.admin.loadState, publicationCopy: uiCopy.admin.publication,
    setMessage: (_panel, message) => messages.push(message),
    document: { createElement: () => ({ addEventListener() {} }), createTextNode: text => text }
  };
  vm.runInNewContext(source.slice(start, end) + source.slice(helper) + "; Object.assign(globalThis, {showAdminLoadError, adminLoadErrorMessage});", ctx);
  assert.equal(ctx.adminLoadErrorMessage(new Error("private provider detail")), uiCopy.admin.loadState.adminDataLoadFallback);
  assert.equal(ctx.adminLoadErrorMessage(new AdminBootstrapRequestError("network", "private detail")), failureMessages.network);
  assert.equal(ctx.adminLoadErrorMessage({ code: "forbidden", message: "private detail" }), uiCopy.admin.loadState.adminDataLoadFallback);
  ctx.showAdminLoadError(new AdminBootstrapRequestError("forbidden", "private detail"), 3);
  assert.deepEqual(messages, [failureMessages.forbidden]);
  assert.equal(ctx.adminLoadErrorMessage(new Error(uiCopy.admin.publication.publishConflict)), uiCopy.admin.publication.publishConflict);
});
