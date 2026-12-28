const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { createVisualReview } = require("./ci/visual-review.cjs");
const {requireConfiguratorTarget, assertConfiguratorResponse, requirePublishedV5} = require("./ci/config-target-preflight.cjs");

(async () => {
  const output = process.argv[2] || "/tmp/mobile-pip-main-review";
  fs.mkdirSync(output, { recursive: true });

  const targetUrl = requireConfiguratorTarget(process.env.MOBILE_INTERACTIONS_URL, "MOBILE_INTERACTIONS_URL");
  const browser = await chromium.launch({ headless: true });
  const captureReview = createVisualReview(browser, output, process.env.M2D_CAPTURE_REVIEW === "1",
    process.env.PLAYWRIGHT_AUTH_STATE_FILE ? "authenticated-preview" : "configured-browser-target");

  // PiP is an alternate presentation of the existing scene. Its controls
  // must not modify the configuration or the commercial value.
  const pipDomain = (target) => target.evaluate(() => {
    const debug = window.CASA_EM_MODULOS_DEBUG;
    return {
      state: debug.getState(),
      effectiveVisibility: debug.getVisibility(),
      estimate: document.querySelector("#configurationValue strong")?.textContent?.trim() || null
    };
  });

  const stackedContext = await browser.newContext({storageState: process.env.PLAYWRIGHT_AUTH_STATE_FILE || undefined, 
    viewport: { width: 1050, height: 900 },
    deviceScaleFactor: 1
  });
  const stackedPage = await stackedContext.newPage();
  const stackedErrors = [];
  stackedPage.on("pageerror", error => stackedErrors.push(error.message));
  stackedPage.on("console", message => {
    if (message.type() === "error") stackedErrors.push(message.text());
  });
  const stackedResponse = await stackedPage.goto(targetUrl);
  assertConfiguratorResponse(stackedPage.url(), stackedResponse?.status());
  await requirePublishedV5(stackedPage, process.env.CI_EXPECT_PUBLISHED_V5 === "1");
  await stackedPage.evaluate(() => Promise.all(Array.from(document.images, image => image.decode())));
  const miniSceneCopy = await stackedPage.evaluate(() => window.CASA_UI_COPY.configurator.miniScene);
  const miniSceneStatusCopy = miniSceneCopy.status;
  const miniSceneLabels = await stackedPage.evaluate(() => ({
    viewerLabel: document.getElementById("viewerCard").getAttribute("aria-label"),
    controlsLabel: document.querySelector(".viewer-pip-controls").getAttribute("aria-label"),
    controlsRole: document.querySelector(".viewer-pip-controls").getAttribute("role"),
    pin: document.getElementById("mobileScenePin").getAttribute("aria-label"),
    pinTitle: document.getElementById("mobileScenePin").title,
    transparency: document.getElementById("mobileSceneTransparency").getAttribute("aria-label"),
    transparencyTitle: document.getElementById("mobileSceneTransparency").title,
    resize: document.getElementById("mobileSceneResize").getAttribute("aria-label"),
    resizeTitle: document.getElementById("mobileSceneResize").title
  }));
  assert.deepEqual(miniSceneLabels, {
    viewerLabel: miniSceneCopy.viewerLabel,
    controlsLabel: miniSceneCopy.controlsLabel,
    controlsRole: "group",
    pin: miniSceneCopy.pin.release,
    pinTitle: miniSceneCopy.pin.release,
    transparency: miniSceneCopy.transparency,
    transparencyTitle: miniSceneCopy.transparency,
    resize: miniSceneCopy.resize.ariaLabel,
    resizeTitle: miniSceneCopy.resize.title
  }, "mini-scene accessible names and titles match the canonical catalog");
  assert.equal(await stackedPage.evaluate(() => window.CASA_EM_MODULOS_DEBUG.getLayoutProfile()), "stacked",
    "1050px resolves through the canonical stacked profile");
  assert.equal(await stackedPage.evaluate(() => document.documentElement.dataset.layoutProfile), "stacked",
    "stacked viewport exposes the canonical profile marker");
  assert.equal(await stackedPage.evaluate(() => window.CASA_EM_MODULOS_DEBUG.getPresentationPolicy().scene.pip.activationByProfile.stacked), "manual",
    "stacked PiP activation is owned by the presentation policy");

  await stackedPage.evaluate(() => {
    const sentinel = document.getElementById("viewerPinSentinel");
    window.scrollTo(0, sentinel.getBoundingClientRect().top + window.scrollY + 180);
  });
  await stackedPage.waitForTimeout(80);
  assert.equal(await stackedPage.evaluate(() => document.body.classList.contains("is-mobile-scene-pinned")), false,
    "stacked manual PiP does not auto-open after the scene anchor is passed");

  const stackedDomainBeforePin = await pipDomain(stackedPage);
  assert.ok(stackedDomainBeforePin.estimate, "manual PiP fixture has a commercial estimate or explicit unavailable state");
  const stackedLauncher = stackedPage.locator("#mobileSceneRepin");
  assert.equal(await stackedLauncher.isVisible(), true,
    "stacked manual PiP exposes the existing Fixar cena launcher while closed");
  await stackedLauncher.focus();
  await stackedLauncher.click();
  await stackedPage.waitForFunction(() =>
    document.body.classList.contains("is-mobile-scene-pinned")
    && document.activeElement?.id === "mobileScenePin"
  );
  assert.equal(await stackedPage.locator("#configurationAnnouncement").textContent(), miniSceneStatusCopy.launcherPinned,
    "manual launcher announcement matches the catalog");
  assert.equal(await stackedPage.locator("#viewerCard").evaluate(element => getComputedStyle(element).position), "fixed",
    "stacked manual activation projects the existing viewer as fixed PiP");
  assert.equal(await stackedPage.locator("#mobileSceneTransparency").isVisible(), true,
    "stacked PiP reuses the transparency control");
  assert.equal(await stackedPage.locator("#mobileSceneResizeHandle").isVisible(), true,
    "stacked PiP reuses the resize handle");
  assert.deepEqual(
    await stackedPage.evaluate(() => window.CASA_EM_MODULOS_DEBUG.getBottomDock().slots),
    ["estimate", "primary-action"],
    "stacked PiP coexists with the policy-owned bottom dock"
  );

  const stackedCard = stackedPage.locator("#viewerCard");
  const stackedDock = stackedPage.locator(".flow-actions");
  const stackedInitialPip = await stackedCard.boundingBox();
  const stackedInitialDock = await stackedDock.boundingBox();
  assert(stackedInitialPip && stackedInitialDock, "stacked PiP and dock must be measurable");
  assert(stackedInitialPip.y + stackedInitialPip.height <= stackedInitialDock.y - 6,
    "stacked PiP opens above the persistent bottom dock");
  const stackedWidthBefore = (await stackedCard.boundingBox()).width;
  await stackedPage.locator("#mobileSceneResize").click();
  assert.equal(await stackedPage.locator("#configurationAnnouncement").textContent(), miniSceneStatusCopy.size.large,
    "resize status matches the catalog");
  await stackedPage.waitForTimeout(50);
  const stackedAfterResize = await stackedCard.boundingBox();
  const stackedDockAfterResize = await stackedDock.boundingBox();
  const stackedWidthAfter = stackedAfterResize.width;
  assert(stackedWidthAfter > stackedWidthBefore + 20,
    "stacked PiP reuses the existing size control");
  assert(stackedAfterResize.y + stackedAfterResize.height <= stackedDockAfterResize.y - 6,
    "stacked PiP resize remains above the persistent dock");

  const stackedDragStart = {
    x: stackedAfterResize.x + 8,
    y: stackedAfterResize.y + stackedAfterResize.height * 0.55
  };
  await stackedPage.mouse.move(stackedDragStart.x, stackedDragStart.y);
  await stackedPage.mouse.down();
  await stackedPage.mouse.move(stackedDragStart.x, 890, { steps: 5 });
  await stackedPage.mouse.up();
  await stackedPage.waitForTimeout(50);
  const stackedAfterDrag = await stackedCard.boundingBox();
  const stackedDockAfterDrag = await stackedDock.boundingBox();
  assert(stackedAfterDrag.y + stackedAfterDrag.height <= stackedDockAfterDrag.y - 6,
    "stacked PiP downward drag is clamped above the persistent dock");
  await stackedPage.locator("#mobileSceneTransparency").click();
  assert.equal(await stackedPage.locator("#configurationAnnouncement").textContent(), miniSceneStatusCopy.transparencyEnabled,
    "transparency status matches the catalog");
  assert.equal(await stackedPage.evaluate(() => document.body.classList.contains("is-mobile-scene-transparent")), true,
    "stacked PiP reuses the transparency state");
  assert.deepEqual(await pipDomain(stackedPage), stackedDomainBeforePin,
    "manual pin, resize, drag and transparency preserve the configuration and estimate");

  // Complete the size and opacity cycles through the real controls. The first
  // transition above already checks the large geometry and dock boundary.
  for (const size of ["small", "medium", "large"]) {
    await stackedPage.locator("#mobileSceneResize").click();
    assert.equal(await stackedPage.locator("#configurationAnnouncement").textContent(), miniSceneStatusCopy.size[size],
      "resize announces the current " + size + " size");
    const pip = await stackedCard.boundingBox();
    const dock = await stackedDock.boundingBox();
    assert(pip && dock && pip.y + pip.height <= dock.y - 6, "resized PiP remains above the dock");
  }
  await stackedPage.locator("#mobileSceneTransparency").click();
  assert.equal(await stackedPage.locator("#configurationAnnouncement").textContent(), miniSceneStatusCopy.opaque,
    "restoring opacity announces the canonical status");
  assert.equal(await stackedPage.evaluate(() => document.body.classList.contains("is-mobile-scene-transparent")), false,
    "restoring opacity clears the presentation state");
  assert.deepEqual(await pipDomain(stackedPage), stackedDomainBeforePin,
    "the complete presentation cycle preserves configuration and estimate");

  await stackedPage.locator('[data-select-scene-entity="module-03"]').click();
  await stackedPage.waitForFunction(() => window.CASA_EM_MODULOS_DEBUG.getState().selectedEntityId === "module-03");
  assert.equal(await stackedPage.evaluate(() => document.body.classList.contains("is-mobile-scene-pinned")), true,
    "stacked PiP scene hotspots keep the PiP open");
  const carouselArrow = stackedPage.locator("#moduleDetail .module-detail__carousel-arrow").first();
  await carouselArrow.hover();
  await stackedPage.waitForFunction(() => getComputedStyle(document.querySelector("#moduleDetail .module-detail__carousel-arrow")).transform !== "none");
  assert.notEqual(await carouselArrow.evaluate(element => getComputedStyle(element).transform), "none",
    "carousel hover retains its normal-motion affordance");
  await stackedPage.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await carouselArrow.evaluate(element => getComputedStyle(element).transform), "none",
    "reduced motion removes the carousel hover displacement");
  const reducedCarousel = await stackedPage.evaluate(() => {
    const root = document.querySelector("#moduleDetail");
    const dots = [...root.querySelectorAll(".module-detail__carousel-dot")];
    const before = dots.findIndex(dot => dot.classList.contains("is-active"));
    if (dots.length < 2 || before < 0) throw new Error("Carousel needs two pages");
    const next = (before + 1) % dots.length;
    dots[next].click();
    return { active: dots.findIndex(dot => dot.classList.contains("is-active")),
      expected: next, fading: !!root.querySelector(".module-detail__carousel-stage.is-fading") };
  });
  assert.equal(reducedCarousel.active, reducedCarousel.expected, "reduced motion changes pages immediately");
  assert.equal(reducedCarousel.fading, false, "reduced motion never fades the carousel");
  await stackedPage.emulateMedia({ reducedMotion: "no-preference" });
  await stackedPage.locator("[data-close-module-detail]").click();
  await stackedPage.waitForFunction(() => window.CASA_EM_MODULOS_DEBUG.getState().selectedEntityId === null);
  await stackedPage.locator("#mobileScenePin").focus();
  await stackedPage.locator("#mobileScenePin").click();
  assert.equal(await stackedPage.locator("#configurationAnnouncement").textContent(), miniSceneStatusCopy.released,
    "pin release status matches the catalog");
  assert.equal(await stackedPage.locator("#mobileScenePin").getAttribute("aria-label"), miniSceneCopy.pin.pin,
    "the unpinned action name matches the catalog");
  assert.equal(await stackedPage.locator("#mobileScenePin").getAttribute("title"), miniSceneCopy.pin.pin,
    "the unpinned title matches the catalog");
  await stackedPage.waitForFunction(() =>
    !document.body.classList.contains("is-mobile-scene-pinned")
    && !document.getElementById("mobileSceneRepin").hidden
    && document.activeElement?.id === "mobileSceneRepin"
  );

  assert.deepEqual(await pipDomain(stackedPage), stackedDomainBeforePin,
    "inspection close and manual unpin leave the original configuration unchanged");

  // Keep the normal-motion interaction path above; exercise the layout
  // round trip with reduced motion without multiplying the browser matrix.
  await stackedPage.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await stackedPage.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches), true);
  await stackedLauncher.click();
  await stackedPage.waitForFunction(() =>
    document.body.classList.contains("is-mobile-scene-pinned")
    && document.activeElement?.id === "mobileScenePin"
  );
  await stackedPage.setViewportSize({ width: 390, height: 844 });
  await stackedPage.waitForFunction(() =>
    document.documentElement.dataset.layoutProfile === "compact"
    && document.body.classList.contains("is-mobile-scene-pinned")
  );
  for (const [width, height, profile] of [[700, 844, "compact"], [701, 900, "stacked"], [1050, 900, "stacked"]]) {
    await stackedPage.setViewportSize({ width, height });
    await stackedPage.waitForFunction(expected => document.documentElement.dataset.layoutProfile === expected, profile);
    // Compact mode follows the scene anchor. Keep it past the viewport before
    // checking the automatic dock across the profile boundary.
    if (profile === "compact") {
      await stackedPage.evaluate(() => window.scrollTo(0, 0));
      await stackedPage.waitForFunction(() => scrollY === 0);
      await stackedPage.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    }
    try {
      await stackedPage.waitForFunction(() => document.body.classList.contains("is-mobile-scene-pinned"), null, { timeout: 5000 });
    } catch (error) {
      const actual = await stackedPage.evaluate(() => ({ width: innerWidth, profile: document.documentElement.dataset.layoutProfile, pinned: document.body.classList.contains("is-mobile-scene-pinned"), scrollY, anchor: document.getElementById("viewerAnchor").getBoundingClientRect().bottom, maxScroll: document.documentElement.scrollHeight - innerHeight }));
      throw new Error("PiP boundary " + width + ": " + JSON.stringify(actual), { cause: error });
    }
  }
  await stackedPage.locator("#mobileScenePin").focus();
  await stackedPage.setViewportSize({ width: 1051, height: 900 });
  await stackedPage.waitForFunction(() =>
    document.documentElement.dataset.layoutProfile === "side-rail"
    && !document.body.classList.contains("is-mobile-scene-pinned")
    && document.activeElement?.matches?.(".flow-nav [data-step]")
  );
  await stackedPage.setViewportSize({ width: 1050, height: 900 });
  await stackedPage.waitForFunction(() =>
    document.documentElement.dataset.layoutProfile === "stacked"
    && !document.body.classList.contains("is-mobile-scene-pinned")
    && !document.getElementById("mobileSceneRepin").hidden
  );
  assert.deepEqual(await pipDomain(stackedPage), stackedDomainBeforePin,
    "reduced-motion PiP profile round trip preserves configuration and estimate");
  if (process.env.M2D_CAPTURE_REVIEW === "1") {
    await captureReview(stackedPage, "stacked-pip.png", "Stacked PiP layout after profile round trip");
  }
  assert.deepEqual(stackedErrors, []);
  await stackedContext.close();

  const context = await browser.newContext({storageState: process.env.PLAYWRIGHT_AUTH_STATE_FILE || undefined, 
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text());
  });

  const response = await page.goto(targetUrl);
  assertConfiguratorResponse(page.url(), response?.status());
  await requirePublishedV5(page, process.env.CI_EXPECT_PUBLISHED_V5 === "1");
  await page.evaluate(() => Promise.all(Array.from(document.images, image => image.decode())));
  assert.equal(await page.evaluate(() => window.CASA_EM_MODULOS_DEBUG.getLayoutProfile()), "compact",
    "mobile viewport resolves through the canonical compact profile");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.layoutProfile), "compact",
    "mobile viewport exposes the compact profile marker");
  assert.equal(await page.evaluate(() => window.CASA_EM_MODULOS_DEBUG.getPresentationPolicy().scene.pip.activationByProfile.compact), "auto-after-anchor",
    "current compact PiP behavior is represented by the presentation policy");

  const compactDomainBeforePin = await pipDomain(page);
  assert.ok(compactDomainBeforePin.estimate, "automatic PiP fixture has a commercial estimate or explicit unavailable state");
  await page.evaluate(() => {
    const sentinel = document.getElementById("viewerPinSentinel");
    window.scrollTo(0, sentinel.getBoundingClientRect().top + window.scrollY + 180);
  });
  await page.waitForFunction(() => document.body.classList.contains("is-mobile-scene-pinned"));
  assert.equal(await page.locator("#configurationAnnouncement").textContent(), miniSceneStatusCopy.available,
    "automatic PiP availability status matches the catalog");
  const compactDockState = await page.evaluate(() => window.CASA_EM_MODULOS_DEBUG.getBottomDock());
  assert.equal(compactDockState.enabled, true, "compact keeps the policy-owned bottom dock enabled");
  assert.deepEqual(compactDockState.slots, ["estimate", "primary-action"], "compact dock preserves policy slot order");
  const compactInitialPip = await page.locator("#viewerCard").boundingBox();
  const compactInitialDock = await page.locator(".flow-actions").boundingBox();
  assert(compactInitialPip && compactInitialDock, "compact PiP and dock must be measurable");
  assert(compactInitialPip.y + compactInitialPip.height <= compactInitialDock.y - 6,
    "compact auto PiP opens above the persistent bottom dock");

  const transparency = page.locator("#mobileSceneTransparency");
  const transparencyBox = await transparency.boundingBox();
  assert(transparencyBox, "transparency control must be visible in pinned PiP");
  const hit = await page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y);
    return element?.id || element?.closest?.("button")?.id || null;
  }, { x: transparencyBox.x + transparencyBox.width / 2, y: transparencyBox.y + transparencyBox.height / 2 });
  assert.equal(hit, "mobileSceneTransparency", "PiP control must win hit-testing over scene hotspots");

  const beforeControlSelection = await page.evaluate(() => window.CASA_EM_MODULOS_DEBUG.getState().selectedEntityId);
  await transparency.tap();
  const afterControlSelection = await page.evaluate(() => window.CASA_EM_MODULOS_DEBUG.getState().selectedEntityId);
  assert.equal(afterControlSelection, beforeControlSelection, "PiP control must not select a module behind it");
  assert(await page.evaluate(() => document.body.classList.contains("is-mobile-scene-transparent")),
    "transparency control must still perform its own action");
  assert.deepEqual(await pipDomain(page), compactDomainBeforePin,
    "compact automatic pin and transparency preserve configuration and estimate");

  await page.locator('[data-select-scene-entity="module-03"]').tap();
  await page.waitForFunction(() => window.CASA_EM_MODULOS_DEBUG.getState().selectedEntityId === "module-03");
  assert(await page.evaluate(() => document.body.classList.contains("is-mobile-scene-pinned")),
    "opening a module from the PiP must keep the PiP open");
  assert.equal(await page.locator('[data-stage-view-id="modules-list"]').isHidden(), true,
    "opening module detail from pinned compact PiP executes replace by hiding the primary list");
  assert.equal(await page.locator('[data-stage-view-id="modules-detail"]').isVisible(), true,
    "opening module detail from pinned compact PiP keeps the companion detail visible");
  await page.waitForFunction(() => document.activeElement?.matches?.("[data-close-module-detail]"));
  assert.equal(await page.locator("[data-close-module-detail]").evaluate((element) => element === document.activeElement), true,
    "pinned-scene detail opening focuses the visible close action");

  const compactDomainWithDetail = await pipDomain(page);
  const card = page.locator("#viewerCard");
  const resize = page.locator("#mobileSceneResizeHandle");
  const beforeResize = await card.boundingBox();
  const resizeBox = await resize.boundingBox();
  assert(beforeResize && resizeBox, "PiP and bottom-left resize handle must be measurable");

  const client = await context.newCDPSession(page);
  const start = { x: resizeBox.x + resizeBox.width / 2, y: resizeBox.y + resizeBox.height / 2 };
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: start.x, y: start.y, radiusX: 2, radiusY: 2, force: 1 }]
  });
  await client.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: start.x - 42, y: start.y, radiusX: 2, radiusY: 2, force: 1 }]
  });
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(100);

  const afterResize = await card.boundingBox();
  const compactDockAfterResize = await page.locator(".flow-actions").boundingBox();
  assert(afterResize.width > beforeResize.width + 20,
    "dragging the bottom-left resize handle left must increase PiP width");
  assert(Math.abs(afterResize.x + afterResize.width - (beforeResize.x + beforeResize.width)) <= 4,
    "bottom-left resize must keep the PiP right edge effectively anchored");
  assert(afterResize.y + afterResize.height <= compactDockAfterResize.y - 6,
    "compact PiP resize remains above the persistent dock");

  // The handle stages movement until pointerup. Exercise both a committed
  // resize and capture loss with a controlled stream that hits the handle.
  const captureBox = await resize.boundingBox();
  assert(captureBox);
  const pointer = { pointerId: 41, pointerType: "mouse", isPrimary: true, bubbles: true,
    clientX: captureBox.x + captureBox.width / 2, clientY: captureBox.y + captureBox.height / 2 };
  const handleEvent = (type, p) => resize.evaluate((el, args) =>
    el.dispatchEvent(new PointerEvent(args.type, args.pointer)), { type, pointer: p });
  const windowEvent = (type, p) => page.evaluate(args =>
    window.dispatchEvent(new PointerEvent(args.type, args.pointer)), { type, pointer: p });
  await resize.evaluate(element => { element.setPointerCapture = () => {}; });
  try {
    await handleEvent("pointerdown", pointer);
    await windowEvent("pointermove", { ...pointer, clientX: pointer.clientX - 15 });
    // A second touch must not take ownership from the active pointer.
    await handleEvent("pointerdown", { ...pointer, pointerId: 42, isPrimary: false, pointerType: "touch" });
    await windowEvent("pointermove", { ...pointer, pointerId: 42, isPrimary: false, pointerType: "touch", clientX: pointer.clientX - 60 });
    await windowEvent("pointerup", pointer);
    const committed = await card.boundingBox();
    assert(committed.width > afterResize.width + 4, "resize fixture must commit a width change");
    await handleEvent("pointerdown", pointer);
    await windowEvent("pointermove", { ...pointer, clientX: pointer.clientX - 25 });
    await handleEvent("lostpointercapture", pointer);
    await windowEvent("pointerup", pointer);
    const cancelled = await card.boundingBox();
    assert(Math.abs(cancelled.width - committed.width) <= 2,
      "lost pointer capture cancels the pending resize");
  } finally {
    await windowEvent("pointercancel", pointer);
    await resize.evaluate(element => { delete element.setPointerCapture; });
  }

  const compactDragStart = {
    x: afterResize.x + 8,
    y: afterResize.y + afterResize.height * 0.55
  };
  await page.mouse.move(compactDragStart.x, compactDragStart.y);
  await page.mouse.down();
  await page.mouse.move(compactDragStart.x, 834, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(50);
  const compactAfterDrag = await card.boundingBox();
  const compactDockAfterDrag = await page.locator(".flow-actions").boundingBox();
  assert(compactAfterDrag.y + compactAfterDrag.height <= compactDockAfterDrag.y - 6,
    "compact PiP downward drag is clamped above the persistent dock");

  const stage = page.locator(".module-detail__carousel-stage");
  await stage.scrollIntoViewIfNeeded();
  const stageBox = await stage.boundingBox();
  assert(stageBox, "module detail carousel stage must be visible");
  const activeIndex = () => page.locator(".module-detail__carousel-dot.is-active").evaluate(dot =>
    Array.from(dot.parentElement.children).indexOf(dot)
  );
  const beforeSwipe = await activeIndex();
  assert.equal(await stage.evaluate(element => getComputedStyle(element).touchAction), "pan-y",
    "carousel stage must reserve vertical panning while exposing horizontal pointer swipes");
  const swipeStart = { x: stageBox.x + stageBox.width * 0.78, y: stageBox.y + stageBox.height * 0.5 };
  const swipeEnd = { x: stageBox.x + stageBox.width * 0.22, y: swipeStart.y };
  await stage.evaluate((element, points) => {
    const pointerId = 41;
    const dispatch = (type, x, y, buttons) => element.dispatchEvent(new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      pointerId,
      pointerType: "touch",
      isPrimary: true,
      clientX: x,
      clientY: y,
      button: 0,
      buttons
    }));
    dispatch("pointerdown", points.start.x, points.start.y, 1);
    dispatch("pointermove", (points.start.x + points.end.x) / 2, points.start.y, 1);
    dispatch("pointermove", points.end.x, points.end.y, 1);
    dispatch("pointerup", points.end.x, points.end.y, 0);
  }, { start: swipeStart, end: swipeEnd });
  await page.waitForFunction((previousIndex) => {
    const dot = document.querySelector(".module-detail__carousel-dot.is-active");
    return dot && Array.from(dot.parentElement.children).indexOf(dot) !== previousIndex;
  }, beforeSwipe, { timeout: 1500 });
  const afterSwipe = await activeIndex();
  assert.notEqual(afterSwipe, beforeSwipe, "horizontal touch swipe must change the module-detail carousel page");
  const technicalLabel = await stage.locator(".module-detail__view--technical svg[aria-label]").getAttribute("aria-label");
  assert.match(technicalLabel, /^(Vista frontal|Vista lateral|Projeção isométrica orientativa): .* milímetros/,
    "the configurator renders a shared technical drawing with its accessible dimensions");
  assert(await page.evaluate(() => document.body.classList.contains("is-mobile-scene-pinned")),
    "PiP must remain pinned after navigating the module detail");
  assert.deepEqual(await pipDomain(page), compactDomainWithDetail,
    "touch resize, drag and detail carousel preserve the inspected module and configuration");

  if (process.env.M2D_CAPTURE_REVIEW === "1") {
    await captureReview(page, "mobile-interactions.png", "Mobile PiP interaction layout");
  }
  assert.deepEqual(errors, []);

  fs.writeFileSync(path.join(output, "result.json"), JSON.stringify({
    status: "PASS",
    targetUrl,
    viewport: [390, 844],
    hitTarget: hit,
    selectedAfterControl: afterControlSelection,
    selectedAfterHotspot: "module-03",
    pipPinnedAfterDetail: true,
    stacked: {
      manualActivation: true,
      noAnchorAutoOpen: true,
      supportedProfileRoundTrip: true,
      closesOnSideRail: true,
      widthBefore: stackedWidthBefore,
      widthAfter: stackedWidthAfter,
      dockGapAfterDrag: stackedDockAfterDrag.y - (stackedAfterDrag.y + stackedAfterDrag.height),
      pageErrors: stackedErrors
    },
    resize: {
      beforeWidth: beforeResize.width,
      afterWidth: afterResize.width,
      rightEdgeDelta: (afterResize.x + afterResize.width) - (beforeResize.x + beforeResize.width),
      dockGapAfterDrag: compactDockAfterDrag.y - (compactAfterDrag.y + compactAfterDrag.height)
    },
    carousel: { beforeSwipe, afterSwipe },
    pageErrors: errors
  }, null, 2));

  await browser.close();
})().catch(error => {
  console.error(error);
  process.exit(1);
});
