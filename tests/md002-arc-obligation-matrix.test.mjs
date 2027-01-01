import catalog from "../app/core/ui-copy.js";
import { escapeHtml } from "../scripts/compile-primary-pages.mjs";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseEvents, parseJobs } from "../tools/ci/build-workflow-inventory.mjs";

// Workflow filters used by these gates contain literal segments, * and **.
// Reject unsupported syntax so an unrecognized filter cannot pass as coverage.
function matchesPath(path, pattern) {
  assert.match(pattern, /^[a-zA-Z0-9_./*:-]+$/, "unsupported workflow path pattern");
  const parts = path.split("/"), filters = pattern.split("/");
  function match(i, j) {
    if (j === filters.length) return i === parts.length;
    if (filters[j] === "**") {
      return match(i, j + 1) || i < parts.length && match(i + 1, j);
    }
    if (i === parts.length) return false;
    const segment = new RegExp("^" + filters[j].split("*").map(value =>
      value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*") + "$");
    return segment.test(parts[i]) && match(i + 1, j + 1);
  }
  return match(0, 0);
}

function watchesPath(event, path) {
  let watched = event.paths === null;
  for (const pattern of event.paths || []) {
    const negative = pattern.startsWith("!");
    if (matchesPath(path, negative ? pattern.slice(1) : pattern)) watched = !negative;
  }
  return watched && !(event.pathIgnores || []).some(pattern => matchesPath(path, pattern));
}

function executesToken(jobs, token) {
  return jobs.some(job => !job.if && job.steps.some(step => !step.if && step.run &&
    step.run.split(/\r?\n/).some(line => {
      const words = line.trim().split(/\s+/);
      const executable = words[0] === "node" && words[1] !== "--check" ||
        words[0] === "python" && words[1] === "-m" && words[2] === "unittest";
      return executable && words.slice(1).some(word => word === token || word.endsWith("/" + token));
    })));
}

// Calibration is historical. Read its pinned tree even when a later change
// updates the working-tree crosswalk. CI checks out full history.
function pinnedText(commit, path, blob) {
  // Squash can leave the source commit outside reachable history. The pinned
  // blob still identifies the exact bytes in the full checkout.
  const hasCommit = spawnSync("git", ["cat-file", "-e", commit + "^{commit}"]).status === 0;
  const args = hasCommit ? ["show", commit + ":" + path] : ["cat-file", "blob", blob];
  const text = execFileSync("git", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  assert.equal(createHash("sha1").update("blob " + Buffer.byteLength(text) + "\0").update(text).digest("hex"), blob, path + " pinned crosswalk");
  return text;
}

test("Critical gate reachability rejects mentions and excluded inputs", () => {
  const event = { paths: ["tests/**", "!tests/private/**"], pathIgnores: null };
  assert.ok(watchesPath(event, "tests/public/example.cjs"));
  assert.ok(!watchesPath(event, "tests/private/example.cjs"));
  assert.ok(matchesPath("app/example.js", "app/**/*.js"));
  assert.ok(matchesPath("app/core/example.js", "app/**/*.js"));
  assert.ok(!matchesPath("app/core/example.css", "app/**/*.js"));
  assert.throws(() => matchesPath("app/example.js", "app/[ab].js"));
  assert.ok(!executesToken([{ steps: [{ run: "echo example.cjs" }] }], "example.cjs"));
  assert.ok(!executesToken([{ steps: [{ run: "node --check example.cjs" }] }], "example.cjs"));
  assert.ok(!executesToken([{ if: "false", steps: [{ run: "node example.cjs" }] }], "example.cjs"));
  assert.ok(executesToken([{ steps: [{ run: "node --test tests/example.cjs" }] }], "example.cjs"));
});

const matrix = JSON.parse(readFileSync(
  new URL("../docs/architecture/inventories/md-002-arc-obligation-matrix-2026-12-03.json", import.meta.url),
  "utf8"
));

test("MD-002 ARC matrix is unique and its evidence paths match the checked-out tree", () => {
  const expectedIds = Array.from({ length: 16 }, (_, index) => `ARC-${String(index + 1).padStart(2, "0")}`);
  const actualIds = matrix.entries.map(entry => entry.id).sort();
  assert.deepEqual(actualIds, expectedIds);
  assert.equal(new Set(actualIds).size, 16);
  assert.equal(matrix.entries.find(entry => entry.id === "ARC-09")?.state, "unknown");

  const pins = new Map();
  let pinReferences = 0;
  for (const entry of matrix.entries) {
    for (const group of ["sources", "consumers", "tests", "workflows"]) {
      for (const item of entry[group]) {
        if (!item.path) continue;
        pinReferences += 1;
        assert.match(item.blobSha, /^[a-f0-9]{40}$/, `${entry.id}: ${item.path} has a full blob pin`);
        const previous = pins.get(item.path);
        assert.ok(!previous || previous === item.blobSha, `${item.path} has one consistent blob pin`);
        pins.set(item.path, item.blobSha);
      }
    }
  }

  const sceneEntry = matrix.entries.find(entry => entry.id === "ARC-01");
  const consumerRows = sceneEntry?.consumerObligations || [];
  assert.deepEqual(consumerRows.map(row => row.id).sort(), ["ARC-01-configurator", "ARC-01-viewer"]);
  for (const row of consumerRows) {
    assert.ok(pins.has(row.consumer.path), `${row.id}: consumer path is pinned`);
    assert.ok(pins.has(row.adapter.path), `${row.id}: adapter path is pinned`);
    assert.ok(row.runtimeOwner.trim() && row.variant.trim(), `${row.id}: ownership and variant are explicit`);
    for (const item of [...row.editableSources, ...row.assertions]) {
      assert.equal(pins.get(item.path), item.blobSha, `${row.id}: ${item.path} is an exact matrix pin`);
    }
  }
  assert.equal(matrix.denominatorDisposition.canonicalPlanIdsChanged, false);
  const priceSlices = matrix.entries.find(entry => entry.id === "ARC-11")?.obligationSlices || [];
  assert.deepEqual(priceSlices.map(row => row.id), ["ARC-11-admin-v5-viewer-price"]);
  for (const row of priceSlices) {
    assert.equal(row.canonicalDenominator, false);
    assert.ok(row.acceptanceGranularity.includes("One end-to-end consumer criterion"));
    for (const item of [...row.steps, ...row.assertions]) {
      assert.equal(pins.get(item.path), item.blobSha, `${row.id}: ${item.path} has an exact evidence pin`);
    }
    assert.ok(row.hostedEvidence.previewHead && row.hostedEvidence.limitations);
    assert.ok(row.steps.some(item => item.path === "app/core/public-module-projection.js"));
    assert.ok(row.steps.some(item => item.path === "netlify/functions/public-modules.mjs"));
    assert.ok(!row.steps.some(item => item.path.includes("buyer")), "private Buyer is a separate boundary");
    const endpoint = readFileSync(new URL("../netlify/functions/public-modules.mjs", import.meta.url), "utf8");
    assert.ok(endpoint.includes("../../app/core/public-module-projection.js"), "public endpoint uses the pinned projection");
    assert.ok(row.assertions.some(item => item.path === "tests/viewer-base-price-browser-gate.mjs"));

  }


  const adminSaveSlices = matrix.entries.find(entry => entry.id === "ARC-12")?.obligationSlices || [];
  assert.deepEqual(adminSaveSlices.map(row => row.id), ["ARC-12-admin-v5-save-readback"]);
  for (const row of adminSaveSlices) {
    assert.equal(row.canonicalDenominator, false);
    assert.ok(row.acceptanceGranularity.includes("does not include a real hosted Identity/Blob provider"));
    for (const item of [...row.steps, ...row.assertions]) {
      assert.equal(pins.get(item.path), item.blobSha, `${row.id}: ${item.path} has an exact evidence pin`);
    }
    assert.ok(row.assertions.some(item => item.path === "app/tools/test-v5-normal-save.js"));
    assert.ok(row.assertions.some(item => item.path === "tests/admin-v5-save-browser.cjs"));
  }

  assert.ok(pins.size >= 80, "the ARC matrix covers at least 80 distinct evidence paths");
  assert.ok(pinReferences >= 200, "the ARC matrix maps at least 200 source, consumer, test, and workflow references");

  const groups = matrix.criticalAssertionGroups;
  assert.ok(Array.isArray(groups) && groups.length >= 26, "critical contracts have assertion-level mappings");
  assert.equal(new Set(groups.map(group => group.id)).size, groups.length);
  for (const group of groups) {
    for (const field of ["contract", "risk", "consumer", "state", "fixture", "owner", "assertion"]) {
      assert.ok(typeof group[field] === "string" && group[field].trim(), `${group.id}: ${field} is explicit`);
    }
    assert.ok(["E0", "E1", "E2", "E3", "E4", "E5", "E6"].includes(group.evidenceLevel));
    assert.equal(typeof group.negative, "boolean");
    for (const item of [group.source, group.trigger.workflow]) {
      assert.match(item.blobSha, /^[a-f0-9]{40}$/);
      assert.ok(!pins.has(item.path) || pins.get(item.path) === item.blobSha, `${item.path}: consistent pin`);
      pins.set(item.path, item.blobSha);
    }
    const source = readFileSync(new URL("../" + group.source.path, import.meta.url), "utf8");
    const workflow = readFileSync(new URL("../" + group.trigger.workflow.path, import.meta.url), "utf8");
    assert.ok(source.includes(group.assertion), `${group.id}: assertion anchor exists`);
    const events = parseEvents(workflow).events;
    const pr = events.find(event => event.name === "pull_request");
    if (group.trigger.mode === "manual-only") {
      assert.ok(!pr && !events.some(event => event.name === "push"), `${group.id}: manual gate is not automatic`);
      assert.ok(events.some(event => event.name === "workflow_dispatch"), `${group.id}: manual dispatch exists`);
    } else {
      assert.ok(pr && watchesPath(pr, group.source.path), `${group.id}: PR watches the test source`);
    }
    const push = events.find(event => event.name === "push");
    if (group.id === "PAGE-AUTHORITY") {
      assert.ok(pr && push, "page authority runs on PR and push");
    }
    if (push) assert.ok(watchesPath(push, group.source.path), `${group.id}: push watches the test source`);
    assert.ok(executesToken(parseJobs(workflow).jobs, group.trigger.commandToken),
      `${group.id}: an unconditional job executes the test`);
  }

  for (const [path, expectedBlob] of pins) {
    const actualBlob = execFileSync("git", ["-c", `safe.directory=${process.cwd()}`, "hash-object", "--path", path, path], { encoding: "utf8" }).trim();
    const rawBlob = execFileSync("git", ["hash-object", "--no-filters", path], { encoding: "utf8" }).trim();
    assert.ok(actualBlob === expectedBlob || rawBlob === expectedBlob, path + " changed; refresh the MD-002 crosswalk before merging");
  }
  assert.equal(matrix.matrixValidation.test.path, "tests/md002-arc-obligation-matrix.test.mjs");
  assert.equal(
    matrix.matrixValidation.test.identity,
    "executed from exact workflow checkout HEAD; content hash omitted because a file cannot pin its own blob hash"
  );
  const item = matrix.matrixValidation.workflow;
  assert.match(item.blobSha, /^[a-f0-9]{40}$/, `${item.path} has a full blob pin`);
  const actualBlob = execFileSync("git", ["-c", `safe.directory=${process.cwd()}`, "hash-object", "--path", item.path, item.path], { encoding: "utf8" }).trim();
  const rawBlob = execFileSync("git", ["hash-object", "--no-filters", item.path], { encoding: "utf8" }).trim();
  assert.ok(actualBlob === item.blobSha || rawBlob === item.blobSha, item.path + " changed; refresh the MD-002 validation pin");

});

test("Public composition and localization slices name real consumers and assertions", () => {
  const expected = { "ARC-03": 4, "ARC-10": 4, "ARC-13": 9 };
  for (const [id, count] of Object.entries(expected)) {
    const entry = matrix.entries.find(item => item.id === id);
    const slices = entry.obligationSlices;
    assert.equal(slices.length, count, id);
    assert.equal(new Set(slices.map(slice => slice.id)).size, count);
    const pins = new Map([...entry.sources, ...entry.consumers, ...entry.tests]
      .filter(item => item.path).map(item => [item.path, item.blobSha]));
    for (const slice of slices) {
      assert.equal(slice.canonicalDenominator, false, slice.id);
      assert.ok(slice.route && slice.criterion && slice.limitations, slice.id);
      assert.equal(pins.get(slice.consumer.path), slice.consumer.blobSha, slice.id);
      assert.ok(slice.assertions.length, slice.id);
      for (const assertion of slice.assertions) {
        assert.equal(pins.get(assertion.path), assertion.blobSha, slice.id);
        const source = readFileSync(new URL("../" + assertion.path, import.meta.url), "utf8");
        assert.ok(source.includes(assertion.anchor), slice.id + ": " + assertion.anchor);
      }
    }
  }
});

test("MD-001 reference snapshot preserves exact identities and separates classification from acceptance", () => {
  const snapshot = JSON.parse(readFileSync(
    new URL("../docs/architecture/inventories/md-001-reference-2026-12-27.json", import.meta.url), "utf8"
  ));
  assert.equal(snapshot.schema, "M2DReferenceInventory/1");
  const sha = value => assert.match(value, /^[a-f0-9]{40}$/);
  for (const repo of [snapshot.product, snapshot.designSystem]) {
    sha(repo.main.sha);
    sha(repo.main.tree);
    assert.equal(new Set(repo.branches.map(branch => branch.name)).size, repo.branches.length);
    assert.equal(repo.branches.find(branch => branch.name === "main")?.sha, repo.main.sha);
    for (const branch of repo.branches) {
      sha(branch.sha);
      if (branch.name !== "main" && branch.name !== "development") {
        assert.ok(branch.kind && branch.disposition, branch.name);
      }
    }
    assert.equal(new Set(repo.openIssues.map(issue => issue.number)).size, repo.openIssues.length);
    for (const pr of repo.openPullRequests) {
      sha(pr.headRefOid);
      assert.ok(pr.baseRefName && pr.headRefName);
    }
  }
  sha(snapshot.product.development.sha);
  sha(snapshot.product.development.tree);
  sha(snapshot.product.mergeBase);
  assert.equal(snapshot.product.branches.find(branch => branch.name === "development")?.sha,
    snapshot.product.development.sha);
  for (const branch of snapshot.product.branches.filter(branch => branch.mergeBaseWithDevelopment)) {
    sha(branch.mergeBaseWithDevelopment);
    assert.match(branch.changedPathListSha256, /^[a-f0-9]{64}$/);
    assert.ok(Number.isInteger(branch.changedPathCount) && branch.changedPathCount > 0);
  }
  for (const issue of snapshot.product.openIssues) {
    const source = readFileSync(new URL("../" + issue.historicalSourceMap, import.meta.url), "utf8");
    const row = source.split(/\r?\n/).find(line => line.startsWith("| #" + issue.number + " "));
    assert.ok(row, "source map for issue " + issue.number);
    assert.equal(createHash("sha256").update(row).digest("hex"), issue.sourceMapRowSha256);
    assert.ok(issue.kind && issue.destination);
    assert.equal(issue.acceptance, "not-inferred");
  }
});

test("MD-003 independently recalculates objective counts without fractional or effort credit", () => {
  const baseline = JSON.parse(readFileSync(
    new URL("../docs/architecture/metrics/md-003-status-baseline-2026-12-30.json", import.meta.url), "utf8"
  ));
  assert.equal(baseline.rows.length, 125);
  assert.equal(new Set(baseline.rows.map(row => row[0])).size, 125);
  assert.equal(createHash("sha256").update(JSON.stringify(baseline.rows)).digest("hex"), baseline.projectionSha256);
  const count = index => {
    const result = {};
    for (const row of baseline.rows) result[row[index]] = (result[row[index]] || 0) + 1;
    return result;
  };
  assert.deepEqual(count(1), baseline.priorityCounts);
  for (const [index, field] of baseline.fields.entries()) {
    if (index < 2) continue;
    const counts = count(index), dimension = baseline.dimensions[field];
    assert.deepEqual(counts, dimension.counts, field);
    assert.equal(dimension.done, counts.done || 0, field);
    assert.equal(dimension.applicable, baseline.rows.length - (counts.not_applicable || 0), field);
    assert.equal(dimension.unknown, counts.unknown || 0, field);
  }
  assert.match(baseline.rules.effort, /not measured/);
});

test("MD-003 projection matches its pinned register when the source commit is available", t => {
  const baseline = JSON.parse(readFileSync(
    new URL("../docs/architecture/metrics/md-003-status-baseline-2026-12-30.json", import.meta.url), "utf8"
  ));
  const source = baseline.source;
  const probe = spawnSync("git", ["cat-file", "-e", source.commit + ":" + source.path]);
  if (probe.status !== 0) return t.skip("historical source commit is not present in this checkout");
  const blob = execFileSync("git", ["rev-parse", source.commit + ":" + source.path], { encoding: "utf8" }).trim();
  assert.equal(blob, source.blob);
  const register = JSON.parse(execFileSync("git", ["show", source.commit + ":" + source.path],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }));
  const rows = register.entries.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    .map(entry => baseline.fields.map(field => entry[field]));
  assert.deepEqual(rows, baseline.rows);
});


