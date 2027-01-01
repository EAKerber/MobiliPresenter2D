import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

test("failed search clears stale context and malformed URL still allows selection", async () => {
  class Element {
    constructor(){this.value="";this.dataset={};this.handlers={};this.hidden=false;this.children=[];}
    append(child){this.children.push(child);}
    replaceChildren(){this.children=[];this.value="";this.textContent="";}
    removeAttribute(name){delete this[name];}
    addEventListener(name,fn){this.handlers[name]=fn;}
  }
  const selectors=["input","[data-campaign]","[data-room]","[role=status]","[data-viewer]","[data-config]","[data-address]","form"];
  const nodes=Object.fromEntries(selectors.map(s=>[s,new Element()]));
  const host=new Element();host.querySelector=s=>nodes[s];
  let calls=0;
  const copy={campaign:"Campanha",room:"Ambiente",loading:"Carregando",select:"Selecione",empty:"Vazio",unavailable:"Indisponível"};
  const context={window:{CasaPublicCampaignContext:{selection(){throw Error("invalid query");},
    query:()=> "campaignId=a&roomId=r"},CASA_UI_COPY:{publicPages:{home:{campaignBrowser:copy}}}},
    document:{getElementById:()=>host,createElement:()=>new Element()},location:{search:"?bad"},
    AbortController,encodeURIComponent,fetch:async()=>++calls===1?{ok:true,json:async()=>({ok:true,campaigns:[
      {id:"a",name:"A",addresses:[{id:"addr",street:"Rua"}],contexts:[{roomId:"r",unitId:null,addressId:"addr"}]}]})}:{ok:false}};
  vm.runInNewContext(readFileSync(new URL("../app/landing/campaign-browser.js",import.meta.url),"utf8"),context);
  await new Promise(resolve=>setImmediate(resolve));
  nodes["[data-campaign]"].value="a";nodes["[data-campaign]"].handlers.change();
  nodes["[data-room]"].value="0";nodes["[data-room]"].handlers.change();
  assert.equal(nodes["[data-viewer]"].hidden,false);
  assert.match(nodes["[data-address]"].textContent,/Rua/);
  nodes.form.handlers.submit({preventDefault(){}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(nodes["[data-viewer]"].hidden,true);
  assert.equal(nodes["[data-viewer]"].href,undefined);
  assert.equal(nodes["[data-address]"].textContent,"");
  assert.equal(nodes["[role=status]"].textContent,"Indisponível");
});
