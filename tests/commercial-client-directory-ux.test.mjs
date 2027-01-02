import assert from "node:assert/strict";
import {mountClientDirectory, sameDirectoryContext as same} from "../app/commercial/client-directory.mjs";
assert.equal(same("campaign-1","campaign-1"),true);
assert.equal(same(null,""),true);
assert.equal(same("campaign-1","campaign-2"),false);
assert.equal(same("campaign-1",""),false);
assert.equal(same("","campaign-1"),false);
console.log("Client directory context guard PASS");

class Element {
  constructor(tag,doc){this.tag=tag;this.ownerDocument=doc;this.children=[];this.events={};this.value="";this.disabled=false;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  setAttribute(key,value){this[key]=value;}
  addEventListener(key,fn){this.events[key]=fn;}
  after(node){this.next=node;}
  closest(){return null;}
  focus(){this.focused=true;}
  dispatchEvent(event){this.events[event.type]?.(event);}
}
const doc={createElement(tag){return new Element(tag,doc);}};
const target=doc.createElement("input");
let campaign="camp-1",resolve,calls=[];
const reset=mountClientDirectory({target,getCampaignId:()=>campaign,fetcher:async url=>{
  calls.push(url);return await new Promise(done=>{resolve=done;});
}});
const [label,search,status,list]=target.next.children;
label.children[0].value="Ana";
const pending=search.events.click();
campaign="camp-2";
resolve({ok:true,json:async()=>({clients:[{id:"client-1",name:"Ana"}]})});
await pending;
assert.match(calls[0],/campaignId=camp-1/);
assert.equal(list.children.length,0);
assert.match(status.textContent,/campanha mudou/);
const pending2=search.events.click();
resolve({ok:true,json:async()=>({clients:[{id:"client-2",name:"Bia"}]})});
await pending2;
const button=list.children[0].children[0];
campaign="camp-3";button.events.click();
assert.equal(target.value,"");
assert.match(status.textContent,/contexto mudou/);
reset();assert.equal(label.children[0].value,"");
campaign="camp-1";
const more=target.next.children[4];
const pageOne=search.events.click();
resolve({ok:true,json:async()=>({clients:[{id:"client-1",name:"Ana"}],nextAfter:"client-1"})});
await pageOne;
assert.equal(more.hidden,false);
const pageTwo=more.events.click();
assert.match(calls.at(-1),/after=client-1/);
resolve({ok:true,json:async()=>({clients:[{id:"client-2",name:"Bia"}],nextAfter:"client-2"})});
await pageTwo;
assert.equal(list.children.length,2);
const denied=more.events.click();
resolve({status:403,ok:false,json:async()=>{throw Error("non-JSON");}});
await denied;
assert.equal(list.children.length,0);
assert.equal(more.hidden,true);
const retry=search.events.click();
resolve({ok:true,json:async()=>({clients:[{id:"client-1",name:"Ana"}],nextAfter:"client-1"})});
await retry;
label.children[0].value="outra busca";
await more.events.click();
assert.equal(more.hidden,true);
assert.match(status.textContent,/contexto mudou/);
console.log("Client directory async context PASS");
