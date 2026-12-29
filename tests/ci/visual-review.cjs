"use strict";
function sensitiveFields(page) {
  return page.locator('input[type="password"], input[type="email"], input[type="tel"], input[autocomplete*="password" i], input[autocomplete="email" i], textarea, [contenteditable="true"], [data-sensitive]');
}

const fs = require("node:fs");
const path = require("node:path");

// Review images are opt-in. A capture describes a rendered state, not approval.
function createVisualReview(browser, output, enabled, dataSource) {
  const captures = [];
  return async function capture(page, name, contract, options = {}) {
    if (!enabled) return;
    if (!/^[a-z0-9][a-z0-9-]*\.png$/.test(name) || !contract) throw new Error("Invalid visual capture");
    const context = await page.evaluate(async () => {
      await document.fonts.ready;
      const visible = element => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
      await Promise.all([...document.images].filter(image => visible(image) && (image.currentSrc || image.src)).map(image => image.decode()));
      await Promise.all(document.getAnimations().filter(animation => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map(animation => animation.finished.catch(() => {})));
      if ([...document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"]')].some(visible))
        throw new Error("Modal overlay prevents a visual reference capture");
      return {path: location.pathname, viewport: {width: innerWidth, height: innerHeight, dpr: devicePixelRatio},
        theme: document.documentElement.dataset.theme || null,
        reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches};
    });
    // Revealed password fields retain their autocomplete identity even when type is text.
    const sensitive = sensitiveFields(page);
    const target = options.selector ? page.locator(options.selector) : page;
    await target.screenshot({path: path.join(output, name), ...(options.selector ? {} : {fullPage: true}), animations: "disabled", mask: [sensitive]});
    captures.push({name, ...context, contract, fullPage: !options.selector, selector: options.selector || null, engine: options.engine || "chromium", browserVersion: browser.version(),
      dataSource, sourceSha: process.env.GITHUB_SHA || null,
      interpretation: "Rendered state only; behavioral assertions and visual approval are separate."});
    fs.writeFileSync(path.join(output, "visual-captures.json"), JSON.stringify(captures, null, 2) + "\n");
  };
}

module.exports = {createVisualReview, sensitiveFields};
