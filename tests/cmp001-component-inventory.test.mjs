import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {existsSync, readFileSync} from "node:fs";

const inventory = JSON.parse(readFileSync("docs/architecture/cmp-001-component-inventory.json", "utf8"));
const git = (...args) => execFileSync("git", args, {encoding:"utf8", maxBuffer:32*1024*1024});
const classes = new Set(["shared-existing","shared-candidate","variant-of-shared","domain-specific","editorial-specific","homonym","unresolved"]);

test("CMP-001 pins the analyzed tree and every shell, source and test", () => {
  assert.equal(inventory.schema, "M2DComponentInventory/1");
  const tree = new Map(git("ls-tree","-r",inventory.sourceCommit).split("\n").filter(Boolean).map(line => {
    const match = /^\d+ blob ([a-f0-9]+)\t(.*)$/.exec(line);
    assert.ok(match, line);
    return [match[2], match[1]];
  }));
  for (const [path, blob] of Object.entries(inventory.sourceBlobs)) {
    assert.equal(tree.get(path), blob, path);
    assert.ok(existsSync(path), "Missing current file: " + path);
  }
  const shells = new Set(inventory.shells.map(s => s.route));
  assert.equal(shells.size, inventory.shells.length);
  const trackedShells = git("ls-files","app/*.html").trim().split("\n").sort();
  assert.deepEqual(inventory.shells.map(s => s.html).sort(), trackedShells);
  for (const shell of inventory.shells) {
    for (const path of [shell.html,shell.authoring,...shell.css,...shell.scripts]) {
      assert.ok(inventory.sourceBlobs[path] || inventory.generatedBundles[path], shell.route + ": " + path);
    }
  }
  const build = JSON.parse(readFileSync("package.json","utf8")).scripts.build;
  for (const [bundle, source] of Object.entries(inventory.generatedBundles)) {
    assert.ok(inventory.sourceBlobs[source], source);
    assert.ok(build.includes(source) && build.includes(bundle), bundle);
  }
  // The browser-safe alias is also checked in so local static servers work before a build.
  assert.deepEqual(readFileSync("app/core/scene-state-signature.js"),
    readFileSync(inventory.generatedBundles["app/core/scene-state-signature.js"]));
});

test("CMP-001 maps prioritized components to owners, state, routes and tests", () => {
  const ids = new Set();
  const routes = new Set(inventory.shells.map(s => s.route));
  for (const component of inventory.components) {
    assert.ok(!ids.has(component.id), component.id);
    ids.add(component.id);
    assert.ok(classes.has(component.classification), component.id);
    for (const field of ["owner","state","variants","domEvents","copy","access","risk"]) {
      assert.ok(component[field]?.trim(), component.id + ": " + field);
    }
    for (const field of ["sources","tests"]) {
      assert.ok(component[field]?.length, component.id + ": " + field);
      for (const path of component[field]) assert.ok(inventory.sourceBlobs[path], component.id + ": " + path);
    }
    assert.ok(component.consumers.length && component.consumers.every(route => routes.has(route)), component.id);
    assert.ok(Number.isInteger(component.migrationOrder) && component.migrationOrder > 0, component.id);
  }
  assert.ok(ids.size >= 15);
  assert.ok(inventory.exceptions.length && inventory.migration.length);
});

test("CMP-001 records stylesheet and script loading order for each route shell", () => {
  for (const shell of inventory.shells) {
    let base = new URL("/" + shell.html.slice(4), "https://local.invalid");
    const css = [], scripts = [];
    const html = readFileSync(shell.html, "utf8").replace(/<!--[\s\S]*?-->/g, "");
    for (const match of html.matchAll(/<(base|link|script)\b([^>]*?)>/gi)) {
      const tag = match[1].toLowerCase(), attrs = {};
      for (const a of match[2].matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))
        attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4];
      if (tag === "base" && attrs.href) base = new URL(attrs.href, base);
      const path = value => "app/" + decodeURIComponent(new URL(value, base).pathname.slice(1));
      if (tag === "link" && attrs.rel?.split(/\s+/).includes("stylesheet")) css.push(path(attrs.href));
      if (tag === "script" && attrs.src) scripts.push(path(attrs.src));
    }
    assert.deepEqual(css, shell.css, shell.route + " CSS");
    assert.deepEqual(scripts, shell.scripts, shell.route + " scripts");
  }
});

test("CMP-001 preserves the distinct authority of similarly styled actions", () => {
  const buttons = inventory.components.find(component => component.id === "button-families");
  assert.equal(buttons.classification, "homonym");
  const config = readFileSync("app/config/index.html", "utf8");
  const admin = readFileSync("app/admin.html", "utf8");
  const scene = readFileSync("app/core/scene-component.js", "utf8");
  assert.match(config, /id="nextStepButton"[^>]*class="button button--primary"/);
  assert.match(admin, /id="saveButton"[^>]*data-admin-publication-copy="actions.publishConfiguration"/);
  assert.match(scene, /keydown/);
  assert.deepEqual(buttons.consumers, ["/config/", "/admin", "/viewer/"]);
});
