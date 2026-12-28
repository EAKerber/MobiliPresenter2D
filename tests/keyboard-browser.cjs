const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const {createVisualReview, sensitiveFields} = require('./ci/visual-review.cjs');
const {requireConfiguratorTarget, assertConfiguratorResponse, isPreflightError, requirePublishedV5} = require('./ci/config-target-preflight.cjs');

let keyboardDiagnosticPage;
let keyboardDiagnosticBrowser;
let keyboardDiagnosticErrors = [];
async function saveKeyboardFailure(error) {
  const output = process.argv[2] || '/tmp/keyboard-browser';
  const location = String(error?.stack || "").split("\n").find(line => line.includes(path.basename(process.argv[1] || "keyboard-browser.cjs")))?.match(/:(\d+):(\d+)\)?$/);
  const scalar = value => typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value)) ? value : null;
  const report = {
    status: "FAIL", errorType: error?.name || "Error", code: error?.code || null,
    assertion: { operator: error?.operator || null, line: location ? Number(location[1]) : null,
      column: location ? Number(location[2]) : null, actual: scalar(error?.actual), expected: scalar(error?.expected) },
    run: { sha: process.env.GITHUB_SHA || null, workflow: process.env.GITHUB_WORKFLOW || null,
      runId: process.env.GITHUB_RUN_ID || null, attempt: process.env.GITHUB_RUN_ATTEMPT || null, job: process.env.GITHUB_JOB || null },
    browser: keyboardDiagnosticBrowser?.version() || null, browserErrorCount: keyboardDiagnosticErrors.length,
    page: null, screenshot: null
  };
  try {
    if (keyboardDiagnosticPage && !keyboardDiagnosticPage.isClosed()) {
      report.page = await keyboardDiagnosticPage.evaluate(() => {
        const describe = element => element ? {
          tag: element.tagName.toLowerCase(), id: element.id || null,
          role: element.getAttribute('role'), disabled: Boolean(element.disabled),
          expanded: element.getAttribute('aria-expanded'), current: element.getAttribute('aria-current')
        } : null;
        return {
          path: location.pathname, viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
          configurationStatus: document.documentElement.dataset.publishedConfigurationStatus || null,
          activeElement: describe(document.activeElement),
          currentStep: [["modules", "modulesPanel"], ["finishes", "finishesStagePanel"], ["services", "servicesPanel"], ["summary", "summaryPanel"]].find(([, id]) => { const panel = document.getElementById(id); return panel && !panel.hidden; })?.[0] || null,
          selectedModule: document.querySelector('#moduleList .module-card.is-selected [data-select-entity]')?.dataset.selectEntity || null,
          firstModuleControl: describe(document.querySelector('#moduleList [data-module-toggle]')),
          detailClose: describe(document.querySelector('#moduleDetail [data-close-module-detail]'))
        };
      });
      const localFixture = process.env.CI_EXPECT_PUBLISHED_V5 === "1" && !process.env.PLAYWRIGHT_AUTH_STATE_FILE
        && ["127.0.0.1", "localhost", "[::1]"].includes(new URL(keyboardDiagnosticPage.url()).hostname);
      if (localFixture && process.env.M2D_CAPTURE_REVIEW === "1") {
        fs.mkdirSync(output, { recursive: true });
        await keyboardDiagnosticPage.screenshot({ path: path.join(output, "failure-local-fixture.png"), timeout: 5000, mask: [sensitiveFields(keyboardDiagnosticPage)] });
        report.screenshot = "failure-local-fixture.png";
      }
    }
  } catch { report.capture = "unavailable"; }
  try {
    fs.mkdirSync(output, { recursive: true });
    fs.writeFileSync(path.join(output, 'failure-diagnostics.json'), JSON.stringify(report, null, 2));
  } catch (captureError) { console.error("Keyboard diagnostic could not be saved:", captureError.name); }
}

