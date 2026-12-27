const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const {createVisualReview} = require('./ci/visual-review.cjs');
const {requireConfiguratorTarget, assertConfiguratorResponse, isPreflightError, requirePublishedV5} = require('./ci/config-target-preflight.cjs');

function parseBrl(text) {
  const normalized = String(text || '').replace(/[^0-9,.-]/g, '').replace(/\./g, '').replace(',', '.');
  const value = Number(normalized);
  if (!Number.isFinite(value)) throw new Error(`invalid BRL value: ${text}`);
  return Math.round(value * 100);
}

(async () => {
  const output = process.argv[2] || '/tmp/summary-pricing-browser';
  fs.mkdirSync(output, { recursive: true });
  const targetUrl = requireConfiguratorTarget(process.env.SUMMARY_PRICING_BROWSER_URL, 'SUMMARY_PRICING_BROWSER_URL');
  const browser = await chromium.launch({ headless: true });
  const captureReview = createVisualReview(browser, output, process.env.M2D_CAPTURE_REVIEW === "1",
    ["127.0.0.1", "localhost", "[::1]"].includes(new URL(targetUrl).hostname) ? "local target" : "explicit remote target");
  const page = await browser.newPage({storageState: process.env.PLAYWRIGHT_AUTH_STATE_FILE || undefined,  viewport: { width: 1366, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

  let lastError;
  for (let attempt = 0; attempt < 18; attempt += 1) {
    try {
      const response = await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
      assertConfiguratorResponse(page.url(), response?.status());
      await page.waitForFunction(() => {
        const debug = window.CASA_EM_MODULOS_DEBUG;
        const value = document.querySelector('#configurationValue strong')?.textContent || '';
        return Boolean(debug?.getState && /R\$/.test(value));
      }, null, { timeout: 6000 });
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

  const compactLabels = await page.locator(".flow-nav .flow-step__label").evaluateAll(labels =>
    Object.fromEntries(labels.map(label => [label.closest("[data-step]")?.dataset.step, label.dataset.compactLabel]))
  );
  assert.equal(compactLabels.modules, "Módulos", "modules keeps its canonical compact stage label");
  assert.equal(compactLabels.finishes, "Acab.", "finishes keeps its canonical compact stage label");
  assert.equal(compactLabels.services, "Serv.", "services keeps its canonical compact stage label");
  assert.equal(compactLabels.summary, "Resumo", "summary keeps its canonical compact stage label");

  const valueText = () => page.locator('#configurationValue strong').textContent();
  const currentTotal = async () => parseBrl(await valueText());
  const waitTotalChange = before => page.waitForFunction(previous => {
    const text = document.querySelector('#configurationValue strong')?.textContent || '';
    return /R\$/.test(text) && text !== previous;
  }, before);
  const go = async stage => {
    await page.locator(`.flow-nav [data-step="${stage}"]`).click();
    await page.waitForFunction(id => document.querySelector(`.flow-nav [data-step="${id}"]`)?.getAttribute('aria-current') === 'step', stage);
  };
  const summarySnapshot = () => page.evaluate(() => ({
    totalText: document.querySelector('#summaryContent .price-state > strong')?.textContent || '',
    rows: Array.from(document.querySelectorAll('#summaryContent .price-state__breakdown > div')).map(row => ({
      label: row.querySelector('dt')?.textContent?.trim() || '',
      amount: row.querySelector('dd strong')?.textContent?.trim() || '',
      detail: row.querySelector('dd small')?.textContent?.trim() || ''
    })),
    modules: Array.from(document.querySelectorAll('#summaryContent .summary-list li')).map(item => item.textContent.trim()),
    note: document.querySelector('#summaryContent .summary-note')?.textContent?.trim() || ''
  }));
  const visibleModuleCount = () => page.evaluate(() => {
    const resolved = window.CASA_EM_MODULOS_DEBUG.getVisibility();
    return window.CASA_EM_MODULOS_DEBUG.scene.entities.filter(entity => entity.kind === 'module' && resolved?.[entity.id]?.visible).length;
  });

  const baselineTotal = await currentTotal();
  assert.ok(baselineTotal > 0, 'published estimate is visible in the persistent value');

  await go('summary');
  await page.waitForFunction(() => /R\$/.test(document.querySelector('#summaryContent .price-state > strong')?.textContent || ''));
  const baselineSummary = await summarySnapshot();
  assert.equal(parseBrl(baselineSummary.totalText), baselineTotal, 'summary total equals persistent composition total');
  assert.equal(baselineSummary.modules.length, await visibleModuleCount(), 'summary lists each visible module exactly once');
  assert.ok(baselineSummary.rows.some(row => row.label === 'Módulos'), 'summary exposes a modules subtotal');
  assert.ok(baselineSummary.note.includes('Pedra e serviços entram uma única vez'), 'summary states global-charge ownership');

  // The skirting service is the cleanest global-charge probe: its entire impact must occur once.
  await go('finishes');
  if (['127.0.0.1', 'localhost'].includes(new URL(targetUrl).hostname)) {
    const handleHelp = await page.locator('#handleHelp').textContent() || '';
    const frontCount = Number(handleHelp.match(/frentes elegíveis:\s*(\d+)/)?.[1]);
    assert.ok(Number.isSafeInteger(frontCount) && frontCount > 0, 'handle help exposes the applicable front count');
    const publishedFrontCount = await page.evaluate(async () => {
      const response = await fetch('/api/buyer-configuration', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error('published buyer configuration unavailable');
      return (await response.json()).pricingRules?.allocation?.handleFrontTotal;
    });
    assert.equal(frontCount, publishedFrontCount, 'handle help matches the published allocation contract');
    const handleDescriptions = await page.locator('#handleOptions [data-handle-id] small').allTextContents();
    const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
    let pricedHandles = 0, unevenHandles = 0;
    for (const description of handleDescriptions) {
      const amounts = description.match(/R\$\s*[\d.]+,\d{2}/g) || [];
      if (!amounts.length) continue;
      const total = parseBrl(amounts[amounts.length - 1]);
      const low = Math.floor(total / frontCount), high = Math.ceil(total / frontCount);
      const shares = [...new Set([low, high])].map(cents => currency.format(cents / 100));
      assert.ok(description.includes(shares.join(' – ') + ' por frente;'), 'handle display shows the exact allocated cent values');
      pricedHandles += 1;
      if (low !== high) unevenHandles += 1;
    }
    assert.ok(pricedHandles > 0, 'the fixture includes priced handle options');
    assert.ok(unevenHandles > 0, 'the local fixture exercises a non-divisible handle total');
  }
  const skirting = page.locator('#stoneSkirtingToggle');
  await skirting.waitFor({ state: 'visible' });
  const initiallyChecked = await skirting.isChecked();
  if (!initiallyChecked) {
    const before = await valueText();
    await skirting.setChecked(true);
    await waitTotalChange(before);
  }
  const totalWithSkirting = await currentTotal();

  await go('summary');
  const withSkirting = await summarySnapshot();
  const skirtingRows = withSkirting.rows.filter(row => row.label === 'Rodapé de pedra');
  assert.equal(skirtingRows.length, 1, 'stone skirting appears exactly once in the global breakdown');
  const skirtingCents = parseBrl(skirtingRows[0].amount);
  assert.ok(skirtingCents > 0, 'stone skirting exposes a positive global charge');
  assert.equal(parseBrl(withSkirting.totalText), totalWithSkirting, 'summary and persistent total remain synchronized with skirting on');

  await go('finishes');
  const beforeSkirtingOff = await valueText();
  await skirting.setChecked(false);
  await waitTotalChange(beforeSkirtingOff);
  const totalWithoutSkirting = await currentTotal();
  assert.equal(totalWithSkirting - totalWithoutSkirting, skirtingCents, 'removing skirting subtracts exactly its single global breakdown row');

  await go('summary');
  const withoutSkirting = await summarySnapshot();
  assert.equal(withoutSkirting.rows.filter(row => row.label === 'Rodapé de pedra').length, 0, 'skirting row disappears when the service is off');
  assert.equal(parseBrl(withoutSkirting.totalText), totalWithoutSkirting, 'summary total follows the skirting toggle');

  // Restore the user-visible state and prove exact round-trip of the total.
  // Navigation can redraw control state; specifying the desired state, rather
  // than blindly toggling, preserves the user intent and original total gate.
  await go('finishes');
  try {
    await skirting.setChecked(true);
  } catch(error) {
    const message=String(error?.message||"");
    const failureKind=/did not change its state|did not change state/i.test(message)?"STATE_NOT_STABLE":
      /not attached|detached/i.test(message)?"DETACHED":
      /intercept|receives pointer events|another element/i.test(message)?"POINTER_INTERCEPT":
      /hidden|not visible|visibility/i.test(message)?"NOT_VISIBLE":
      /Timeout|exceeded/i.test(message)?"TIMEOUT":
      /closed/i.test(message)?"CONTEXT_CLOSED":"OTHER";
    const flags=await page.evaluate(()=>{
      const control=document.getElementById('stoneSkirtingToggle');
      const state=window.CASA_EM_MODULOS_DEBUG?.getState?.();
      return {
        stage:document.querySelector('.flow-nav [aria-current="step"]')?.dataset.step||null,
        exists:Boolean(control),connected:Boolean(control?.isConnected),
        checked:Boolean(control?.checked),disabled:Boolean(control?.disabled),
        stateSelected:Boolean(state?.globalSelections?.serviceIds?.includes('stone-skirting')),
        visible:Boolean(control && control.getBoundingClientRect().width>0 && control.getBoundingClientRect().height>0)
      };
    }).catch(()=>({stage:null,exists:false,connected:false,checked:false,disabled:false,stateSelected:false,visible:false}));
    console.error("CI_SUMMARY_CHECKBOX_DIAGNOSTIC "+JSON.stringify({...flags,failureKind}));
    throw error;
  }
  assert.equal(await skirting.isChecked(), true, 'restoration must leave the skirting control checked');
  try {
    await page.waitForFunction(expected => {
      const text = document.querySelector('#configurationValue strong')?.textContent || '';
      const normalized = text.replace(/[^0-9,.-]/g, '').replace(/\./g, '').replace(',', '.');
      return Math.round(Number(normalized) * 100) === expected;
    }, totalWithSkirting);
  } catch (error) {
    // Preview synthetic pricing only: never log a raw payload, tokens, user data
    // or commercial prices. The original equality assertion remains unchanged.
    const diagnostic = await page.evaluate(expected => {
      const text = document.querySelector('#configurationValue strong')?.textContent || '';
      const normalized = text.replace(/[^0-9,.-]/g, '').replace(/\./g, '').replace(',', '.');
      const current = Math.round(Number(normalized) * 100);
      const toggle = document.querySelector('#stoneSkirtingToggle');
      const state = window.CASA_EM_MODULOS_DEBUG?.getState?.();
      return {
        amountReadable: Number.isFinite(current),
        deltaCents: Number.isFinite(current) ? current - expected : null,
        skirtingChecked: Boolean(toggle?.checked),
        skirtingDisabled: Boolean(toggle?.disabled),
        skirtingConnected: Boolean(toggle?.isConnected),
        currentStage: document.querySelector('.flow-nav [aria-current="step"]')?.getAttribute('data-step')||null,
        stonePackagePresent: Boolean(state?.globalSelections?.stonePackageId)
      };
    }, totalWithSkirting).catch(() => ({probe:"UNAVAILABLE"}));
    console.error("CI_SUMMARY_RESTORE_DIAGNOSTIC " + JSON.stringify(diagnostic));
    throw error;
  }
  assert.equal(await currentTotal(), totalWithSkirting, 'restoring skirting restores the exact prior total');

  // A priced stone package is also global and must appear only once, never once per module.
  const cloud = page.locator('[data-stone-package-id="stone-cloud"]');
  if (await cloud.count() && await cloud.isVisible()) {
    // V5 owns the published material label: the old "Clara mineral" string
    // came from the baked-in catalog and is not guaranteed after projection.
    const publishedCloudLabel = (await cloud.locator('strong').textContent())?.trim();
    assert.ok(publishedCloudLabel, 'stone cloud has a nonempty published option label');
    const publishedCloudDescription = await cloud.locator('small').textContent() || '';
    assert.match(publishedCloudDescription, /R\$/, 'stone cloud is explicitly priced in this test fixture');
    const previousStoneId = await page.evaluate(() => window.CASA_EM_MODULOS_DEBUG.getState().globalSelections?.stonePackageId || null);
    await cloud.click();
    await page.waitForFunction(() => window.CASA_EM_MODULOS_DEBUG.getState().globalSelections?.stonePackageId === 'stone-cloud');
    await go('summary');
    const cloudSummary = await summarySnapshot();
    const pricedCloudRows = cloudSummary.rows.filter(row => row.label === publishedCloudLabel);
    assert.equal(pricedCloudRows.length, 1, 'the selected published stone label appears exactly once in the global breakdown');
    assert.ok(parseBrl(pricedCloudRows[0].amount)>0, 'the selected stone retains a positive global charge');
    assert.equal(parseBrl(cloudSummary.totalText), await currentTotal(), 'stone selection keeps summary and persistent total synchronized');

    if (previousStoneId && previousStoneId !== 'stone-cloud') {
      await go('finishes');
      const previous = page.locator(`[data-stone-package-id="${previousStoneId}"]`);
      if (await previous.count() && await previous.isVisible()) {
        await previous.click();
        await page.waitForFunction(id => window.CASA_EM_MODULOS_DEBUG.getState().globalSelections?.stonePackageId === id, previousStoneId);
      }
    }
  }

  // Restore the original skirting state when production/default administration had it disabled.
  if (!initiallyChecked) {
    await go('finishes');
    await skirting.setChecked(false);
    assert.equal(await skirting.isChecked(), false, 'the original skirting-off state is restored');
  }

  assert.deepEqual(errors, [], 'browser console must remain clean');
  await go('summary');
  await captureReview(page, 'summary-pricing.png', 'Summary after restoring original skirting state');
  const result = {
    status: 'PASS',
    targetUrl,
    baselineTotal,
    totalWithSkirting,
    totalWithoutSkirting,
    skirtingCents,
    baselineSummary
  };
  fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify(result, null, 2));
  await browser.close();
})().catch(error => {
  console.error(error);
  process.exit(1);
});
