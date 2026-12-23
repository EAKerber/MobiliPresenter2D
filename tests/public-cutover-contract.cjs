"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = p => fs.readFileSync(path.join(root,p), "utf8");
const landing = read("app/index.html");
const config = read("app/config/index.html");
const viewer = read("app/viewer/index.html");
const viewerJS = read("app/viewer/viewer.js");
const toml = read("netlify.toml");
assert.match(landing,/id="environmentTrack"/);
assert.doesNotMatch(landing,/<base href="\/landing\/">/);
assert.match(landing,/href="\/landing\/landing\.css\?/);
assert.equal(fs.existsSync(path.join(root,"app/landing/index.html")), false, "root index is the only landing document");
assert.match(read("app/landing/data.js"),/image: "\/landing\/assets\//);
assert.match(read("app/landing/landing.js"),/icon\.src = `\/landing\/assets\//);
assert.match(landing,/href="\/#ambientes"/);
assert.match(landing,/href="\/viewer\/"/);
assert.doesNotMatch(landing,/src="app.js|id="sceneLayers"/);
assert.match(config, /<base href="\/"\s*\/?>/);
assert.match(config,/src="app.js\?/);
assert.match(config,/class="workspace"/);
assert.doesNotMatch(config,/core\/authorized-bootstrap\.js/);
assert.match(viewer,/src="viewer.js/);
assert.match(viewer,/href="\/"/);
assert.match(viewerJS,/CASA_PUBLIC_VIEWER_DATA\.load\(\)/);
assert.doesNotMatch(viewerJS,/if \(integration\.usePublishedApi === true\)/);
assert.doesNotMatch(viewerJS,/else\s*\{\s*start\(\);/);
assert.match(toml,/from = "\/api\/public-modules"/);
assert.match(toml,/from = "\/api\/access\/session"\s+to = "\/\.netlify\/functions\/access-session-status"\s+status = 200\s+force = true/,
  "session status rewrites to the default function URL");
assert.doesNotMatch(read("netlify/functions/access-session-status.mjs"), /export const config\s*=\s*\{\s*path:/,
  "a custom function path must not disable the rewrite destination");
assert.match(toml,/from = "\/landing"[\s\S]*?to = "\/"[\s\S]*?status = 301/);
assert.match(toml,/from = "\/landing\/"[\s\S]*?to = "\/"[\s\S]*?status = 301/);
assert.match(toml,/from = "\/landing\/index\.html"[\s\S]*?to = "\/"[\s\S]*?status = 301/);
for(const banned of ["netlify/plugins/cp-public-02c-preview/index.js",
  "scripts/seed-public-preview-v5.cjs","netlify/lib/buyer-session-postgres.cjs"]) {
  assert.equal(fs.existsSync(path.join(root,banned)), false, banned+" must never be released");
}
const rawApi=read("netlify/functions/configuration.mjs");
assert.match(rawApi,/request.method === "GET"/);
assert.match(rawApi,/getUser\(\)/);
const smoke = read("tests/public-pages-smoke.cjs");
const workflow = read(".github/workflows/public-routing-before-clerk.yml");
assert.match(smoke, /const captureReview = process\.env\.M2D_PUBLIC_CAPTURE_REVIEW === "1"/);
assert.equal((smoke.match(/page\.screenshot\(/g) || []).length, (smoke.match(/if \(captureReview\) await page\.screenshot/g) || []).length,
  "public smoke saves screenshots only on explicit review");
assert.match(workflow, /M2D_PUBLIC_CAPTURE_REVIEW:.*\[visual-review\]/);
assert.match(workflow, /!cancelled\(\) && contains\(github\.event\.pull_request\.body/);
assert.match(workflow, /name: public-cutover-\$\{\{ github\.run_id \}\}[\s\S]*?retention-days: 3/);
console.log("CP-PUBLIC-04a static route, public interim boundaries, no preview seed: PASS");
