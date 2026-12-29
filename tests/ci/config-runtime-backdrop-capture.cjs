// MD-009: local runtime candidate capture. Computed styles do not prove painted contrast.
const { chromium } = require("playwright");
const { spawn, execFileSync } = require("node:child_process");
const { gzipSync } = require("node:zlib");
const fs = require("node:fs");
const assert = require("node:assert/strict");

const output = process.argv[2];
const fullAudit = process.argv.includes("--full-audit");
assert.ok(output, "Pass a .json.gz output path");
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const paths = [
  "app/styles.css", "app/app.js", "app/config/index.html",
  "app/data/presentation-policy-defaults.js", "app/core/presentation-contract.js",
  "app/core/published-buyer-projection.js", "tests/ci/local-buyer-config-server.mjs",
  "tests/ci/local-buyer-config-fixture.mjs", "tests/ci/config-runtime-backdrop-capture.cjs"
];
const source = { commit: git("rev-parse", "HEAD"),
  blobs: Object.fromEntries(paths.map(p => [p, git("rev-parse", "HEAD:" + p)])) };
const server = spawn(process.execPath, ["tests/ci/local-buyer-config-server.mjs"], {
  env: { ...process.env, CI_LOCAL_CONFIG_PORT: "0" }, stdio: ["ignore", "pipe", "pipe"]
});
const ready = new Promise((resolve, reject) => {
  let buffer = "";
  const timeout = setTimeout(() => reject(Error("fixture startup timeout")), 15000);
  server.stdout.on("data", chunk => {
    buffer += chunk;
    const line = buffer.split("\n").find(x => x.startsWith("CI_LOCAL_BUYER_DEFAULTS_FIXTURE_READY "));
    if (line) {
      clearTimeout(timeout);
      resolve(JSON.parse(line.slice(line.indexOf(" ") + 1)).port);
    }
  });
  server.once("exit", code => { clearTimeout(timeout); reject(Error("fixture exit " + code)); });
});

async function capture(page, fullAudit) {
  return page.evaluate(fullAudit => {
    const selector = el => {
      if (el === document.documentElement) return "html";
      if (el === document.body) return "body";
      if (el.id) return "#" + CSS.escape(el.id);
      const parent = el.parentElement;
      if (!parent) return el.localName;
      const peers = [...parent.children].filter(x => x.localName === el.localName);
      return selector(parent) + ">" + el.localName + ":nth-of-type(" + (peers.indexOf(el) + 1) + ")";
    };
    const bounds = el => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    const chain = el => {
      const result = [];
      for (let n = el; n; n = n.parentElement) {
        const s = getComputedStyle(n);
        result.push({ path: selector(n), color: s.color, background: s.backgroundColor,
          opacity: s.opacity, backdropFilter: s.backdropFilter || s.webkitBackdropFilter || "none",
          filter: s.filter, blend: s.mixBlendMode, position: s.position, overflow: s.overflow,
          display: s.display, visibility: s.visibility, bounds: bounds(n) });
      }
      return result;
    };
    const visible = el => {
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth)) return false;
      for (let n = el; n; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (s.display === "none" || s.visibility === "hidden" || s.opacity === "0") return false;
      }
      return true;
    };
    const candidates = [];
    for (const el of document.querySelectorAll(".flow-nav *, .flow-actions *")) {
      const text = [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE)
        .map(n => n.textContent).join(" ").trim();
      if (!text || !visible(el)) continue;
      const ancestors = chain(el);
      if (!ancestors.some(a => a.backdropFilter !== "none")) continue;
      const surface = el.closest(".flow-nav") ? "navigation" : el.closest(".flow-actions") ? "dock" : "unclassified";
      const composition = ancestors.find(a => a.backdropFilter !== "none");
      const after = getComputedStyle(el, "::after");
      const generatedText = fullAudit && el.matches(".flow-step__label") && after.content !== "none" &&
        after.content !== "normal" && parseFloat(after.fontSize) > 0
        ? { content: after.content, fontSize: after.fontSize, color: after.color } : null;
      candidates.push({ path: selector(el), text, generatedText, bounds: bounds(el), surface,
        cause: "backdrop-filter", compositionAncestor: composition.path, ancestors });
    }
    const dock = document.querySelector(".flow-actions");
    return {
      theme: document.documentElement.dataset.theme, profile: document.documentElement.dataset.layoutProfile,
      scroll: { x: scrollX, y: scrollY, height: document.documentElement.scrollHeight, viewportHeight: innerHeight },
      dock: { enabled: dock?.dataset.bottomDockEnabled || null, visible: dock ? visible(dock) : false,
        slotPolicy: dock?.dataset.bottomDockSlots || "",
        slots: dock ? [...dock.children].map(el => ({ path: selector(el), visible: visible(el),
          text: el.textContent.trim().slice(0, 120) })) : [] },
      candidates
    };
  }, fullAudit);
}