test("MD-001 disposition readback preserves unproven branches and exact target identities", () => {
  const receipt = JSON.parse(readFileSync(
    new URL("../docs/architecture/inventories/md-001-reference-disposition-2026-12-27.json", import.meta.url), "utf8"
  ));
  assert.equal(receipt.schema, "M2DReferenceDispositionReadback/1");
  const bytes = readFileSync(new URL("../" + receipt.referenceSnapshot.path, import.meta.url));
  const blob = createHash("sha1").update("blob " + bytes.length + String.fromCharCode(0)).update(bytes).digest("hex");
  assert.equal(blob, receipt.referenceSnapshot.gitBlob);
  for (const sha of Object.values(receipt.targets)) assert.match(sha, /^[a-f0-9]{40}$/);
  assert.equal(new Set(receipt.branches.map(branch => branch.name)).size, receipt.branches.length);
  for (const branch of receipt.branches) {
    for (const sha of [branch.sha, branch.tree, branch.mergeBaseWithDevelopment]) assert.match(sha, /^[a-f0-9]{40}$/);
    const c = branch.comparison;
    assert.equal(c.matchesMain + c.matchesDevelopment - c.matchesBoth + c.differsBoth, branch.changedPathCount);
    assert.equal(branch.disposition, "preserve-pending-semantic-review");
    if (branch.changedPaths) assert.equal(branch.changedPaths.length, branch.changedPathCount);
    for (const pr of branch.associatedPullRequests) {
      assert.ok(pr.number && pr.html_url && pr.base);
      assert.equal(pr.headSha, branch.sha);
    }
  }
});

