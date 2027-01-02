import assert from "node:assert/strict";
import {projectClientDirectory as project} from "../netlify/access/commercial-client-directory.mjs";
const now=Date.parse("2027-01-01T00:00:00.000Z");
const seller={id:"seller-1",roles:["seller"]},admin={id:"admin-1",roles:["admin"]};
const grants=[{identityId:"seller-1",campaignId:"camp-1",active:true,expiresAt:null,capabilities:["commercial.negotiation.read"]},
  {identityId:"seller-1",campaignId:"camp-2",active:true,expiresAt:"2026-12-31T00:00:00.000Z",capabilities:["commercial.negotiation.read"]},
  {identityId:"other",campaignId:"camp-3",active:true,expiresAt:null,capabilities:["commercial.negotiation.read"]}];
const resources={clients:[{id:"client-1",revision:1,name:"Ana",active:true,campaignIds:["camp-1","camp-2"],cost:999},
  {id:"client-2",revision:1,name:"Bruno",active:true,campaignIds:["camp-3"]},
  {id:"client-3",revision:1,name:"Antigo",active:true,campaignIds:["camp-1"]},
  {id:"client-3",revision:2,name:"Antigo",active:false,campaignIds:["camp-1"]}]};
const list=extra=>project({user:seller,grants,resources,now,...extra});
assert.deepEqual(list().data.clients,[{id:"client-1",name:"Ana",campaignIds:["camp-1"]}]);
assert.equal(list({campaignId:"camp-2"}).status,403);
assert.equal(list({campaignId:"camp-3"}).status,403);
assert.equal(list({user:{id:"staff",roles:["staff"]}}).status,403);
assert.equal(list({user:null}).status,401);
assert.equal(list({user:admin}).data.clients.length,2);
assert.equal(list({query:"bruno"}).data.clients.length,0);
assert.equal(list({user:admin,query:"BRUNO"}).data.clients[0].id,"client-2");
assert.equal(list({campaignId:"../bad"}).status,400);
assert.equal(JSON.stringify(list().data).includes("cost"),false);
assert.equal(list({grants:[{...grants[0],capabilities:["commercial.negotiation.write"]}]}).data.clients.length,0);
const many={clients:Array.from({length:215},(_,i)=>({id:"client-"+String(i).padStart(3,"0"),
  revision:1,name:"Mesmo nome",active:true,campaignIds:[i%2?"camp-3":"camp-1"]}))};
const first=list({resources:many}).data;
assert.equal(first.clients.length,100);
assert.ok(first.clients.every(c=>c.campaignIds.join()==="camp-1"));
const second=list({resources:many,after:first.nextAfter}).data;
assert.equal(second.clients.length,8);
assert.equal(second.nextAfter,null);
assert.equal(new Set([...first.clients,...second.clients].map(c=>c.id)).size,108);
assert.equal(list({resources:many,after:"client-001"}).status,409);
assert.equal(list({resources:many,after:"../bad"}).status,400);
assert.equal(list({resources:many,after:first.nextAfter,grants:[]}).status,409);
assert.equal(list({resources:many,after:first.nextAfter,query:"outro"}).status,409);
console.log("Commercial client directory scope PASS");
