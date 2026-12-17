import assert from "node:assert/strict";

// Exercise persisted page lifecycle events with changing public responses.
// This checks the application handler independently of browser cache eligibility.
export async function assertPublicHistoryRestoration(browser, venue, on, off) {
  const context = await browser.newContext({ locale: "pt-BR" });
  let requests = 0;
  const errors = [];
  await context.route("**/api/public-modules", route => {
    requests++;
    if (requests > 2) return route.fulfill({ status: 503, body: "private diagnostics" });
    return route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify(requests === 1 ? on : off)
    });
  });
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  try {
    await page.goto(venue + "/viewer/?module=module-01");
    await page.locator(".overview-base-price").waitFor();
    await page.locator('#sceneStage [data-select-scene-entity="module-02"]').click();
    const title = await page.locator(".overview-title").innerText();

    async function restore() {
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
      assert.equal(await page.locator(".overview-base-price, .overview-title").count(), 0,
        "the cached page does not retain published data in its DOM");
      const consumed = await page.evaluate(() => {
        const event = new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true });
        document.body.dispatchEvent(event);
        return event.defaultPrevented;
      });
      assert.equal(consumed, false, "the disposed scene no longer consumes global keyboard events");
      await Promise.all([
        page.waitForNavigation({ waitUntil: "domcontentloaded" }),
        page.evaluate(() => { setTimeout(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })), 0); })
      ]);
    }

    await restore();
    await page.locator(".overview-title").waitFor();
    assert.equal(await page.locator(".overview-title").innerText(), title, "a still-visible selection is restored");
    assert.equal(await page.locator(".overview-base-price").count(), 0, "revoked prices stay hidden");
    assert.equal(requests, 2, "restoration obtains a fresh public projection");

    await restore();
    await page.getByRole("alert").waitFor();
    assert.equal(await page.locator(".overview-title, .overview-base-price").count(), 0,
      "unavailable publication never restores old data");
    assert.equal(requests, 3);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
  return 1;
}