test("MD-003 bounded contract calibration is reproducible and never a completion score", () => {
  const baseline = JSON.parse(readFileSync(
    new URL("../docs/architecture/metrics/md-003-status-baseline-2026-12-30.json", import.meta.url), "utf8"));
  const calibration = baseline.contractCalibration;
  const lifecycleIds = new Set(["ARC-06-viewer-scene", "ARC-06-public-header", "ARC-06-private-navigation"]);
  const slices = matrix.entries.flatMap(entry => [
    ...(entry.obligationSlices || []),
    ...(entry.id === "ARC-06" ? entry.lifecycleSlices.filter(slice => lifecycleIds.has(slice.id)) : [])
  ].map(slice => ({entry, slice})));
  assert.equal(calibration.rows.length, slices.length);
  assert.equal(new Set(calibration.rows.map(row => row.contract + ":" + row.consumer)).size, slices.length);
  for (const {entry, slice} of slices) {
    const row = calibration.rows.find(item => item.id === slice.id);
    assert.ok(row, slice.id);
    assert.equal(row.contract, entry.id);
    const consumer = slice.consumer?.path || (entry.id === "ARC-11"
      ? slice.steps.find(step => step.role === "Rendered Viewer price").path
      : slice.steps.find(step => step.role.startsWith("Admin authoring")).path);
    assert.equal(row.consumer, consumer);
    const crossBoundary = ["ARC-11", "ARC-12"].includes(entry.id);
    const runtime = entry.id === "ARC-06" || (slice.route || "").includes("runtime");
    assert.equal(row.effort, crossBoundary ? 4 : runtime || slice.id === "ARC-10-04" ? 2 : 1);
    assert.equal(row.criticality, crossBoundary || slice.id === "ARC-13-07" || slice.id === "ARC-06-private-navigation" ? 3
      : entry.id === "ARC-13" && !runtime ? 1 : 2);
    assert.equal(slice.canonicalDenominator, false);
  }
  assert.deepEqual(calibration.totals, {
    candidates: slices.length,
    effort: calibration.rows.reduce((sum, row) => sum + row.effort, 0),
    criticality: calibration.rows.reduce((sum, row) => sum + row.criticality, 0)
  });
  assert.match(calibration.rules.status, /do not compute weighted completion/);
});


