import assert from "node:assert/strict";
import {appendFile} from "node:fs/promises";

const repository=process.env.M2D_PUBLIC_REPOSITORY;
const prNumber=Number(process.env.M2D_PUBLIC_PR_NUMBER);
const headSha=process.env.M2D_PUBLIC_HEAD_SHA;
const baseRef=process.env.M2D_PUBLIC_BASE_REF||"development";
const token=process.env.GITHUB_TOKEN;
assert.equal(repository,"EAKerber/MobiliPresenter2D","unexpected repository");
assert.ok(Number.isInteger(prNumber)&&prNumber>0,"missing PR number");
assert.match(headSha||"",/^[a-f0-9]{40}$/,"missing exact PR head SHA");
assert.ok(token,"missing read-only GitHub token");
assert.ok(["main","development"].includes(baseRef),"unexpected PR base");

const endpoint="https://api.github.com/repos/"+repository+"/commits/"+headSha+"/check-runs?per_page=100";
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const started=Date.now();
const discoveryDeadline=started+120000;
const deadline=started+10*60*1000;
let resolved=null;

while(Date.now()<deadline){
  const response=await fetch(endpoint,{headers:{
    authorization:"Bearer "+token,
    accept:"application/vnd.github+json",
    "x-github-api-version":"2022-11-28"
  }});
  if(!response.ok)throw new Error("GitHub check-run read failed: HTTP "+response.status);
  const payload=await response.json();
  const netlify=payload.check_runs.filter(run=>run.app?.slug==="netlify"&&run.head_sha===headSha);
  if(!netlify.length&&Date.now()>=discoveryDeadline){
    throw new Error("No Netlify preview check exists for this exact PR head; enable a deliberate preview before hosted validation");
  }
  const preview=netlify.filter(run=>run.name==="Redirect rules - mobilipresenter2d")
    .sort((a,b)=>Date.parse(b.started_at||b.created_at)-Date.parse(a.started_at||a.created_at))[0];
  if(preview?.status==="completed"){
    if(preview.conclusion!=="success")throw new Error("Exact-head Netlify Deploy Preview did not pass its redirect check: "+preview.conclusion);
    const linkedPr=(preview.pull_requests||[]).find(item=>item.number===prNumber&&item.head?.sha===headSha&&item.base?.ref===baseRef);
    if(!linkedPr)throw new Error("Netlify check run is not linked to this exact PR head and base");
    const deployId=preview.external_id||"";
    assert.match(deployId,/^[a-f0-9]{24}$/,"Netlify check run did not expose a valid immutable deploy id");
    const detail=new URL(preview.details_url);
    assert.equal(detail.hostname,"app.netlify.com","unexpected Netlify deploy details host");
    assert.equal(detail.pathname,"/projects/mobilipresenter2d/deploys/"+deployId,"Netlify deploy id does not match the check run");
    const deployChecks=netlify.filter(run=>run.external_id===deployId);
    const pending=deployChecks.some(run=>run.status!=="completed");
    const failed=deployChecks.some(run=>run.status==="completed"&&run.conclusion!=="success"&&!(["Header rules - mobilipresenter2d","Pages changed - mobilipresenter2d"].includes(run.name)&&run.conclusion==="neutral"));
    if(failed)throw new Error("At least one check for the exact Netlify deploy failed");
    if(!pending&&deployChecks.length>0){
      resolved="https://"+deployId+"--mobilipresenter2d.netlify.app";
      break;
    }
  }
  await delay(15000);
}
assert.ok(resolved,"Timed out waiting for the exact Netlify Deploy Preview checks");
await appendFile(process.env.GITHUB_OUTPUT,"base_url="+resolved+"\n");
console.log("Resolved immutable Deploy Preview for PR #"+prNumber+" at "+headSha+": "+resolved);