async function main() {
  let browser;
  try {
    const port = await ready;
    browser = await chromium.launch({ headless: true });
    const states = [];
    for (const width of (fullAudit ? [320, 390, 768, 1050, 1366] : [320, 768, 1366])) for (const theme of ["light", "dark"])
      for (const policy of ["default", "dock-disabled"]) {
        const context = await browser.newContext({ viewport: { width, height: 700 },
          colorScheme: theme, reducedMotion: "reduce", serviceWorkers: "block" });
        try {
          await context.route("**/*", async route => {
            const url = new URL(route.request().url());
            if (url.hostname !== "127.0.0.1" || url.port !== String(port)) return route.abort();
            if (policy === "dock-disabled" && url.pathname === "/api/buyer-configuration") {
              const response = await route.fetch();
              const body = await response.json();
              body.presentationPolicy.shell.bottomDock.enabled = false;
              return route.fulfill({ response, json: body });
            }
            return route.continue();
          });
          await context.addInitScript(mode => localStorage.setItem("casa-ui-theme-mode-v1", mode), theme);
          const page = await context.newPage();
          await page.goto("http://127.0.0.1:" + port + "/config/", { waitUntil: "domcontentloaded" });
          await page.waitForFunction(() => document.documentElement.dataset.theme &&
            document.documentElement.dataset.layoutProfile && document.documentElement.dataset.publishedConfigurationStatus === "validated" && document.querySelector(".flow-nav [data-step]"),
            null, { timeout: 15000 });
          for (const step of (fullAudit ? ["modules", "finishes", "services", "summary"] : ["modules", "services"])) {
            if (step !== "modules") {
              await page.locator('.flow-nav [data-step="' + step + '"]').click();
              await page.waitForFunction(id => document.querySelector('.flow-nav [data-step="' + id + '"]')?.getAttribute("aria-current") === "step",
                step, { timeout: 10000 });
            }
            for (const fraction of [0, 0.5, 1]) {
              await page.evaluate(f => window.scrollTo(0, Math.max(0, document.documentElement.scrollHeight - innerHeight) * f), fraction);
              await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
              const state = await capture(page, fullAudit);
              assert.equal(state.theme, theme);
              assert.equal(state.dock.enabled, String(policy === "default"));
              states.push({ width, requestedTheme: theme, fixturePolicy: policy, step, scrollFraction: fraction, ...state });
            }
          }
        } finally { await context.close(); }
      }
    assert.equal(states.length, fullAudit ? 240 : 72);
    assert.deepEqual(new Set(states.map(s => s.profile)), new Set(["compact", "stacked", "side-rail"]));
    assert.ok(states.some(s => s.candidates.length));
    if (fullAudit) {
      const labels = states.flatMap(s => s.candidates.map(c => c.generatedText?.content).filter(Boolean));
      assert.ok(new Set(labels).size >= 4, "Compact navigation labels must be recorded");
    }
    const groups = new Map();
    for (const state of states) for (const candidate of state.candidates) {
      assert.ok(["navigation", "dock"].includes(candidate.surface), "Every candidate needs a consumer surface");
      assert.ok(candidate.compositionAncestor, "Every candidate needs its compositing ancestor");
      const key = [candidate.surface, candidate.cause, state.fixturePolicy].join("/");
      groups.set(key, (groups.get(key) || 0) + 1);
    }
    assert.ok([...groups.keys()].some(k => k.startsWith("navigation/")), "Navigation coverage is required");
    assert.ok([...groups.keys()].some(k => k.startsWith("dock/")), "Dock coverage is required");
    const report = { mode: fullAudit ? "full-audit" : "gate", schema: "M2DConfigRuntimeCSSOM/1", source,
      scope: "Local Chromium and synthetic V5 fixture; dock-disabled is a local policy variation. Computed candidates only. No painted contrast, hosted authentication or production approval.",
      states };
    fs.writeFileSync(output, gzipSync(Buffer.from(JSON.stringify(report) + "\n")));
    console.log(JSON.stringify({ states: states.length, candidateOccurrences: states.reduce((n,s) => n+s.candidates.length,0),
      profiles: [...new Set(states.map(s => s.profile))], groups: Object.fromEntries(groups), output }));
  } finally { if (browser) await browser.close(); server.kill(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