test("ARC-06 lifecycle slices link real consumers and assertions to their executing workflows", () => {
  const entry = matrix.entries.find(item => item.id === "ARC-06");
  const rows = entry.lifecycleSlices;
  assert.deepEqual(rows.map(row => row.id).sort(), [
    "ARC-06-private-navigation", "ARC-06-public-header", "ARC-06-theme", "ARC-06-viewer-scene"
  ]);
  const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
  for (const row of rows) {
    assert.ok(["remountable", "document-singleton", "document-with-bfcache"].includes(row.lifetime));
    assert.ok(row.owner.trim());
    assert.equal(row.canonicalDenominator, false);
    for (const [group, items] of [
      ["sources", [row.source]], ["consumers", [row.consumer]],
      ["tests", row.assertions], ["workflows", [row.workflow]]
    ]) {
      for (const item of items) {
        const pin = entry[group].find(candidate => candidate.path === item.path);
        assert.equal(pin?.blobSha, item.blobSha, row.id + " " + item.path);
      }
    }
    for (const assertion of row.assertions) {
      assert.ok(read(assertion.path).includes(assertion.anchor), row.id + " assertion anchor");
      assert.ok(read(row.workflow.path).split(String.fromCharCode(10)).some(line =>
        (line.trim().startsWith("node ") || line.trim().startsWith("run: node ")) && line.includes(assertion.path)
      ), row.id + " workflow executes assertion");
    }
  }
});