(async () => {
  const output = process.argv[2] || '/tmp/keyboard-browser';
  fs.mkdirSync(output, {recursive: true});
  const targetUrl = requireConfiguratorTarget(process.env.KEYBOARD_BROWSER_URL, 'KEYBOARD_BROWSER_URL');
  const browser = keyboardDiagnosticBrowser = await chromium.launch({headless: true});
  const captureReview = createVisualReview(browser, output, process.env.M2D_CAPTURE_REVIEW === "1",
    ["127.0.0.1", "localhost", "[::1]"].includes(new URL(targetUrl).hostname) ? "local target" : "explicit remote target");
  const page = keyboardDiagnosticPage = await browser.newPage({storageState: process.env.PLAYWRIGHT_AUTH_STATE_FILE || undefined, viewport: {width: 1366, height: 900}});
  const errors = keyboardDiagnosticErrors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

  let lastError;
  for (let attempt = 0; attempt < 18; attempt += 1) {
    try {
      const response = await page.goto(targetUrl, {waitUntil: 'domcontentloaded', timeout: 15000});
      assertConfiguratorResponse(page.url(), response?.status());
      await page.waitForFunction(() => window.CASA_KEYBOARD_SHORTCUTS?.discoverStageSections && window.CASA_KEYBOARD_SHORTCUTS?.navigationInvariantErrors && window.CASA_NORMALIZED_FLOW?.stages?.length && document.querySelectorAll('#moduleList [data-select-entity]').length > 1, null, {timeout: 5000});
      lastError = null;
      break;
    } catch (error) {
      if (isPreflightError(error)) throw error;
      lastError = error;
      await page.waitForTimeout(3000);
    }
  }
  if (lastError) throw lastError;
  // Authenticated preview: the legacy UI initializes before the async V5
  // published configuration is applied. Start interactions only after commit.
  await requirePublishedV5(page, process.env.CI_EXPECT_PUBLISHED_V5 === "1");

  const selectedNumber = () => page.evaluate(() => {
    const card = document.querySelector('#moduleList .module-card.is-selected');
    return card ? Number.parseInt(card.querySelector('.module-number')?.textContent || '', 10) : null;
  });
  const currentStage = () => page.evaluate(() => document.querySelector('.flow-nav [data-step][aria-current="step"]')?.dataset.step || null);
  const activeSection = () => page.evaluate(() => {
    const element = document.querySelector('[data-keyboard-active-section="true"]');
    return element?.dataset.keyboardSection || null;
  });
  const sectionSnapshot = () => page.evaluate(() => window.CASA_KEYBOARD_SHORTCUTS.discoverStageSections().map(section => ({
    id: section.id,
    keyboardSection: section.element.dataset.keyboardSection || null,
    behavior: section.behavior,
    itemCount: section.items.length,
    modeledItemIds: [...section.itemIds],
    itemIds: section.items.map(item => item.id || item.dataset.handleId || item.dataset.finishId || item.dataset.stonePackageId || item.dataset.globalServiceId || item.tagName)
  })));
  const modeledSectionIds = stageId => page.evaluate((id) => {
    const stage = window.CASA_NORMALIZED_FLOW.stages.find(entry => entry.id === id);
    return stage ? stage.groups.flatMap(group => group.sections).filter(section => section.keyboard).map(section => section.id) : [];
  }, stageId);
  const navigationErrors = () => page.evaluate(() => window.CASA_KEYBOARD_SHORTCUTS.navigationInvariantErrors());
  const sectionDockGeometry = (sectionId) => page.evaluate((id) => {
    const element = document.querySelector(`[data-keyboard-section="${id}"]`);
    const dock = document.querySelector('.flow-actions[data-bottom-dock-enabled="true"]');
    const scroller = window.CASA_KEYBOARD_SHORTCUTS.scrollContainerFor(element);
    const rect = element.getBoundingClientRect();
    const focused = element.contains(document.activeElement) ? document.activeElement : null;
    const focusRect = focused?.getBoundingClientRect() || null;
    const bounds = scroller?.getBoundingClientRect() || { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth };
    const dockRect = dock.getBoundingClientRect();
    const navRect = document.querySelector('.flow-nav')?.getBoundingClientRect();
    const usableTop = navRect ? Math.max(bounds.top + 12, navRect.bottom + 12) : bounds.top + 12;
    const usableBottom = Math.min(bounds.bottom - 16, dockRect.top - 12);
    return {
      profile: document.documentElement.dataset.layoutProfile,
      scrollerClass: scroller?.className || null,
      top: rect.top,
      bottom: rect.bottom,
      usableTop,
      usableBottom,
      dockTop: dockRect.top,
      sectionFits: rect.height <= usableBottom - usableTop,
      fullyAboveDock: rect.bottom <= usableBottom + 2,
      focusedTag: focused?.tagName || null,
      focusedTop: focusRect?.top ?? null,
      focusedBottom: focusRect?.bottom ?? null,
      focusVisible: Boolean(focusRect && focusRect.top >= usableTop - 2 && focusRect.bottom <= usableBottom + 2)
    };
  }, sectionId);
  const moveToSection = async (id) => {
    for (let index = 0; index < 12; index += 1) {
      if (await activeSection() === id) return;
      await page.keyboard.press('ArrowDown');
    }
    throw new Error(`keyboard section not reached: ${id}; active=${await activeSection()}`);
  };
  const pressedId = selector => page.evaluate((css) => {
    const selected = Array.from(document.querySelectorAll(css)).find(item => item.getAttribute('aria-pressed') === 'true');
    return selected?.dataset.finishId || selected?.dataset.handleId || selected?.dataset.stonePackageId || selected?.id || null;
  }, selector);
  const serviceChecked = descriptor => page.evaluate(({id, serviceId}) => {
    const control = id ? document.getElementById(id) : document.querySelector(`[data-global-service-id="${serviceId}"]`);
    return control?.checked ?? null;
  }, descriptor);

  // Exercise a failed scene in a separate page so the normal keyboard flow stays intact.
  const focusPage = await browser.newPage({storageState: process.env.PLAYWRIGHT_AUTH_STATE_FILE || undefined, viewport: {width: 1366, height: 900}});
  try {
    for (const fromHotspot of [true, false]) {
      const response = await focusPage.goto(targetUrl, {waitUntil: 'domcontentloaded'});
      assertConfiguratorResponse(focusPage.url(), response?.status());
      await requirePublishedV5(focusPage, process.env.CI_EXPECT_PUBLISHED_V5 === "1");
      const hotspot = focusPage.locator('#sceneHotspots button:visible').first();
      await hotspot.waitFor({state: 'visible'});
      const target = fromHotspot ? hotspot : focusPage.locator('#moduleList [data-select-entity]').first();
      await target.focus();
      await focusPage.locator('#sceneBase').dispatchEvent('error');
      assert.equal(await focusPage.locator('#sceneImageFallback').isVisible(), true);
      assert.equal(await hotspot.count(), 0, 'hidden hotspots leave the visible keyboard surface');
      assert.equal(await focusPage.evaluate(() => document.activeElement.id === 'viewer'), fromHotspot,
        'only focus inside the failed scene moves to its fallback');
      if (!fromHotspot) assert.equal(await target.evaluate(node => document.activeElement === node), true);
    }
  } finally { await focusPage.close(); }

  // Modules own their unmodified arrows, space and numeric shortcuts.
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.body.classList.contains('has-module-detail'));
  assert.equal(await selectedNumber(), 1, 'ArrowRight with no current module opens module 01');
  const sceneFirst = page.locator('#sceneHotspots [data-select-scene-entity="module-01"]');
  assert.equal(await sceneFirst.getAttribute('aria-pressed'), 'true', 'Configurator scene reflects the keyboard selection');
  assert.equal(await sceneFirst.isDisabled(), false, 'visible Configurator hotspot remains enabled');
  assert.equal(await sceneFirst.getAttribute('tabindex'), '0', 'visible Configurator hotspot is keyboard reachable');

  // A selected hotspot still needs a distinct keyboard focus indicator over the photo.
  const previousFocus = await page.evaluateHandle(() => document.activeElement);
  const originalTheme = await page.evaluate(() => document.documentElement.dataset.theme);
  try {
    await sceneFirst.focus();
    for (const theme of ['light', 'dark']) {
      await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
      const focus = await sceneFirst.evaluate(element => {
        const style = getComputedStyle(element);
        return { visible: element.matches(':focus-visible'), outline: style.outlineStyle,
          width: parseFloat(style.outlineWidth), shadow: style.boxShadow,
          layer: Number(getComputedStyle(element.parentElement).zIndex) };
      });
      assert.equal(focus.visible, true, theme + ' hotspot has keyboard focus');
      assert.equal(focus.outline, 'solid', theme + ' hotspot has a focus outline');
      assert.ok(focus.width >= 3 && focus.shadow !== 'none' && focus.layer >= 901,
        theme + ' focus is separated from the photo and above the selection frame');
    }
  } finally {
    await page.evaluate(value => { document.documentElement.dataset.theme = value; }, originalTheme);
    await previousFocus.evaluate(element => element?.focus({ preventScroll: true }));
    await previousFocus.dispose();
  }

  await page.keyboard.press('ArrowRight');
  assert.equal(await selectedNumber(), 2, 'ArrowRight advances to the next module');
  assert.equal(await sceneFirst.getAttribute('aria-pressed'), 'false', 'previous Configurator hotspot is unselected');
  assert.equal(await page.locator('#sceneHotspots [data-select-scene-entity="module-02"]').getAttribute('aria-pressed'), 'true',
    'next Configurator hotspot reflects the keyboard selection');

  await page.keyboard.press('ArrowLeft');
  assert.equal(await selectedNumber(), 1, 'ArrowLeft returns to the previous module');

  // Exercise the document shortcut outside a focused interactive control.
  await page.waitForFunction(() => document.activeElement?.matches('[data-close-module-detail]'));
  await page.evaluate(() => document.activeElement?.blur());
  const initialChecked = await page.locator('#moduleList .module-card.is-selected [data-module-toggle]').isChecked();
  await page.keyboard.press('Space');
  assert.equal(await page.locator('#moduleList .module-card.is-selected [data-module-toggle]').isChecked(), !initialChecked, 'Space toggles the current module');
  await page.keyboard.press('Space');
  assert.equal(await page.locator('#moduleList .module-card.is-selected [data-module-toggle]').isChecked(), initialChecked, 'Space toggles the current module back');

  // A focused editor owns Escape, even when module details are open.
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.id = 'keyboardEscapeFixture';
    document.querySelector('#moduleDetail').append(input);
    input.focus();
  });
  try {
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.body.classList.contains('has-module-detail')), true,
      'Escape in an editor must not close module details');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'keyboardEscapeFixture',
      'Escape preserves the editor focus');
  } finally {
    await page.evaluate(() => document.getElementById('keyboardEscapeFixture')?.remove());
  }

  // The private navigation menu owns Escape before the underlying detail.
  const menuToggle = page.locator('[data-private-menu-toggle]');
  await menuToggle.click();
  assert.equal(await menuToggle.getAttribute('aria-expanded'), 'true');
  await page.keyboard.press('Escape');
  assert.equal(await menuToggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.evaluate(() => document.body.classList.contains('has-module-detail')), true,
    'closing the menu must preserve module details');

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.body.classList.contains('has-module-detail'));
  assert.equal(await selectedNumber(), null, 'Escape closes module details');

  const firstModuleToggle = page.locator('#moduleList .module-card').first().locator('[data-module-toggle]');
  const firstModuleInspect = page.locator('#moduleList .module-card').first().locator('[data-select-entity]');
  assert.equal(await firstModuleToggle.isEnabled(), true,
    'the local V5 fixture exposes the first module checkbox as enabled');
  await firstModuleToggle.focus();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const focusPreTabDiagnostic = await page.evaluate(() => {
    const target = document.querySelector('#moduleList .module-card [data-module-toggle]');
    const active = document.activeElement;
    const describe = element => element instanceof HTMLElement ? {
      tag: element.tagName.toLowerCase(),
      id: element.id || null,
      className: typeof element.className === 'string' ? element.className : null,
      role: element.getAttribute('role'),
      ariaLabel: element.getAttribute('aria-label'),
      disabled: 'disabled' in element ? element.disabled : null,
      tabIndex: element.tabIndex
    } : null;
    const firstCard = document.querySelector('#moduleList .module-card');
    return {
      url: location.href,
      documentHasFocus: document.hasFocus(),
      visibilityState: document.visibilityState,
      activeElement: describe(active),
      targetFocused: active === target,
      target: target ? {
        ...describe(target),
        checked: target.checked,
        rect: (() => {
          const rect = target.getBoundingClientRect();
          return {x: rect.x, y: rect.y, width: rect.width, height: rect.height};
        })()
      } : null,
      viewport: {width: innerWidth, height: innerHeight, devicePixelRatio},
      configuratorState: {
        layoutProfile: document.documentElement.dataset.layoutProfile || null,
        activeStage: document.querySelector('.flow-nav [data-step][aria-current="step"]')?.dataset.step || null,
        selectedModule: document.querySelector('#moduleList .module-card.is-selected .module-number')?.textContent?.trim() || null,
        moduleCount: document.querySelectorAll('#moduleList .module-card').length
      },
      firstModuleCardHtml: firstCard?.outerHTML.slice(0, 1600) || null
    };
  });
  assert.equal(focusPreTabDiagnostic.targetFocused, true,
    `keyboard test starts with focus on the first module inclusion checkbox; pre-Tab diagnostic=${JSON.stringify(focusPreTabDiagnostic)}`);
  await page.keyboard.press('Tab');
  const focusAfterTab = await page.evaluate(() => {
    const element = document.activeElement;
    return element instanceof HTMLElement
      ? `${element.tagName.toLowerCase()}#${element.id}[${element.getAttribute('aria-label') || ''}]`
      : null;
  });
  assert.equal(await firstModuleInspect.evaluate((element) => element === document.activeElement), true,
    `Tab moves from inclusion checkbox to the sibling module inspection body (active element: ${focusAfterTab})`);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.body.classList.contains('has-module-detail'));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.body.classList.contains('has-module-detail'));
  // The detail exit state and focus restoration can settle in different
  // tasks. Wait for the actual expected focus instead of sampling too early.
  await page.waitForFunction(() => document.querySelector('#moduleList .module-card [data-select-entity]') === document.activeElement,
    null, {timeout:5000});
  assert.equal(await firstModuleInspect.evaluate((element) => element === document.activeElement), true,
    'closing detail restores focus to the module inspection body that opened it');

  await page.keyboard.press('3');
  assert.equal(await selectedNumber(), 3, 'single digit belongs to the Modules stage');

  await page.setViewportSize({width: 1050, height: 650});
  await page.waitForTimeout(80);
  await page.locator('#moduleList .module-card.is-selected [data-module-toggle]').focus();
  const moduleScrollBefore = await page.evaluate(() => {
    const pane = document.querySelector('[data-stage-pane="list"]');
    window.scrollTo(0, Math.min(160, Math.max(0, document.documentElement.scrollHeight - innerHeight)));
    pane.scrollTop = 0;
    return {windowY: window.scrollY, paneTop: pane.scrollTop, paneMax: Math.max(0, pane.scrollHeight - pane.clientHeight)};
  });
  assert.ok(moduleScrollBefore.paneMax > 0, 'stacked Modules list exposes an independent vertical scroller');
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction((before) => document.querySelector('[data-stage-pane="list"]').scrollTop > before, moduleScrollBefore.paneTop, {timeout:5000});
  const moduleScrollAfterDown = await page.evaluate(() => ({
    windowY: window.scrollY,
    paneTop: document.querySelector('[data-stage-pane="list"]').scrollTop
  }));
  assert.ok(Math.abs(moduleScrollAfterDown.windowY - moduleScrollBefore.windowY) < 2, 'ArrowDown in Modules does not scroll the window');
  assert.ok(moduleScrollAfterDown.paneTop > moduleScrollBefore.paneTop, 'ArrowDown scrolls the focused Modules column instead');
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction((before) => document.querySelector('[data-stage-pane="list"]').scrollTop < before, moduleScrollAfterDown.paneTop, {timeout:5000});
  const moduleScrollAfterUp = await page.evaluate(() => ({
    windowY: window.scrollY,
    paneTop: document.querySelector('[data-stage-pane="list"]').scrollTop
  }));
  assert.ok(Math.abs(moduleScrollAfterUp.windowY - moduleScrollBefore.windowY) < 2, 'ArrowUp in Modules does not scroll the window');
  assert.ok(moduleScrollAfterUp.paneTop < moduleScrollAfterDown.paneTop, 'ArrowUp reverses the focused Modules column scroll');
  await page.setViewportSize({width: 1366, height: 900});
  await page.waitForTimeout(80);

  // Ctrl shortcuts are global and move between stages.
  assert.equal(await currentStage(), 'modules');
  await page.keyboard.press('Control+ArrowRight');
  await page.waitForFunction(() => document.querySelector('.flow-nav [data-step][aria-current="step"]')?.dataset.step === 'finishes');
  assert.equal(await currentStage(), 'finishes', 'Ctrl+ArrowRight advances one stage');
  await page.waitForTimeout(450);
  const finishStageGeometry = await page.evaluate(() => {
    const nav = document.querySelector('.flow-nav').getBoundingClientRect();
    const panel = document.getElementById('frontFinishPanel').getBoundingClientRect();
    const heading = document.getElementById('frontFinishHeading');
    return {
      panelTop: panel.top,
      expectedTop: nav.bottom + 12,
      headingOutline: getComputedStyle(heading).outlineStyle
    };
  });
  assert.ok(Math.abs(finishStageGeometry.panelTop - finishStageGeometry.expectedTop) < 36, 'stage entry establishes a predictable top context below the sticky step rail');
  assert.equal(finishStageGeometry.headingOutline, 'none', 'programmatic stage heading focus does not look like an option selection');

  // A Ctrl chord must not arm the fallback numeric buffer. Plain digits still belong to the active stage.
  const selectedBeforeForeignDigit = await selectedNumber();
  await page.keyboard.press('4');
  await page.waitForTimeout(650);
  assert.equal(await currentStage(), 'finishes', 'unmodified digits do not leave non-module stages after a Ctrl chord');
  assert.equal(await selectedNumber(), selectedBeforeForeignDigit, 'unmodified digits outside Modules do not change the selected module');
  await page.keyboard.press('Escape');
  assert.equal(await currentStage(), 'finishes', 'Escape remains local to visible module details');
  assert.equal(await selectedNumber(), selectedBeforeForeignDigit, 'Escape outside Modules preserves the latent module selection');

  // Finishes expose explicit semantic sections; layout does not define ownership.
  const finishSections = await sectionSnapshot();
  assert.ok(finishSections.some(section => section.id === 'section:fronts' && section.behavior === 'selection'), 'front finishes expose a selection section');
  assert.ok(finishSections.some(section => section.id === 'section:handles' && section.behavior === 'selection'), 'handles expose a selection section');
  assert.ok(finishSections.some(section => section.id === 'section:stone-packages' && section.behavior === 'selection'), 'stone packages expose a selection section');
  assert.ok(finishSections.some(section => section.id === 'section:stone-skirting' && section.behavior === 'toggle'), 'stone skirting exposes a toggle section');
  const finishModelOrder = await modeledSectionIds('finishes');
  assert.deepEqual(finishSections.map(section => section.keyboardSection), finishModelOrder, 'rendered finish navigation follows normalized flow order');
  assert.deepEqual(await navigationErrors(), [], 'finish renderer satisfies normalized flow invariants');

  await page.evaluate(() => {
    const fronts = document.querySelector('[data-keyboard-section="fronts"]');
    const handles = document.querySelector('[data-keyboard-section="handles"]');
    handles.parentElement.insertBefore(handles, fronts);
  });
  const reorderedFinishSections = await sectionSnapshot();
  assert.deepEqual(reorderedFinishSections.map(section => section.keyboardSection), finishModelOrder, 'DOM reorder cannot change semantic section order');
  await page.evaluate(() => {
    const fronts = document.querySelector('[data-keyboard-section="fronts"]');
    const handles = document.querySelector('[data-keyboard-section="handles"]');
    fronts.parentElement.insertBefore(fronts, handles);
    handles.dataset.keyboardBehavior = 'toggle';
  });
  const behaviorOverrideAttempt = await sectionSnapshot();
  assert.equal(behaviorOverrideAttempt.find(section => section.keyboardSection === 'handles').behavior, 'selection', 'DOM behavior hints cannot override the normalized flow model');
  await page.evaluate(() => { document.querySelector('[data-keyboard-section="handles"]').dataset.keyboardBehavior = 'selection'; });

  await page.evaluate(() => { document.querySelector('[data-keyboard-section="fronts"] [data-flow-item-id="fronts-all"]').removeAttribute('data-flow-item-id'); });
  await sectionSnapshot();
  const missingOwnerErrors = await navigationErrors();
  assert.ok(missingOwnerErrors.some(entry => entry.code === 'missing-flow-item' && entry.itemId === 'fronts-all'), 'missing rendered model ownership is surfaced as an invariant error');
  await page.evaluate(() => { document.querySelector('[data-keyboard-section="fronts"] [data-configurable-item="fronts-all"]').dataset.flowItemId = 'fronts-all'; });
  await sectionSnapshot();
  assert.deepEqual(await navigationErrors(), [], 'restoring the flow ownership bridge clears invariant errors');

  await page.keyboard.press('ArrowDown');
  assert.equal(await activeSection(), 'fronts', 'ArrowDown enters the first visible finish section');
  const finishBefore = await pressedId('[data-finish-id]');
  await page.keyboard.press('ArrowRight');
  const finishAfter = await pressedId('[data-finish-id]');
  assert.notEqual(finishAfter, finishBefore, 'ArrowRight selects the next item in a selection section');

  await page.keyboard.press('ArrowDown');
  assert.equal(await activeSection(), 'handles', 'one ArrowDown from Frentes selects Puxadores as the next modeled section');
  await page.keyboard.press('ArrowUp');
  assert.equal(await activeSection(), 'fronts', 'one ArrowUp from Puxadores returns to Frentes');

  const handleOrder = await page.locator('[data-handle-id]').evaluateAll(items => items.map(item => item.dataset.handleId));
  assert.ok(handleOrder.length >= 3, 'handle grid exposes enough options to cross a visual row boundary');
  await page.locator(`[data-handle-id="${handleOrder[0]}"]`).click();
  await page.waitForFunction(() =>
    document.querySelector('[data-keyboard-section="handles"]')?.dataset.keyboardActiveSection === "true"
  );
  assert.equal(await activeSection(), 'handles', 'Puxadores remains active after the handle controls redraw');
  await page.waitForFunction(handleId => document.activeElement?.dataset?.handleId === handleId, handleOrder[0]);
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.handleId || null), handleOrder[0], 'selected handle regains focus after redraw');
  const finishesStep = page.locator('.flow-nav [data-step="finishes"]');
  await finishesStep.focus();
  await page.locator(`[data-handle-id="${handleOrder[1]}"]`).evaluate(button => button.click());
  await page.waitForFunction(handleId =>
    document.querySelector('[data-handle-id].is-selected')?.dataset.handleId === handleId
  , handleOrder[1]);
  assert.equal(
    await page.evaluate(() => document.activeElement?.matches('.flow-nav [data-step="finishes"]')),
    true,
    'programmatic handle selection must not steal focus from an unrelated control'
  );
  await moveToSection('handles');
  assert.equal(await activeSection(), 'handles', 'Puxadores is a first-class keyboard section');
  await page.keyboard.press('ArrowRight');
  assert.equal(await pressedId('[data-handle-id]'), handleOrder[1], 'first horizontal handle move follows canonical data order');
  await page.keyboard.press('ArrowRight');
  assert.equal(await pressedId('[data-handle-id]'), handleOrder[2], 'handle traversal crosses the two-column row boundary in row-major order');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await pressedId('[data-handle-id]'), handleOrder[1], 'Left is the inverse row-major handle traversal');

  // A subsequent navigation must not be undone by a delayed focus callback.
  await page.evaluate(() => {
    const handle = document.querySelector('[data-handle-id]');
    handle.focus();
    handle.click();
    window.CASA_KEYBOARD_SHORTCUTS.activateSection('section:stone-packages', null, true);
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await activeSection(), 'stone-packages', 'handle redraw cannot reclaim focus from the next section');

  await moveToSection('stone-packages');
  const stoneBefore = await pressedId('[data-stone-package-id]');
  await page.keyboard.press('ArrowRight');
  const stoneAfter = await pressedId('[data-stone-package-id]');
  assert.notEqual(stoneAfter, stoneBefore, 'horizontal navigation changes stone inside the stone section');

  await moveToSection('stone-skirting');
  const skirtingBefore = await page.locator('#stoneSkirtingToggle').isChecked();
  await page.keyboard.press('Space');
  assert.equal(await page.locator('#stoneSkirtingToggle').isChecked(), !skirtingBefore, 'Space toggles a binary section');
  await page.keyboard.press('Space');
  assert.equal(await page.locator('#stoneSkirtingToggle').isChecked(), skirtingBefore, 'Space restores the binary section');
  await page.keyboard.press('ArrowUp');
  assert.equal(await activeSection(), 'stone-packages', 'ArrowUp returns to the previous section');

  // Services own two explicit peer sections instead of inferring semantics from the panel DOM.
  await page.keyboard.press('Control+ArrowRight');
  await page.waitForFunction(() => document.querySelector('.flow-nav [data-step][aria-current="step"]')?.dataset.step === 'services');
  const serviceSections = await sectionSnapshot();
  assert.ok(serviceSections.some(section => section.id === 'section:lighting' && section.behavior === 'toggle'), 'lighting is an explicit toggle section');
  assert.ok(serviceSections.some(section => section.id === 'section:additional-services' && section.behavior === 'toggle'), 'additional services are an explicit toggle section');
  assert.equal(serviceSections.some(section => section.itemIds.includes('servicesHeading')), false, 'the stage heading is never discovered as a section item');
  const serviceModelOrder = await modeledSectionIds('services');
  assert.deepEqual(serviceSections.map(section => section.keyboardSection), serviceModelOrder, 'rendered service navigation follows normalized flow order');
  assert.deepEqual(serviceSections.find(section => section.keyboardSection === 'lighting').modeledItemIds, ['lighting-08'], 'lighting section ownership comes from normalized flow');
  assert.deepEqual(serviceSections.find(section => section.keyboardSection === 'additional-services').modeledItemIds, ['move-stone', 'tempered-glass'], 'additional-service membership comes from normalized flow');
  assert.deepEqual(await navigationErrors(), [], 'services renderer satisfies normalized flow invariants');

  const serviceCardContract = await page.evaluate(() => {
    const lighting = document.getElementById('lightingToggle');
    const additional = document.querySelector('[data-global-service-id]');
    const lightingStyle = getComputedStyle(lighting);
    const additionalStyle = getComputedStyle(additional);
    return {
      lightingCard: lighting.closest('.service-check')?.classList.contains('service-check') || false,
      additionalCard: additional?.closest('.service-check')?.classList.contains('service-check') || false,
      lightingWidth: lightingStyle.width,
      lightingHeight: lightingStyle.height,
      additionalWidth: additionalStyle.width,
      additionalHeight: additionalStyle.height
    };
  });
  assert.equal(serviceCardContract.lightingCard, true, 'lighting uses the shared service card contract');
  assert.equal(serviceCardContract.additionalCard, true, 'additional services use the shared service card contract');
  assert.equal(serviceCardContract.lightingWidth, serviceCardContract.additionalWidth, 'service checkboxes share one width');
  assert.equal(serviceCardContract.lightingHeight, serviceCardContract.additionalHeight, 'service checkboxes share one height');

  const sectionShellContract = await page.evaluate(() => {
    const fronts = getComputedStyle(document.querySelector('[data-keyboard-section="fronts"]'));
    const handles = getComputedStyle(document.querySelector('[data-keyboard-section="handles"]'));
    const lighting = getComputedStyle(document.querySelector('[data-keyboard-section="lighting"]'));
    return {
      fronts: { padding: fronts.paddingTop, borderRadius: fronts.borderTopLeftRadius, borderWidth: fronts.borderTopWidth },
      handles: { padding: handles.paddingTop, borderRadius: handles.borderTopLeftRadius, borderWidth: handles.borderTopWidth },
      lighting: { padding: lighting.paddingTop, borderRadius: lighting.borderTopLeftRadius, borderWidth: lighting.borderTopWidth }
    };
  });
  assert.deepEqual(sectionShellContract.fronts, sectionShellContract.lighting, 'front finishes use the same section shell geometry as Services');
  assert.deepEqual(sectionShellContract.handles, sectionShellContract.lighting, 'Puxadores uses the same section shell geometry as Services');

  await page.keyboard.press('ArrowDown');
  assert.equal(await activeSection(), 'lighting', 'first service section is lighting');
  const focusedService = await page.evaluate(() => ({
    tag: document.activeElement?.tagName,
    type: document.activeElement?.type || null,
    id: document.activeElement?.id || null,
    serviceId: document.activeElement?.dataset?.globalServiceId || null,
    checked: document.activeElement?.checked ?? null,
    disabled: document.activeElement?.disabled ?? null
  }));
  assert.equal(focusedService.tag, 'INPUT', 'section navigation focuses the actionable service control');
  assert.equal(focusedService.type, 'checkbox', 'service item is represented as a binary control');
  assert.equal(focusedService.disabled, false, 'disabled controls are omitted from keyboard navigation');
  await page.keyboard.press('Space');
  assert.equal(await serviceChecked(focusedService), !focusedService.checked, 'Space toggles the focused service item across redraws');
  await page.keyboard.press('Space');
  assert.equal(await serviceChecked(focusedService), focusedService.checked, 'Space can restore the focused service item across redraws');

  // Reproduce the reported friction: the final section already fits, but is visually stranded
  // above the viewport end. Section navigation must still establish an intentional end position.
  const beforeLastSection = await page.evaluate(() => {
    const element = document.querySelector('[data-keyboard-section="additional-services"]');
    const scroller = document.querySelector('.controls');
    const bounds = scroller.getBoundingClientRect();
    const dockTop = document.querySelector('.flow-actions[data-bottom-dock-enabled="true"]').getBoundingClientRect().top;
    const rect = element.getBoundingClientRect();
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const viewportBottom = Math.min(bounds.bottom - 16, dockTop - 12);
    const targetBottom = viewportBottom - 124;
    scroller.scrollTop = Math.max(0, Math.min(maxScroll, scroller.scrollTop + rect.bottom - targetBottom));
    const positioned = element.getBoundingClientRect();
    const navBottom = document.querySelector('.flow-nav').getBoundingClientRect().bottom;
    return {
      top: positioned.top,
      bottom: positioned.bottom,
      viewportTop: navBottom + 12,
      viewportBottom,
      fullyVisible: positioned.top >= navBottom + 12 && positioned.bottom <= viewportBottom
    };
  });
  assert.equal(beforeLastSection.fullyVisible, true, 'test setup keeps the final service section fully visible before section navigation');

  await page.keyboard.press('ArrowDown');
  assert.equal(await activeSection(), 'additional-services', 'ArrowDown moves the active section marker to additional services');
  await page.waitForTimeout(450);
  const lastSectionGeometry = await page.evaluate(() => {
    const element = document.querySelector('[data-keyboard-section="additional-services"]');
    const scroller = document.querySelector('.controls');
    const rect = element.getBoundingClientRect();
    const bounds = scroller.getBoundingClientRect();
    const dockTop = document.querySelector('.flow-actions[data-bottom-dock-enabled="true"]').getBoundingClientRect().top;
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const usableBottom = Math.min(bounds.bottom - 16, dockTop - 12);
    return {
      bottomGap: usableBottom - rect.bottom,
      aboveDock: rect.bottom <= usableBottom + 2,
      atDocumentEnd: Math.abs(scroller.scrollTop - maxScroll) < 3
    };
  });
  assert.equal(lastSectionGeometry.aboveDock, true, 'last-section navigation keeps the final section above the persistent dock');
  assert.ok(Math.abs(lastSectionGeometry.bottomGap) < 42 || lastSectionGeometry.atDocumentEnd, 'last-section navigation aligns with the dock-aware usable viewport end');

  const focusedAdditionalService = await page.evaluate(() => ({
    id: document.activeElement?.id || null,
    serviceId: document.activeElement?.dataset?.globalServiceId || null,
    checked: document.activeElement?.checked ?? null,
    disabled: document.activeElement?.disabled ?? null
  }));
  assert.equal(focusedAdditionalService.disabled, false, 'additional service navigation lands on an enabled control');
  await page.keyboard.press('Space');
  assert.equal(await serviceChecked(focusedAdditionalService), !focusedAdditionalService.checked, 'Space toggles an additional service');
  await page.keyboard.press('Space');
  assert.equal(await serviceChecked(focusedAdditionalService), focusedAdditionalService.checked, 'Space restores an additional service');

  await page.keyboard.press('ArrowUp');
  assert.equal(await activeSection(), 'lighting', 'ArrowUp restores the previous explicit service section');
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.evaluate(() => {
    const element = document.querySelector('[data-keyboard-section="additional-services"]');
    const scroller = document.querySelector('.controls');
    const bounds = scroller.getBoundingClientRect();
    const dockTop = document.querySelector('.flow-actions[data-bottom-dock-enabled="true"]').getBoundingClientRect().top;
    const rect = element.getBoundingClientRect();
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const targetBottom = Math.min(bounds.bottom - 16, dockTop - 12) - 124;
    scroller.scrollTop = Math.max(0, Math.min(maxScroll, scroller.scrollTop + rect.bottom - targetBottom));
  });
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(30);
  const reducedMotionGeometry = await page.evaluate(() => {
    const element = document.querySelector('[data-keyboard-section="additional-services"]');
    const scroller = document.querySelector('.controls');
    const rect = element.getBoundingClientRect();
    const bounds = scroller.getBoundingClientRect();
    const dockTop = document.querySelector('.flow-actions[data-bottom-dock-enabled="true"]').getBoundingClientRect().top;
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const usableBottom = Math.min(bounds.bottom - 16, dockTop - 12);
    return {
      bottomGap: usableBottom - rect.bottom,
      aboveDock: rect.bottom <= usableBottom + 2,
      atDocumentEnd: Math.abs(scroller.scrollTop - maxScroll) < 3
    };
  });
  assert.equal(reducedMotionGeometry.aboveDock, true, 'reduced-motion section navigation stays above the dock');
  assert.ok(Math.abs(reducedMotionGeometry.bottomGap) < 42 || reducedMotionGeometry.atDocumentEnd, 'reduced motion reaches the same dock-aware final section geometry without relying on animation');
  await page.emulateMedia({reducedMotion: 'no-preference'});

  await page.setViewportSize({width: 1050, height: 900});
  await page.waitForFunction(() => document.documentElement.dataset.layoutProfile === 'stacked');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(450);
  const stackedServiceGeometry = await sectionDockGeometry('additional-services');
  assert.equal(stackedServiceGeometry.scrollerClass, null, 'stacked Services keep window/document scrolling');
  assert.equal(stackedServiceGeometry.focusVisible, true, 'stacked keyboard target stays inside the dock-aware usable viewport');

  await page.setViewportSize({width: 390, height: 844});
  await page.waitForFunction(() => document.documentElement.dataset.layoutProfile === 'compact');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(450);
  const compactServiceGeometry = await sectionDockGeometry('additional-services');
  assert.equal(compactServiceGeometry.scrollerClass, null, 'compact Services keep window/document scrolling');
  assert.equal(compactServiceGeometry.focusVisible, true, 'compact keyboard target stays inside the dock-aware usable viewport');

  await page.setViewportSize({width: 1366, height: 900});
  await page.waitForFunction(() => document.documentElement.dataset.layoutProfile === 'side-rail');

  // DOM structure is now a rendering bridge, not semantic authority. A rogue section cannot
  // create new keyboard semantics unless it exists in the normalized flow model.
  await page.keyboard.press('Control+ArrowRight');
  await page.waitForFunction(() => document.querySelector('.flow-nav [data-step][aria-current="step"]')?.dataset.step === 'summary');
  assert.deepEqual(await modeledSectionIds('summary'), [], 'summary has no keyboard-managed section in the normalized flow');
  await page.evaluate(() => {
    const section = document.createElement('div');
    section.dataset.keyboardSection = 'future-summary-action';
    section.dataset.keyboardBehavior = 'action';
    section.dataset.flowItemId = 'summary';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Future action';
    button.addEventListener('click', () => { window.__KEYBOARD_FUTURE_ACTION__ = true; });
    section.append(button);
    document.getElementById('summaryPanel').append(section);
  });
  assert.deepEqual(await sectionSnapshot(), [], 'DOM-only sections do not enter keyboard navigation without normalized-flow ownership');
  assert.deepEqual(await navigationErrors(), [], 'unmodeled DOM sections are ignored rather than changing semantic ownership');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => window.__KEYBOARD_FUTURE_ACTION__ === true), false, 'Enter cannot activate an unmodeled DOM-only section');
  await page.evaluate(() => document.querySelector('[data-keyboard-section="future-summary-action"]')?.remove());

  // A quick Ctrl tap arms the global numeric buffer; this avoids browser-reserved Ctrl+digit
  // combinations while preserving the Ctrl scope of global module access.
  await page.keyboard.down('Control');
  await page.keyboard.up('Control');
  await page.keyboard.press('2');
  await page.waitForFunction(() => document.querySelector('.flow-nav [data-step][aria-current="step"]')?.dataset.step === 'modules' && document.querySelector('#moduleList .module-card.is-selected .module-number')?.textContent.trim() === '02');
  assert.equal(await selectedNumber(), 2, 'Ctrl numeric access is global and returns to Modules');

  // Future 10+ module furniture: keep Ctrl held while entering the complete module number.
  const multiDigit = await page.evaluate(async () => {
    const list = document.getElementById('moduleList');
    const fake = document.createElement('article');
    fake.className = 'module-card';
    fake.innerHTML = '<span class="module-number">10</span><button type="button" data-select-entity="module-10-test">Ver</button>';
    let clicked = false;
    fake.querySelector('button').addEventListener('click', () => { clicked = true; });
    list.append(fake);
    document.dispatchEvent(new KeyboardEvent('keydown', {key: '1', ctrlKey: true, bubbles: true, cancelable: true}));
    document.dispatchEvent(new KeyboardEvent('keydown', {key: '0', ctrlKey: true, bubbles: true, cancelable: true}));
    document.dispatchEvent(new KeyboardEvent('keyup', {key: 'Control', bubbles: true, cancelable: true}));
    await new Promise(resolve => setTimeout(resolve, 20));
    fake.remove();
    return clicked;
  });
  assert.equal(multiDigit, true, 'Ctrl digit buffer resolves a two-digit module number');

  assert.deepEqual(errors, [], 'browser console must remain clean');
  await captureReview(page, 'keyboard-stage-navigation.png', 'Keyboard stage navigation and module shortcut');

  const adminPage = await browser.newPage({storageState: process.env.PLAYWRIGHT_AUTH_STATE_FILE || undefined, viewport: {width: 760, height: 760}});
  const adminErrors = [];
  adminPage.on('pageerror', error => adminErrors.push(error.message));
  adminPage.on('console', message => { if (message.type() === 'error') adminErrors.push(message.text()); });
  const adminUrl = new URL('/admin.html', targetUrl).href;
  await adminPage.goto(adminUrl, {waitUntil: 'domcontentloaded'});
  await adminPage.waitForSelector('[data-password-reveal="passwordInput"]');

  const assertRevealRoundTrip = async (inputSelector, buttonSelector, value) => {
    const input = adminPage.locator(inputSelector);
    const button = adminPage.locator(buttonSelector);
    await input.fill(value);
    assert.equal(await input.getAttribute('type'), 'password', 'password field starts concealed');
    assert.equal(await button.getAttribute('aria-pressed'), 'false', 'reveal control starts unpressed');
    await button.focus();
    await adminPage.keyboard.press('Enter');
    assert.equal(await input.getAttribute('type'), 'text', 'Enter reveals the password field');
    assert.equal(await input.inputValue(), value, 'revealing preserves the password value');
    assert.equal(await button.getAttribute('aria-pressed'), 'true', 'reveal control reports the visible state');
    assert.equal(await button.getAttribute('aria-label'), 'Ocultar senha', 'revealed state exposes the hide action');
    await adminPage.keyboard.press('Space');
    assert.equal(await input.getAttribute('type'), 'password', 'Space conceals the password field again');
    assert.equal(await input.inputValue(), value, 'concealing preserves the password value');
    assert.equal(await button.getAttribute('aria-pressed'), 'false', 'reveal control returns to unpressed');
    assert.equal(await button.getAttribute('aria-label'), 'Mostrar senha', 'concealed state exposes the reveal action');
  };

  await assertRevealRoundTrip('#passwordInput', '[data-password-reveal="passwordInput"]', 'senha-login-teste');
  await adminPage.evaluate(() => {
    document.getElementById('loginForm').hidden = true;
    document.getElementById('passwordActionForm').hidden = false;
  });
  await assertRevealRoundTrip('#newPasswordInput', '[data-password-reveal="newPasswordInput"]', 'senha-nova-teste');
  assert.equal(await adminPage.locator('#passwordInput').getAttribute('autocomplete'), 'current-password',
    'login password autocomplete remains unchanged');
  assert.equal(await adminPage.locator('#newPasswordInput').getAttribute('autocomplete'), 'new-password',
    'new password autocomplete remains unchanged');
  assert.equal(await adminPage.locator('#newPasswordInput').getAttribute('minlength'), '8',
    'new password minimum length remains unchanged');

  await captureReview(adminPage, 'admin-password-reveal.png', 'Admin password action: reveal round trip completed');
  assert.deepEqual(adminErrors, [], 'admin password reveal page remains console-clean without authenticating');
  await adminPage.close();

  fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify({
    status: 'PASS',
    targetUrl,
    adminUrl,
    passwordReveal: true,
    finishSections,
    serviceSections
  }, null, 2));
  await browser.close();
})().catch(async error => {
  await saveKeyboardFailure(error);
  console.error(error);
  process.exit(1);
});