test("ARC-05 shared scene responsibilities retain consumer-owned state and executable proof", () => {
  const entry = matrix.entries.find(item => item.id === "ARC-05");
  const rows = entry.responsibilitySlices;
  assert.deepEqual(rows.map(row => row.id).sort(), ["ARC-05-finish", "ARC-05-interaction", "ARC-05-layers"]);
  const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const layers = rows.find(row => row.id === "ARC-05-layers");
  const additional = layers.additionalAssertion;
  assert.equal(entry.tests.find(item => item.path === additional.path)?.blobSha, additional.blobSha);
  assert.ok(read(additional.path).includes(additional.anchor));
  assert.ok(read(layers.workflow.path).split(String.fromCharCode(10)).some(line =>
    line.includes("node --test ") && line.includes(additional.path)));
  for (const row of rows) {
    assert.equal(row.canonicalDenominator, false);
    assert.ok(row.owner.trim());
    for (const [group, pins] of [["sources", [row.source]], ["consumers", row.consumers],
      ["tests", [row.assertion]], ["workflows", [row.workflow]]]) {
      for (const pin of pins) {
        assert.equal(entry[group].find(item => item.path === pin.path)?.blobSha, pin.blobSha);
      }
    }
    for (const method of row.methods) assert.ok(read(row.source.path).includes(method), method);
    assert.ok(read(row.assertion.path).includes(row.assertion.anchor));
    assert.ok(read(row.workflow.path).split(String.fromCharCode(10)).some(line =>
      line.includes("node --test ") && line.includes(row.assertion.path)));
  }
});


test("MD-001 active crosswalk binds issue consumers, candidate targets and immutable trees", () => {
  const receipt = JSON.parse(readFileSync(
    new URL("../docs/architecture/inventories/md-001-active-crosswalk-2026-12-29.json", import.meta.url), "utf8"
  ));
  assert.equal(receipt.schema, "M2DActiveReferenceCrosswalk/1");
  const {product, designSystem} = receipt;
  assert.equal(product.openPullRequests.length, 0);
  assert.equal(designSystem.openPullRequests.length, 0);
  assert.equal(designSystem.openIssues.length, 0);
  const trees = {};
  for (const name of ["main", "development"]) {
    const ref = product[name];
    assert.match(ref.sha, /^[a-f0-9]{40}$/);
    assert.match(ref.tree, /^[a-f0-9]{40}$/);
    // Historical commits may be unavailable in a shallow checkout.
    if (spawnSync("git", ["cat-file", "-e", ref.sha + "^{commit}"]).status !== 0) continue;
    assert.equal(execFileSync("git", ["rev-parse", ref.sha + "^{tree}"], {encoding:"utf8"}).trim(), ref.tree);
    const listing = execFileSync("git", ["ls-tree", "-r", ref.sha], {encoding:"utf8"});
    trees[name] = new Map(listing.trim().split(String.fromCharCode(10)).map(line => {
      const [meta, path] = line.split(String.fromCharCode(9));
      return [path, meta.split(" ")[2]];
    }));
  }
  assert.equal(new Set(product.issues.map(issue => issue.number)).size, product.issues.length);
  for (const issue of product.issues) {
    assert.ok(issue.url.endsWith("/issues/" + issue.number));
    assert.ok(issue.kind && issue.purpose && issue.relatedContracts.length && issue.sources.length);
    assert.ok(issue.target && issue.acceptance === "not-inferred");
    const historical = readFileSync(new URL("../" + issue.historicalMap, import.meta.url), "utf8");
    const row = historical.split(String.fromCharCode(10)).map(line => line.endsWith(String.fromCharCode(13)) ? line.slice(0, -1) : line).find(line => line.startsWith("| #" + issue.number + " "));
    assert.ok(row, "historical issue row exists");
    assert.equal(createHash("sha256").update(row).digest("hex"), issue.historicalRowSha256);
    for (const source of issue.sources) for (const name of ["main", "development"]) {
      assert.match(source[name], /^[a-f0-9]{40}$/);
      if (trees[name]) assert.equal(trees[name].get(source.path), source[name], issue.number + ": " + source.path);
    }
  }
  const branches = [...product.branches, ...designSystem.branches];
  for (const branch of branches) {
    assert.match(branch.sha, /^[a-f0-9]{40}$/);
    assert.equal(typeof branch.protectedApi, "boolean");
    const prs = branch.pullRequests || (branch.pullRequest ? [branch.pullRequest] : []);
    for (const pr of prs) {
      assert.equal(pr.headSha, branch.sha);
      assert.ok(pr.url && ["main", "development"].includes(pr.base));
      assert.ok(["closed", "merged"].includes(pr.state));
      if (branch.pullRequests) {
        assert.ok(pr.kind && Array.isArray(pr.relatedArchitecture));
        assert.ok(pr.relatedArchitecture.length || pr.architectureBoundary);
        for (const arc of pr.relatedArchitecture) assert.match(arc, /^ARC-[0-9]{2}$/);
      }
    }
    if (!prs.length) assert.equal(branch.target, "no PR target assigned");
  }
  assert.equal(new Set(product.branches.map(branch => branch.name)).size, product.branches.length);
  assert.equal(product.treeDelta.mainOnly + product.treeDelta.different + product.treeDelta.identical > 0, true);
});

test("Each ARC decision has bounded implementation, legacy and open-obligation dispositions", () => {
  const review = matrix.decisionCoverageReview;
  assert.deepEqual(review.map(row => row.id), matrix.entries.map(entry => entry.id));
  const known = new Set(matrix.criticalAssertionGroups.map(group => group.id));
  for (const entry of matrix.entries) {
    for (const kind of ["consumerObligations", "obligationSlices", "responsibilitySlices", "lifecycleSlices"]) {
      for (const slice of entry[kind] || []) known.add(slice.id);
    }
  }
  const direct = {
    "pin-integrity": ["tests/design-system-reference-pin.test.mjs", "assert.equal(result.productActivated,false)"],
    "package-closeout": [".github/PULL_REQUEST_TEMPLATE.md", "rollback"],
    "workflow-reachability": ["tests/ci/workflow-inventory.test.mjs", "executed public contract tests trigger their owning workflows"]
  };
  for (const row of review) {
    assert.ok(["partial", "unknown", "complete", "candidate", "experimental", "not_started", "not_applicable"].includes(row.classification));
    assert.ok(row.legacyDisposition.trim() && row.openObligation.trim(), row.id);
    assert.equal(matrix.entries.find(entry => entry.id === row.id).legacyDisposition, row.legacyDisposition,
      row.id + ": canonical legacy disposition matches the reviewed evidence");
    assert.ok(row.evidence.length && new Set(row.evidence).size === row.evidence.length, row.id);
    for (const reference of row.evidence) {
      if (known.has(reference)) continue;
      assert.ok(direct[reference], row.id + ": " + reference);
      const [path, anchor] = direct[reference];
      const pinned = matrix.entries.some(entry => ["sources", "consumers", "tests", "workflows"]
        .some(kind => entry[kind].some(item => item.path === path)));
      assert.ok(pinned, path + " is pinned");
      assert.ok(readFileSync(new URL("../" + path, import.meta.url), "utf8").includes(anchor), reference);
    }
  }
  assert.equal(review.find(row => row.id === "ARC-09").classification, "unknown");
});

test("Critical public projection and scene assertions reach the integration gate on both destinations", () => {
  const workflowPath = ".github/workflows/viewer-base-price-contract-gate.yml";
  const workflow = readFileSync(new URL("../" + workflowPath, import.meta.url), "utf8");
  const events = parseEvents(workflow).events;
  for (const eventName of ["pull_request", "push"]) {
    const event = events.find(item => item.name === eventName);
    assert.ok(event && event.branches.includes("main") && event.branches.includes("development"));
    for (const pattern of ["app/viewer/**", "app/core/public-module-projection.js",
      "netlify/functions/public-modules.mjs", "tests/public-module-projection.test.cjs"]) {
      assert.ok(event.paths.includes(pattern), eventName + ": " + pattern);
    }
  }
  const ids = ["PUBLIC-ALLOW", "PUBLIC-INVALID", "SCENE-ERROR"];
  for (const id of ids) {
    const group = matrix.criticalAssertionGroups.find(item => item.id === id);
    assert.equal(group.trigger.workflow.path, workflowPath, id);
    assert.ok(workflow.includes(group.trigger.commandToken), id);
  }
});

test("Scene mask and Admin retry contracts follow changes to their runtime consumers", () => {
  const contracts = [
    {
      ids: ["SCENE-MASK-COORDINATES"],
      workflow: ".github/workflows/stone-browser.yml",
      paths: ["app/core/scene-component.css", "app/core/scene-component.js",
        "app/styles.css", "app/viewer/viewer.css", "tests/stone-browser.cjs"]
    },
    {
      ids: ["ADMIN-RETRY-FOCUS", "ADMIN-RETRY-IDENTITY"],
      workflow: ".github/workflows/admin-hierarchy-browser.yml",
      paths: ["app/admin.html", "app/admin/admin.js", "tests/admin-v5-save-browser.cjs"]
    }
  ];
  for (const contract of contracts) {
    const workflow = readFileSync(new URL("../" + contract.workflow, import.meta.url), "utf8");
    const events = parseEvents(workflow).events;
    for (const name of ["pull_request", "push"]) {
      const event = events.find(item => item.name === name);
      assert.ok(event, contract.workflow + ": " + name);
      if (name === "push") assert.ok(event.branches.includes("main"));
      for (const path of contract.paths) {
        assert.ok(watchesPath(event, path), contract.workflow + ": " + name + " " + path);
      }
    }
    for (const id of contract.ids) {
      const group = matrix.criticalAssertionGroups.find(item => item.id === id);
      assert.equal(group?.trigger.workflow.path, contract.workflow, id);
      assert.ok(executesToken(parseJobs(workflow).jobs, group.trigger.commandToken), id);
    }
  }
});

test("ARC-09 separates public editorial metadata from runtime and domain authority", () => {
  const arc = matrix.entries.find(entry => entry.id === "ARC-09");
  const boundary = arc.editorialBoundary;
  assert.equal(arc.state, "unknown", "standalone assignment is not inferred");
  assert.equal(boundary.pointer, "/publicPages/about/description");
  const value = boundary.pointer.split("/").slice(1).reduce((node, key) => node[key], catalog);
  assert.equal(typeof value, "string");
  const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.ok(read(boundary.template).includes('content="{{copy.publicPages.about.description}}"'));
  const manifest = JSON.parse(read(boundary.manifest));
  const page = manifest.pages.find(page => page.route === boundary.route);
  assert.equal(page.source, boundary.template);
  assert.equal(page.output, boundary.output);
  const segments = page.sourceMap.segments.filter(segment =>
    segment.origin.kind === "catalog-key" && segment.origin.pointer === boundary.pointer);
  assert.equal(segments.length, 1);
  assert.equal(segments[0].origin.path, boundary.catalog);
  assert.equal(segments[0].origin.template.path, boundary.template);
  const html = read(boundary.output);
  const rendered = Array.from(html).slice(segments[0].output.start, segments[0].output.end).join("");
  assert.equal(rendered, escapeHtml(value));
  assert.ok(html.includes('<meta name="description" content="' + rendered + '">'));
});

test("MD-003 declared ARC consumer denominator reconciles coupled contracts and risk", t => {
  const data = JSON.parse(readFileSync(new URL("../docs/architecture/metrics/md-003-status-baseline-2026-12-30-arc.json", import.meta.url), "utf8"));
  const revision = data.source.declaredMatrixCommit + ":" + data.source.matrix;
  if (spawnSync("git", ["cat-file", "-e", revision]).status !== 0)
    return t.skip("Pinned source commit unavailable in this checkout");
  assert.equal(execFileSync("git", ["rev-parse", revision], {encoding:"utf8"}).trim(), data.source.declaredMatrixBlob);
  const matrix = JSON.parse(execFileSync("git", ["show", revision], {encoding:"utf8", maxBuffer: 16 * 1024 * 1024}));
  const risk = {"ARC-01":3,"ARC-02":2,"ARC-03":2,"ARC-04":2,"ARC-05":2,"ARC-06":3,
    "ARC-07":3,"ARC-08":2,"ARC-10":2,"ARC-11":3,"ARC-12":3,"ARC-13":2,"ARC-14":2,"ARC-15":3};
  assert.deepEqual(data.criticalityByContract, risk);
  const pairs = new Map(), unresolved = [];
  let declared = 0;
  for (const entry of matrix.entries) for (const consumer of entry.consumers) {
    if (!consumer.path) { unresolved.push({contract: entry.id, reason: consumer.scope}); continue; }
    declared++;
    const contract = entry.id === "ARC-09" ? "ARC-13" : entry.id;
    const key = contract + "|" + consumer.path;
    if (!pairs.has(key)) pairs.set(key, {});
    pairs.get(key)[entry.id] = consumer.blobSha;
  }
  const seen = new Set();
  for (const row of data.rows) {
    const key = row.contract + "|" + row.consumer;
    assert(!seen.has(key), key); seen.add(key);
    assert.deepEqual(row.declaredPins, pairs.get(key), key);
    assert.equal(row.effort, ["ARC-11","ARC-12"].includes(row.contract) || row.consumer.startsWith("netlify/") ? 4 : row.consumer.endsWith(".html") ? 1 : 2);
    assert.equal(row.criticality, risk[row.contract]);
    assert.match(row.consumerBlob, /^[0-9a-f]{40}$/);
  }
  assert.equal(seen.size, pairs.size);
  assert.deepEqual(data.unresolved, unresolved);
  assert.deepEqual(data.totals, {declaredPairs: declared, canonicalPairs: seen.size,
    effort: data.rows.reduce((n,r) => n+r.effort,0), criticality: data.rows.reduce((n,r) => n+r.criticality,0),
    driftedPairs: data.rows.filter(r => Object.values(r.declaredPins).some(pin => pin !== r.consumerBlob)).length,
    unresolvedScopes: unresolved.length});
});

test("MD-003 declared ARC consumer source tree matches its immutable pin", t => {
  const data = JSON.parse(readFileSync(new URL("../docs/architecture/metrics/md-003-status-baseline-2026-12-30-arc.json", import.meta.url), "utf8"));
  if (spawnSync("git", ["cat-file", "-e", data.source.commit + "^{commit}"]).status !== 0)
    return t.skip("Pinned source commit unavailable in this checkout");
  const listing = execFileSync("git", ["ls-tree", "-r", "--full-tree", data.source.commit, "--", data.source.matrix, ...new Set(data.rows.map(r => r.consumer))], {encoding:"utf8"});
  const blobs = new Map(listing.trimEnd().split("\n").map(line => {
    const [meta, name] = line.split("\t"); return [name, meta.split(" ")[2]];
  }));
  assert.equal(blobs.get(data.source.matrix), data.source.matrixBlob);
  for (const row of data.rows) assert.equal(blobs.get(row.consumer), row.consumerBlob, row.consumer);
});

test("MD-003 bounded non-ARC contracts retain their actual consumer and assertion sources", () => {
  const baseline = JSON.parse(readFileSync(new URL("../docs/architecture/metrics/md-003-status-baseline-2026-12-30.json", import.meta.url), "utf8"));
  const calibration = baseline.boundedNonArcCalibration;
  const expected = new Map();
  for (const [path, blob] of Object.entries(calibration.source.blobs)) {
    const text = pinnedText(calibration.source.commit, path, blob);
    const crosswalk = JSON.parse(text);
    const assertions = [...crosswalk.assertions, ...(crosswalk.adminStaffProof ? [crosswalk.adminStaffProof] : [])];
    for (const assertion of assertions) {
      const consumer = calibration.rules.consumerNormalization[assertion.consumer];
      assert.ok(consumer, assertion.assertionId + " mapped consumer");
      for (const contract of assertion.contract) {
        const key = contract + "|" + consumer;
        if (!expected.has(key)) expected.set(key, []);
        expected.get(key).push(path + "|" + assertion.assertionId);
      }
    }
  }
  const actual = new Map();
  for (const row of calibration.rows) {
    const key = row.contract + "|" + row.consumer;
    assert.ok(!actual.has(key), key + " is unique");
    assert.ok([1, 2, 4].includes(row.effort) && [1, 2, 3].includes(row.criticality), key);
    actual.set(key, row.assertions.map(([path, id]) => path + "|" + id).sort());
  }
  assert.deepEqual([...actual].sort(), [...expected].map(([key, values]) => [key, values.sort()]).sort());
  assert.deepEqual(calibration.totals, {
    pairs: actual.size, effort: calibration.rows.reduce((n, row) => n + row.effort, 0),
    criticality: calibration.rows.reduce((n, row) => n + row.criticality, 0),
  });
});

test("MD-003 public accessibility calibration matches browser criteria", () => {
  const baseline = JSON.parse(readFileSync(new URL("../docs/architecture/metrics/md-003-status-baseline-2026-12-30.json", import.meta.url), "utf8"));
  const calibration = baseline.publicAccessibilityCalibration;
  const source = calibration.source;
  const text = pinnedText(source.commit, source.path, source.blob);
  const assertions = new Map(JSON.parse(text).assertions.map(a => [a.assertionId, a]));
  const selected = ["public-browser-zoom", "public-default-font"];
  const contracts = ["CMP-004", "TST-021"];
  for (const id of selected) {
    assert.ok(assertions.has(id), id);
    const labels = assertions.get(id).contract.map(label => label.split(" ")[0]);
    for (const contract of contracts) assert.ok(labels.includes(contract), id + " " + contract);
  }
  assert.deepEqual(calibration.rows.map(row => row.contract).sort(), contracts);
  for (const row of calibration.rows) {
    assert.equal(row.consumer, "public-browser-accessibility");
    assert.deepEqual(row.assertions, selected);
    assert.equal(row.effort, 2);
    assert.equal(row.criticality, 2);
  }
  assert.deepEqual(calibration.totals, {pairs: 2, effort: 4, criticality: 4});
});

test("MD-003 public navigation and interaction calibration matches consumer criteria", () => {
  const baseline = JSON.parse(readFileSync(new URL("../docs/architecture/metrics/md-003-status-baseline-2026-12-30.json", import.meta.url), "utf8"));
  const navigation = baseline.publicNavigationCalibration;
  const interaction = baseline.publicInteractionCalibration;
  assert.deepEqual(navigation.source, interaction.source);
  const source = navigation.source;
  const text = pinnedText(source.commit, source.path, source.blob);
  const assertions = new Map(JSON.parse(text).assertions.map(a => [a.assertionId, a]));
  const expected = new Map([
    ["NAV-004|public-header-navigation", ["nav-routes-controller-theme-state", "menu-keyboard-pointer-and-focus"]],
    ["NAV-005|public-header-navigation", ["nav-routes-controller-theme-state", "menu-keyboard-pointer-and-focus", "public-header-fit-and-how-hero-visibility"]],
    ["NAV-005|viewer-first-level-header", ["viewer-shared-first-level-header"]],
    ["CMP-003|landing-carousel", ["development-carousel-and-theme-state"]],
    ["CMP-013|how-economy-disclosure", ["about-skip-link-and-how-economy-disclosure"]],
    ["TST-021|public-video-fullscreen", ["development-public-video-fullscreen"]]
  ]);
  const actual = new Map();
  for (const calibration of [navigation, interaction]) {
    for (const row of calibration.rows) {
      const key = row.contract + "|" + row.consumer;
      assert.ok(!actual.has(key), key);
      actual.set(key, row.assertions);
      assert.equal(row.effort, 2);
      assert.equal(row.criticality, 2);
      for (const id of row.assertions) {
        assert.ok(assertions.has(id), id);
        const labels = assertions.get(id).contract;
        if (row.contract === "CMP-013") {
          assert.equal(row.consumer, "how-economy-disclosure");
          assert.equal(row.sourceLabel, "Como funciona economy disclosure semantics");
          assert.ok(labels.includes(row.sourceLabel));
          const browser = pinnedText(source.commit, row.supportingSource.path, row.supportingSource.blob);
          for (const anchor of ['id+" one shared details panel"', 'id+" selecting another card collapses previous"',
            'id+" panel follows the active card row"']) assert.ok(browser.includes(anchor), anchor);
        } else {
          assert.ok(labels.map(label => label.split(" ")[0]).includes(row.contract), id + " " + row.contract);
        }
      }
    }
    const count = calibration.rows.length;
    assert.deepEqual(calibration.totals, {pairs: count, effort: count * 2, criticality: count * 2});
  }
  assert.deepEqual([...actual].sort(), [...expected].sort());
});

test("MD-003 current status readback independently matches the pinned register", () => {
  const data = JSON.parse(readFileSync(new URL("../docs/architecture/metrics/md-003-status-baseline-2026-12-31-readback.json", import.meta.url), "utf8"));
  const source = data.source;
  const entries = JSON.parse(pinnedText(source.commit, source.path, source.blob)).entries;
  assert.equal(entries.length, 125);
  assert.equal(new Set(entries.map(e => e.id)).size, 125);
  for (const [field, dimension] of Object.entries(data.dimensions)) {
    const counts = {};
    for (const entry of entries) counts[entry[field]] = (counts[entry[field]] || 0) + 1;
    const applicable = entries.length - (counts.not_applicable || 0);
    const upper = (counts.done || 0) + ["partial", "unknown", "unreviewed", "blocked"].reduce((n, key) => n + (counts[key] || 0), 0);
    const percent = n => applicable ? Math.floor((10000 * n + Math.floor(applicable / 2)) / applicable) / 100 : null;
    assert.deepEqual(dimension, {counts, applicable, confirmedPct: percent(counts.done || 0), possibleUpperPct: percent(upper)});
  }
  for (const scope of data.contractScopes) pinnedText(source.commit, scope.path, scope.blob);
});

test("MD-003 bounded weighted tracks independently reproduce the pinned sources", () => {
  const data = JSON.parse(readFileSync(new URL("../docs/architecture/metrics/md-003-bounded-weighted-readback-2027-01-01.json", import.meta.url), "utf8"));
  const source = data.source;
  const register = JSON.parse(pinnedText(source.commit, source.register, source.registerBlob));
  const calibration = JSON.parse(pinnedText(source.commit, source.calibration, source.calibrationBlob));
  const statuses = new Map(register.entries.map(row => [row.id, row]));
  const pairs = data.scope.groups.flatMap(group => calibration[group].rows);
  assert.equal(pairs.length, data.scope.pairs);
  assert.equal(new Set(pairs.map(row => row.contract + "|" + row.consumer)).size, pairs.length);
  for (const [field, weights] of Object.entries(data.tracks)) {
    for (const [weight, actual] of Object.entries(weights)) {
      const applicable = pairs.filter(row => (statuses.get(row.contract)?.[field] ?? "unknown") !== "not_applicable");
      const total = predicate => applicable.filter(row => predicate(statuses.get(row.contract)?.[field] ?? "unknown")).reduce((sum, row) => sum + row[weight], 0);
      const denominator = total(() => true);
      const confirmed = total(status => status === "done");
      const possible = total(status => ["done", "partial", "unknown", "unreviewed", "blocked"].includes(status));
      const pct = n => denominator ? Math.floor((10000 * n + Math.floor(denominator / 2)) / denominator) / 100 : null;
      assert.deepEqual(actual, {applicableWeight: denominator, confirmedWeight: confirmed, possibleWeight: possible, confirmedPct: pct(confirmed), possibleUpperPct: pct(possible)});
    }
  }
});