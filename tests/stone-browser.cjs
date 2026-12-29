const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const {createVisualReview} = require('./ci/visual-review.cjs');
const {requireConfiguratorTarget, assertConfiguratorResponse, isPreflightError, requirePublishedV5} = require('./ci/config-target-preflight.cjs');

(async () => {
  const output = process.argv[2] || '/tmp/stone-browser';
  fs.mkdirSync(output, {recursive: true});
  const targetUrl = requireConfiguratorTarget(process.env.STONE_BROWSER_URL, 'STONE_BROWSER_URL');
  const mode = ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(targetUrl).hostname) ? 'local-http' : 'hosted';
  const browser = await chromium.launch({headless: true});
  const captureReview = createVisualReview(browser, output, process.env.M2D_CAPTURE_REVIEW === "1", mode);
  const page = await browser.newPage({storageState: process.env.PLAYWRIGHT_AUTH_STATE_FILE || undefined, viewport: {width: 1366, height: 900}});
  const errors = [];
  const configurationMutationRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => {
    const requestUrl = new URL(request.url());
    if (['/api/configuration', '/api/buyer-configuration'].includes(requestUrl.pathname)
      && request.method() !== 'GET') {
      configurationMutationRequests.push({method: request.method(), pathname: requestUrl.pathname});
    }
  });

  async function openCurrentRuntime() {
    let lastError;
    for (let attempt = 0; attempt < 18; attempt += 1) {
      try {
        const response = await page.goto(targetUrl, {waitUntil: 'domcontentloaded', timeout: 15000});
        assertConfiguratorResponse(page.url(), response?.status());
        await page.waitForFunction(() => {
          const defaults = window.CASA_EM_MODULOS_CONFIGURATOR_DEFAULTS;
          const finishes = defaults?.stages?.find(stage => stage.id === 'finishes');
          return Boolean(
            window.CASA_EM_MODULOS_DEBUG &&
            window.CASA_RUNTIME_CONTRACTS?.repairSkirtingStageContract &&
            finishes?.items?.includes('stone-skirting')
          );
        }, null, {timeout: 5000});
        await page.evaluate(() => Promise.all(Array.from(document.images, image => image.decode().catch(() => {}))));
        return;
      } catch (error) {
        if (isPreflightError(error)) throw error;
        lastError = error;
        await page.waitForTimeout(3000);
      }
    }
    throw lastError;
  }

  await openCurrentRuntime();
  await requirePublishedV5(page, process.env.CI_EXPECT_PUBLISHED_V5 === "1");

  if (mode === 'local-http') {
    // Exercise the presentation boundary with an unavailable price without
    // modifying the validated published fixture or writing any configuration.
    const probe = await browser.newPage();
    try {
      await probe.route(/\/core\/pricing\.js(?:\?|$)/, async route => {
        const response = await route.fetch();
        const script = await response.text();
        await route.fulfill({response, body: script + `
          { const core = window.CasaModulesPricing;
            window.CasaModulesPricing = Object.freeze({...core, amountRule(rules, role, id) {
              return role === "globalAdjustment" && id === "stone-existing"
                ? null : core.amountRule(rules, role, id);
            }}); }`});
      });
      await probe.goto(targetUrl, {waitUntil: 'domcontentloaded'});
      await probe.waitForFunction(() => Boolean(window.CASA_EM_MODULOS_DEBUG));
      await requirePublishedV5(probe, true);
      await probe.locator('[data-step="finishes"]').click();
      const description = await probe.locator('[data-stone-package-id="stone-existing"] small').textContent();
      const pending = await probe.evaluate(() => window.CASA_UI_COPY.configurator.moduleDetail.pending);
      assert.ok(description.includes(pending), 'missing stone price is shown as pending');
      assert.doesNotMatch(description, /sem adicional/, 'missing price is never represented as zero');
    } finally { await probe.close(); }
  }

  const settle = () => page.waitForTimeout(350);
  const screenshot = async (name, contract) => captureReview(page, name + '.png', contract);
  const inspectSceneCss = async sceneSelector => {
    const result = await page.evaluate(sceneSelector => {
      const contextualSkinRules = [];
      const collectRules = rules => Array.from(rules || []).forEach(rule => {
        if (rule.selectorText?.includes('.scene-hotspot:hover::after')
          && rule.selectorText.includes('.scene-hotspot:focus-visible::after')) {
          contextualSkinRules.push(rule.style);
        }
        if (rule.cssRules) collectRules(rule.cssRules);
      });
      [...document.styleSheets].forEach(sheet => {
        try { collectRules(sheet.cssRules); } catch {}
      });
      const style = selector => {
        const element = sceneElement?.querySelector(selector);
        if (!element) return null;
        const computed = getComputedStyle(element);
        return {
          position: computed.position,
          top: computed.top,
          right: computed.right,
          bottom: computed.bottom,
          left: computed.left,
          width: computed.width,
          height: computed.height,
          display: computed.display,
          objectFit: computed.objectFit,
          userSelect: computed.userSelect,
          pointerEvents: computed.pointerEvents,
          minWidth: computed.minWidth,
          minHeight: computed.minHeight,
          zIndex: computed.zIndex,
          isolation: computed.isolation,
          opacity: computed.opacity,
          transition: computed.transition
        };
      };
      const sharedSheet = [...document.querySelectorAll('link[rel="stylesheet"]')]
        .find(link => new URL(link.href).pathname === '/core/scene-component.css');
      const sceneElement = document.querySelector(sceneSelector);
      const sceneRect = sceneElement?.getBoundingClientRect();
      const markerSidePositions = {};
      for (const side of ['default', 'bottom', 'right', 'left']) {
        const button = document.createElement('button');
        button.className = 'scene-hotspot';
        button.style.left = '120px';
        button.style.top = '120px';
        button.style.width = '28px';
        button.style.height = '28px';
        if (side !== 'default') button.dataset.markerSide = side;
        const tag = document.createElement('span');
        tag.className = 'scene-hotspot__tag';
        button.append(tag);
        sceneElement.append(button);
        const computed = getComputedStyle(tag);
        const buttonRect = button.getBoundingClientRect();
        const tagRect = tag.getBoundingClientRect();
        const alignmentDelta = ['default', 'bottom'].includes(side)
          ? tagRect.left + tagRect.width / 2 - (buttonRect.left + buttonRect.width / 2)
          : tagRect.top + tagRect.height / 2 - (buttonRect.top + buttonRect.height / 2);
        const placementGap = side === 'default'
          ? buttonRect.top - tagRect.bottom
          : side === 'bottom'
            ? tagRect.top - buttonRect.bottom
            : side === 'right'
              ? tagRect.left - buttonRect.right
              : buttonRect.left - tagRect.right;
        markerSidePositions[side] = {
          position: computed.position,
          width: computed.width,
          height: computed.height,
          display: computed.display,
          alignmentDelta,
          placementGap
        };
        button.remove();
      }
      const bounds = selector => {
        const rect = document.querySelector(selector)?.getBoundingClientRect();
        return rect && sceneRect ? {
          left: Math.abs(rect.left - sceneRect.left),
          top: Math.abs(rect.top - sceneRect.top),
          width: Math.abs(rect.width - sceneRect.width),
          height: Math.abs(rect.height - sceneRect.height)
        } : null;
      };
      return {
        sharedSheetLoaded: Boolean(sharedSheet?.sheet),
        maskStyles: [...(sceneElement?.querySelectorAll('.finish-layer, .structure-layer') || [])].map(element => {
          const computed = getComputedStyle(element);
          return {
            kind: element.classList.contains('finish-layer') ? 'finish' : 'structure',
            hasImage: Boolean(computed.maskImage && computed.maskImage !== 'none'),
            position: computed.maskPosition,
            repeat: computed.maskRepeat,
            size: computed.maskSize,
            mode: computed.maskMode
          };
        }),
        layer: style('.scene-layer'),
        group: style('.layer-group'),
        image: style('.layer-group img'),
        finish: style('.finish-layer'),
        hotspots: style('.scene-hotspots'),
        hotspot: style('.scene-hotspot'),
        tag: style('.scene-hotspot__tag'),
        markerSidePositions,
        sceneBounds: sceneRect ? {width: sceneRect.width, height: sceneRect.height} : null,
        fullBounds: ['.scene-layer', '.layer-group', '.layer-group img', '.finish-layer', '.scene-hotspots']
          .map(selector => bounds(selector)),
        contextualSkin: contextualSkinRules.map(rule => ({
          borderColor: rule.getPropertyValue('border-color'),
          background: rule.getPropertyValue('background')
        }))
      };
    }, sceneSelector);
    return result;
  };
  const assertSceneCssStructure = (contract, consumer) => {
    assert(contract.maskStyles.some(mask => mask.kind === 'finish'), `${consumer} renders finish masks`);
    assert(contract.maskStyles.some(mask => mask.kind === 'structure'), `${consumer} renders structure masks`);
    for (const mask of contract.maskStyles) {
      assert.equal(mask.hasImage, true, `${consumer} ${mask.kind} uses an actual mask image`);
      assert.deepEqual([mask.position, mask.repeat, mask.size, mask.mode], ['50% 50%', 'no-repeat', 'contain', 'alpha'],
        `${consumer} ${mask.kind} uses shared mask coordinates`);
    }
    assert.equal(contract.sharedSheetLoaded, true, `${consumer} loads the shared scene structure stylesheet`);
    for (const key of ['layer', 'group', 'image', 'finish', 'hotspots']) {
      assert(contract[key], `${consumer} renders the ${key} scene structure`);
      assert.equal(contract[key].position, 'absolute', `${consumer} ${key} keeps shared absolute positioning`);
      assert.deepEqual([contract[key].top, contract[key].right, contract[key].bottom, contract[key].left],
        ['0px', '0px', '0px', '0px'], `${consumer} ${key} fills its scene bounds`);
    }
    assert(contract.sceneBounds?.width > 0 && contract.sceneBounds?.height > 0, `${consumer} scene has measurable bounds`);
    assert(contract.fullBounds.every(bounds => bounds && Object.values(bounds).every(delta => delta <= 1)),
      `${consumer} shared layers and hotspots fill the scene bounds`);
    assert.equal(contract.image.display, 'block', `${consumer} scene images avoid inline-image gaps`);
    assert.equal(contract.image.objectFit, 'contain', `${consumer} scene images preserve their authored canvas ratio`);
    assert.equal(contract.image.userSelect, 'none', `${consumer} scene images are not text-selectable`);
    assert.equal(contract.group.pointerEvents, 'none', `${consumer} layer groups do not intercept scene interaction`);
    assert.equal(contract.group.isolation, 'isolate', `${consumer} layer groups preserve blend isolation`);
    assert.equal(contract.hotspots.pointerEvents, 'none', `${consumer} hotspot container lets buttons own pointer events`);
    assert.equal(contract.hotspot.position, 'absolute', `${consumer} hotspot keeps positioned hit geometry`);
    assert.equal(contract.hotspot.minWidth, '28px', `${consumer} hotspot keeps the shared minimum hit width`);
    assert.equal(contract.hotspot.minHeight, '28px', `${consumer} hotspot keeps the shared minimum hit height`);
    assert.equal(contract.hotspot.pointerEvents, 'auto', `${consumer} hotspot remains interactive`);
    assert(contract.tag, `${consumer} renders shared hotspot labels`);
    assert.equal(contract.tag.position, 'absolute', `${consumer} hotspot labels use shared absolute positioning`);
    assert.deepEqual([contract.tag.width, contract.tag.height, contract.tag.display], ['26px', '26px', 'grid'],
      `${consumer} hotspot labels keep shared dimensions and centering layout`);
    assert.equal(contract.tag.pointerEvents, 'none', `${consumer} labels do not intercept hotspot interaction`);
    assert(contract.tag.transition.includes('opacity'), `${consumer} labels share the visibility transition`);
    for (const side of ['default', 'bottom', 'right', 'left']) {
      const marker = contract.markerSidePositions[side];
      assert(marker, `${consumer} exposes the ${side} shared marker placement`);
      assert.equal(marker.position, 'absolute', `${consumer} ${side} label is positioned`);
      assert(Math.abs(marker.alignmentDelta) <= 0.5,
        `${consumer} ${side} label aligns to its marker axis`);
      assert(Math.abs(marker.placementGap - 8) <= 0.5,
        `${consumer} ${side} label keeps the shared 8px placement gap`);
      assert.deepEqual([marker.width, marker.height, marker.display], ['26px', '26px', 'grid'],
        `${consumer} ${side} label keeps shared dimensions and centering`);
    }
    assert(contract.contextualSkin.length, `${consumer} owns a contextual hotspot hover and focus skin`);
  };
  const configuratorSceneCssContract = await inspectSceneCss('#viewer');
  assertSceneCssStructure(configuratorSceneCssContract, 'Configurator');
  const state = () => page.evaluate(() => structuredClone(window.CASA_EM_MODULOS_DEBUG.getState()));
  const waitState = predicateSource => page.waitForFunction(source => {
    const current = window.CASA_EM_MODULOS_DEBUG.getState();
    return Function('state', `return (${source})(state)`)(current);
  }, predicateSource, {timeout: 10000});
  if (mode === 'local-http') {
    await page.waitForFunction(() => document.documentElement.dataset.publishedConfigurationStatus === 'validated',
      null, {timeout: 30000});
  }
  const initialConfiguratorSessionState = await state();
  const canvasPixel = (id, x, y) => page.evaluate(([canvasId, px, py]) => {
    const canvas = document.getElementById(canvasId);
    return Array.from(canvas.getContext('2d').getImageData(px, py, 1, 1).data);
  }, [id, x, y]);
  const waitCanvasAlpha = (id, x, y, visible = true) => page.waitForFunction(([canvasId, px, py, expected]) => {
    const canvas = document.getElementById(canvasId);
    const alpha = canvas.getContext('2d').getImageData(px, py, 1, 1).data[3];
    return expected ? alpha > 0 : alpha === 0;
  }, [id, x, y, visible], {timeout: 20000});
  const waitCanvasAnyAlpha = id => page.waitForFunction(canvasId => {
    const canvas = document.getElementById(canvasId);
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    for (let index = 3; index < data.length; index += 4) if (data[index] > 0) return true;
    return false;
  }, id, {timeout: 30000});
  const findAlphaPoint = (id, bounds) => page.evaluate(([canvasId, [x0, y0, x1, y1]]) => {
    const canvas = document.getElementById(canvasId);
    const ctx = canvas.getContext('2d');
    const width = x1 - x0;
    const height = y1 - y0;
    const data = ctx.getImageData(x0, y0, width, height).data;
    let bestPixel = -1;
    let bestAlpha = -1;
    for (let pixel = 0, index = 0; pixel < width * height; pixel += 1, index += 4) {
      const alpha = data[index + 3];
      if (alpha <= bestAlpha) continue;
      bestAlpha = alpha;
      bestPixel = pixel;
      if (alpha === 255) break;
    }
    if (bestPixel < 0 || bestAlpha <= 0) return null;
    return [x0 + (bestPixel % width), y0 + Math.floor(bestPixel / width), bestAlpha];
  }, [id, bounds]);
  const waitCanvasPixelChange = (id, x, y, before) => page.waitForFunction(([canvasId, px, py, previous]) => {
    const canvas = document.getElementById(canvasId);
    const pixel = Array.from(canvas.getContext('2d').getImageData(px, py, 1, 1).data);
    return pixel.some((value, index) => value !== previous[index]);
  }, [id, x, y, before], {timeout: 20000});
  const canvasStats = id => page.evaluate(canvasId => {
    const canvas = document.getElementById(canvasId);
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let nonzero = 0, minX = canvas.width, minY = canvas.height, maxX = -1, maxY = -1;
    let hash = 2166136261 >>> 0;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (!alpha) continue;
      nonzero += 1;
      const pixel = i >> 2;
      const x = pixel % canvas.width;
      const y = Math.floor(pixel / canvas.width);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      for (let channel = 0; channel < 4; channel += 1) {
        hash ^= data[i + channel];
        hash = Math.imul(hash, 16777619) >>> 0;
      }
    }
    return {
      nonzero,
      bbox: nonzero ? [minX, minY, maxX, maxY] : null,
      hash: hash.toString(16).padStart(8, '0')
    };
  }, id);

  await page.locator('[data-step="finishes"]').click();
  await settle();

  const defaultContract = await page.evaluate(() => {
    const finishes = window.CASA_EM_MODULOS_CONFIGURATOR_DEFAULTS.stages.find(stage => stage.id === 'finishes');
    const label = document.getElementById('stoneSkirtingToggle').closest('[data-configurable-item]');
    const handleField = document.querySelector('[data-configurable-item="handles-all"]');
    return {
      items: finishes.items,
      skirtingHidden: label.hidden,
      handlesHidden: handleField.hidden
    };
  });
  assert(defaultContract.items.includes('handles-all'), 'default finishes stage must expose handles');
  assert(defaultContract.items.includes('stone-skirting'), 'default finishes stage must expose stone skirting');
  assert.equal(defaultContract.skirtingHidden, false, 'stone skirting control must be visible');

  const stoneExistingSwatch = await page.locator('[data-stone-package-id="stone-existing"] .global-option__swatch').evaluate(element => ({
    backgroundColor: getComputedStyle(element).backgroundColor,
    backgroundImage: getComputedStyle(element).backgroundImage
  }));
  assert.equal(stoneExistingSwatch.backgroundColor, 'rgb(183, 176, 167)',
    'null authored stone color keeps the catalog swatch fallback as display-only metadata');

  const repairProbe = await page.evaluate(() => {
    const legacy = {
      stages: [
        {id: 'finishes', kind: 'finishes', enabled: true, items: ['fronts-all', 'stone-all']},
        {id: 'services', kind: 'services', enabled: true, items: ['move-stone']}
      ],
      initialState: {services: ['move-stone', 'stone-skirting']}
    };
    const intentional = structuredClone(legacy);
    intentional.initialState.services = ['move-stone'];
    return {
      repaired: window.CASA_RUNTIME_CONTRACTS.repairSkirtingStageContract(legacy).stages[0].items,
      intentional: window.CASA_RUNTIME_CONTRACTS.repairSkirtingStageContract(intentional).stages[0].items
    };
  });
  assert(repairProbe.repaired.includes('stone-skirting'), 'legacy active skirting must self-heal into the stone stage');
  assert.equal(repairProbe.intentional.includes('stone-skirting'), false, 'explicit admin removal must remain removed');

  const stack = await page.evaluate(() => {
    const z = id => Number.parseInt(getComputedStyle(document.getElementById(id)).zIndex, 10);
    const maxScene = Math.max(...Array.from(document.querySelectorAll('.layer-group')).map(element => Number.parseInt(getComputedStyle(element).zIndex, 10) || 0));
    return {maxScene, grid: z('alignmentGrid'), hotspots: z('sceneHotspots'), selection: z('selectionFrame')};
  });
  assert(stack.grid > stack.maxScene, 'alignment grid must stay above every scene entity');
  assert(stack.hotspots > stack.grid, 'hotspots must stay above the alignment grid');
  assert(stack.selection > stack.hotspots, 'selection frame must stay above hotspots');

  const toggle = page.locator('#stoneSkirtingToggle');
  await toggle.setChecked(false);
  await waitState("state => !state.globalSelections.serviceIds.includes('stone-skirting')");
  await page.locator('[data-finish-id="cocoa"]').click();
  await waitState("state => state.globalSelections.finishId === 'cocoa'");
  await page.locator('[data-stone-package-id="stone-cloud"]').click();
  await waitState("state => state.globalSelections.stonePackageId === 'stone-cloud'");
  await waitCanvasAnyAlpha('plinthCanvas');

  const leftPoint = await findAlphaPoint('plinthCanvas', [480, 840, 760, 920]);
  const rightPoint = await findAlphaPoint('plinthCanvas', [900, 840, 1240, 920]);
  assert(leftPoint, 'left plinth territory must expose at least one rendered pixel');
  assert(rightPoint, 'right plinth territory must expose at least one rendered pixel');

  const offBase = {state: await state(), plinth: await canvasStats('plinthCanvas')};
  if(offBase.state.globalSelections.serviceIds.includes('stone-skirting')){
    const flags=await page.evaluate(()=>{
      const value=window.CASA_EM_MODULOS_DEBUG.getState();
      const toggle=document.getElementById('stoneSkirtingToggle');
      return {
        stateOff:!value.globalSelections?.serviceIds?.includes('stone-skirting'),
        toggleOff:toggle?.checked===false,
        stateServicesArray:Array.isArray(value.globalSelections?.serviceIds),
        stoneIsCloud:value.globalSelections?.stonePackageId==='stone-cloud',
        finishIsCocoa:value.globalSelections?.finishId==='cocoa',
        currentStage:document.querySelector('.flow-nav [aria-current="step"]')?.dataset.step||null
      };
    });
    console.error("CI_STONE_OFF_DIAGNOSTIC "+JSON.stringify(flags));
  }
  assert.equal(offBase.state.globalSelections.serviceIds.includes('stone-skirting'), false);
  assert(offBase.plinth.nonzero > 0, 'OFF uses the MDF material canvas');

  await page.locator('[data-stone-package-id="stone-grove"]').click();
  await waitState("state => state.globalSelections.stonePackageId === 'stone-grove'");
  await settle();
  const offAfterStone = {state: await state(), plinth: await canvasStats('plinthCanvas')};
  assert.equal(offBase.plinth.hash, offAfterStone.plinth.hash, 'OFF + stone change must leave the plinth unchanged');

  const beforeMdf = await canvasPixel('plinthCanvas', leftPoint[0], leftPoint[1]);
  await page.locator('[data-finish-id="mist"]').click();
  await waitState("state => state.globalSelections.finishId === 'mist'");
  await waitCanvasPixelChange('plinthCanvas', leftPoint[0], leftPoint[1], beforeMdf);
  const offAfterMdf = {state: await state(), plinth: await canvasStats('plinthCanvas')};
  assert.notEqual(offAfterStone.plinth.hash, offAfterMdf.plinth.hash, 'OFF + MDF change must recolor the plinth');
  await screenshot('01-skirting-off-mdf', 'Skirting disabled: MDF finish controls plinth');

  const beforeToggleOn = await canvasPixel('plinthCanvas', leftPoint[0], leftPoint[1]);
  await toggle.setChecked(true);
  await waitState("state => state.globalSelections.serviceIds.includes('stone-skirting')");
  await waitCanvasPixelChange('plinthCanvas', leftPoint[0], leftPoint[1], beforeToggleOn);
  const onBase = {state: await state(), plinth: await canvasStats('plinthCanvas')};
  assert.equal(onBase.state.globalSelections.serviceIds.includes('stone-skirting'), true);
  assert.notEqual(onBase.plinth.hash, offAfterMdf.plinth.hash, 'ON must switch the plinth from MDF to stone');

  await page.locator('[data-finish-id="steel"]').click();
  await waitState("state => state.globalSelections.finishId === 'steel'");
  await settle();
  const onAfterMdf = {state: await state(), plinth: await canvasStats('plinthCanvas')};
  assert.equal(onBase.plinth.hash, onAfterMdf.plinth.hash, 'ON + MDF change must leave the stone plinth unchanged');

  const beforeStone = await canvasPixel('plinthCanvas', leftPoint[0], leftPoint[1]);
  await page.locator('[data-stone-package-id="stone-night"]').click();
  await waitState("state => state.globalSelections.stonePackageId === 'stone-night'");
  await waitCanvasPixelChange('plinthCanvas', leftPoint[0], leftPoint[1], beforeStone);
  const onAfterStone = {state: await state(), plinth: await canvasStats('plinthCanvas')};
  assert.notEqual(onAfterMdf.plinth.hash, onAfterStone.plinth.hash, 'ON + stone change must recolor the plinth');
  await screenshot('02-skirting-on-stone', 'Skirting enabled: stone selection controls plinth');

  await page.locator('[data-step="modules"]').click();
  await settle();

  const sharedSceneContract = await page.evaluate(() => {
    const scene = window.CASA_EM_MODULOS_SCENE;
    const configuredIds = new Set([...document.querySelectorAll('#moduleList [data-module-toggle]')]
      .map(input => input.dataset.moduleToggle));
    const expectedHotspotIds = scene.entities
      .filter(entity => entity.controllable && entity.kind === 'module' && entity.alphaBounds && configuredIds.has(entity.id))
      .map(entity => entity.id).sort();
    const layerGroups = [...document.querySelectorAll('#sceneLayers > .layer-group')];
    const hotspotButtons = [...document.querySelectorAll('#sceneHotspots [data-select-scene-entity]')];
    return {
      expectedLayerIds: scene.entities.map(entity => entity.id).sort(),
      layerIds: layerGroups.map(group => group.dataset.entityId).sort(),
      expectedMaskGroupIds: scene.entities.filter(entity => entity.maskAsset).map(entity => entity.id).sort(),
      maskGroupIds: layerGroups.filter(group => group.querySelector('.finish-layer')).map(group => group.dataset.entityId).sort(),
      maskSourcesAreInline: layerGroups.filter(group => group.querySelector('.finish-layer'))
        .every(group => group.querySelector('.finish-layer').style.getPropertyValue('--mask-image').includes('data:image/')),
      expectedHotspotIds,
      hotspotIds: hotspotButtons.map(button => button.dataset.selectSceneEntity).sort(),
      hotspotsAccessible: hotspotButtons.every(button => button.tagName === 'BUTTON'
        && Boolean(button.getAttribute('aria-label'))
        && button.hasAttribute('aria-pressed')
        && button.hasAttribute('aria-disabled'))
    };
  });
  assert.deepEqual(sharedSceneContract.layerIds, sharedSceneContract.expectedLayerIds,
    'Configurator renders every shared scene entity exactly once');
  assert.deepEqual(sharedSceneContract.maskGroupIds, sharedSceneContract.expectedMaskGroupIds,
    'Configurator applies an inline mask layer to every scene entity that declares one');
  assert.equal(sharedSceneContract.maskSourcesAreInline, true, 'Configurator mask layers use the packaged inline mask sources');
  assert.deepEqual(sharedSceneContract.hotspotIds, sharedSceneContract.expectedHotspotIds,
    'Configurator hotspot inventory follows configured controllable scene modules');
  assert.equal(sharedSceneContract.hotspotsAccessible, true,
    'Configurator hotspots expose native button semantics and state attributes');

  const selectedHotspotId = 'module-02';
  const selectedHotspot = page.locator(`#sceneHotspots [data-select-scene-entity="${selectedHotspotId}"]`);
  await page.locator(`[data-module-toggle="${selectedHotspotId}"]`).setChecked(true);
  await waitState(`state => state.visibilityByEntity['${selectedHotspotId}'] === true`);
  await selectedHotspot.click();
  await waitState(`state => state.selectedEntityId === '${selectedHotspotId}'`);
  const selectedSceneContract = await page.evaluate(entityId => {
    const hotspot = document.querySelector(`#sceneHotspots [data-select-scene-entity="${entityId}"]`);
    const frame = document.getElementById('selectionFrame');
    const hotspotRect = hotspot.getBoundingClientRect();
    const frameRect = frame.getBoundingClientRect();
    return {
      pressed: hotspot.getAttribute('aria-pressed'),
      disabled: hotspot.getAttribute('aria-disabled'),
      tabIndex: hotspot.tabIndex,
      frameHidden: frame.hidden,
      geometry: ['left', 'top', 'width', 'height'].map(key => Math.abs(hotspotRect[key] - frameRect[key]))
    };
  }, selectedHotspotId);
  assert.equal(selectedSceneContract.pressed, 'true', 'selected Configurator hotspot exposes its pressed state');
  assert.equal(selectedSceneContract.disabled, 'false', 'visible Configurator hotspot stays enabled');
  assert.equal(selectedSceneContract.tabIndex, 0, 'visible Configurator hotspot remains in the keyboard order');
  assert.equal(selectedSceneContract.frameHidden, false, 'selected visible module has a visible selection frame');
  assert(selectedSceneContract.geometry.every(delta => delta <= 3),
    'Configurator selection frame follows the selected hotspot geometry');

  const visibilityCases = [];
  for (const [module02, module03, label] of [
    [true, true, 'both-visible'],
    [false, true, 'module-02-hidden'],
    [true, false, 'module-03-hidden'],
    [false, false, 'both-hidden']
  ]) {
    await page.locator('[data-module-toggle="module-02"]').setChecked(module02);
    await page.locator('[data-module-toggle="module-03"]').setChecked(module03);
    await waitState(`state => state.visibilityByEntity['module-02'] === ${module02} && state.visibilityByEntity['module-03'] === ${module03}`);
    const hotspotVisibility = await page.evaluate(expected => {
      return expected.map(({id, visible}) => {
        const hotspot = document.querySelector(`#sceneHotspots [data-select-scene-entity="${id}"]`);
        const layer = document.querySelector(`#sceneLayers [data-entity-id="${id}"]`);
        return {
          id,
          visible,
          hotspotHidden: hotspot.hidden,
          hotspotDisabled: hotspot.disabled,
          hotspotAriaDisabled: hotspot.getAttribute('aria-disabled'),
          hotspotTabIndex: hotspot.tabIndex,
          layerHidden: layer.classList.contains('is-hidden')
        };
      });
    }, [{id: 'module-02', visible: module02}, {id: 'module-03', visible: module03}]);
    for (const item of hotspotVisibility) {
      assert.equal(item.hotspotHidden, !item.visible, `${item.id} hotspot hidden state follows module visibility`);
      assert.equal(item.hotspotDisabled, !item.visible, `${item.id} hotspot disabled state follows module visibility`);
      assert.equal(item.hotspotAriaDisabled, String(!item.visible), `${item.id} hotspot accessible disabled state follows visibility`);
      assert.equal(item.hotspotTabIndex, item.visible ? 0 : -1, `${item.id} hotspot tab order follows visibility`);
      assert.equal(item.layerHidden, !item.visible, `${item.id} scene layer visibility follows module visibility`);
    }
    if (!module02) {
      assert.equal(await page.locator('#selectionFrame').isHidden(), true,
        'hiding the selected module removes its selection frame');
    }
    await waitCanvasAlpha('plinthCanvas', leftPoint[0], leftPoint[1], module02);
    await waitCanvasAlpha('plinthCanvas', rightPoint[0], rightPoint[1], module03);
    const plinth = await canvasStats('plinthCanvas');
    if (module02 && module03) {
      assert(plinth.nonzero > 0 && plinth.bbox[0] < 700 && plinth.bbox[2] > 900, 'both visible must render both plinth territories');
    } else if (!module02 && module03) {
      assert(plinth.nonzero > 0 && plinth.bbox[0] > 700, 'module 02 hidden must leave only the sink-side plinth');
    } else if (module02 && !module03) {
      assert(plinth.nonzero > 0 && plinth.bbox[2] < 800, 'module 03 hidden must leave only the cooktop-side plinth');
    } else {
      assert.equal(plinth.nonzero, 0, 'both stone hosts hidden must clear the plinth canvas');
    }
    visibilityCases.push({label, module02, module03, plinth});
  }

  await page.locator('[data-module-toggle="module-02"]').setChecked(true);
  await page.locator('[data-module-toggle="module-03"]').setChecked(true);
  await waitState("state => state.visibilityByEntity['module-02'] === true && state.visibilityByEntity['module-03'] === true");
  const configuratorKeyboardHotspot = page.locator('#sceneHotspots [data-select-scene-entity="module-03"]');
  await configuratorKeyboardHotspot.focus();
  await page.keyboard.press('Enter');
  await waitState("state => state.selectedEntityId === 'module-03'");
  await page.waitForFunction(() => document.activeElement?.matches('[data-close-module-detail]'));
  const configuratorKeyboardContract = await page.evaluate(() => ({
    selectedId: document.querySelector('#sceneHotspots [aria-pressed="true"]')?.dataset.selectSceneEntity || null,
    detailCloseFocused: document.activeElement?.matches('[data-close-module-detail]') || false
  }));
  assert.equal(configuratorKeyboardContract.selectedId, 'module-03',
    'Configurator native hotspot activation updates scene selection from the keyboard');
  assert.equal(configuratorKeyboardContract.detailCloseFocused, true,
    'Configurator keyboard activation moves focus to the opened module detail close control');

  let viewerSceneContract = null;
  let viewerSceneCssContract = null;
  let viewerSelectionContract = null;
  let viewerKeyboardContract = null;
  if (mode === 'local-http') {
    const viewerProjection = await page.evaluate(() => {
      const catalog = window.CASA_EM_MODULOS_CATALOG;
      const modules = catalog.modules.map(product => ({
        id: product.entityId,
        referenceLabel: product.referenceLabel,
        title: product.title,
        category: product.category,
        dimensionLabel: product.dimensions.display,
        nominalDimensionsMm: product.dimensions.nominalMm,
        benefits: product.benefits || [],
        components: product.components || [],
        requirements: product.requirements || []
      }));
      const availableFinishes = catalog.options.finishes
        .filter(finish => finish.status === 'published')
        .map(finish => ({
          id: finish.id,
          label: finish.publicLabel || finish.label || finish.id,
          color: finish.color,
          textureAsset: finish.textureAsset || '',
          textureSize: finish.textureSize || '160px 160px'
        }));
      return {
        schemaVersion: 'PublicModulePresentation2D 0.2',
        modules,
        publicState: {
          viewerEntities: Object.fromEntries(modules.map(module => [module.id, true])),
          finishId: availableFinishes[0]?.id,
          availableFinishes
        }
      };
    });
    assert(viewerProjection.publicState.finishId, 'local viewer projection must include a published finish');
    await page.route('**/api/public-modules', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(viewerProjection)
    }));
    const viewerUrl = new URL('/viewer/', targetUrl).href;
    const viewerResponse = await page.goto(viewerUrl, {waitUntil: 'domcontentloaded'});
    assert.equal(viewerResponse?.status(), 200, 'Viewer page must load from the existing local V5 browser server');
    await page.waitForFunction(() =>
      document.querySelectorAll('#sceneStage .scene-hotspots [data-select-scene-entity]').length > 0
      && Boolean(document.querySelector('#sceneStage .layer-group'))
      && Boolean(document.querySelector('#sceneSelection')?.textContent.trim())
    );

    viewerSceneCssContract = await inspectSceneCss('#sceneStage');
    assertSceneCssStructure(viewerSceneCssContract, 'Viewer');
    assert.notDeepEqual(configuratorSceneCssContract.contextualSkin, viewerSceneCssContract.contextualSkin,
      'Configurator and Viewer keep distinct contextual hotspot hover and focus declarations');

    viewerSceneContract = await page.evaluate(() => {
      const scene = window.CASA_EM_MODULOS_SCENE;
      const publishedIds = new Set(window.CASA_EM_MODULOS_CATALOG.modules.map(module => module.entityId));
      const layerGroups = [...document.querySelectorAll('#sceneStage > .layer-group, #sceneStage .layer-group')];
      const hotspotButtons = [...document.querySelectorAll('#sceneStage .scene-hotspots [data-select-scene-entity]')];
      const maskGroups = layerGroups.filter(group => group.querySelector('.finish-layer'));
      const selected = hotspotButtons.find(button => button.getAttribute('aria-pressed') === 'true');
      const frame = document.querySelector('#sceneStage .selection-frame');
      const selectedRect = selected?.getBoundingClientRect();
      const frameRect = frame?.getBoundingClientRect();
      return {
        expectedLayerIds: scene.entities.map(entity => entity.id).sort(),
        layerIds: layerGroups.map(group => group.dataset.entityId).sort(),
        expectedMaskGroupIds: scene.entities.filter(entity => entity.maskAsset).map(entity => entity.id).sort(),
        maskGroupIds: maskGroups.map(group => group.dataset.entityId).sort(),
        maskSourcesAreInline: maskGroups.every(group =>
          group.querySelector('.finish-layer').style.getPropertyValue('--mask-image').includes('data:image/')),
        expectedHotspotIds: scene.entities
          .filter(entity => entity.controllable && entity.kind === 'module' && entity.alphaBounds && publishedIds.has(entity.id))
          .map(entity => entity.id).sort(),
        hotspotIds: hotspotButtons.map(button => button.dataset.selectSceneEntity).sort(),
        hotspotsAccessible: hotspotButtons.every(button => button.tagName === 'BUTTON'
          && Boolean(button.getAttribute('aria-label'))
          && button.hasAttribute('aria-pressed')
          && button.hasAttribute('aria-disabled')),
        selectedId: selected?.dataset.selectSceneEntity || null,
        frameHidden: frame?.hidden ?? true,
        initialSelectionGeometry: selectedRect && frameRect
          ? ['left', 'top', 'width', 'height'].map(key => Math.abs(selectedRect[key] - frameRect[key]))
          : null
      };
    });
    assert.deepEqual(viewerSceneContract.layerIds, viewerSceneContract.expectedLayerIds,
      'Viewer renders every shared scene entity exactly once');
    assert.deepEqual(viewerSceneContract.maskGroupIds, viewerSceneContract.expectedMaskGroupIds,
      'Viewer applies inline finish masks to every shared scene entity that declares one');
    assert.equal(viewerSceneContract.maskSourcesAreInline, true, 'Viewer mask layers use packaged inline sources');
    assert.deepEqual(viewerSceneContract.hotspotIds, viewerSceneContract.expectedHotspotIds,
      'Viewer hotspot inventory follows published scene modules');
    assert.equal(viewerSceneContract.hotspotsAccessible, true,
      'Viewer hotspots expose native button semantics and state attributes');
    assert.equal(viewerSceneContract.selectedId, 'module-01', 'Viewer initially selects the first visible published module');
    assert.equal(viewerSceneContract.frameHidden, false, 'Viewer shows the selection frame for its selected module');
    assert(viewerSceneContract.initialSelectionGeometry?.every(delta => delta <= 3),
      'Viewer selection frame follows the selected hotspot geometry');

    await page.locator('#sceneStage .scene-hotspots [data-select-scene-entity="module-02"]').click();
    await page.waitForFunction(() =>
      document.querySelector('#sceneStage [data-select-scene-entity="module-02"]')?.getAttribute('aria-pressed') === 'true');
    await page.waitForFunction(() => {
      const selected = document.querySelector('#sceneStage [data-select-scene-entity="module-02"]');
      const frame = document.querySelector('#sceneStage .selection-frame');
      if (!selected || !frame || frame.hidden) return false;
      const selectedRect = selected.getBoundingClientRect();
      const frameRect = frame.getBoundingClientRect();
      return ['left', 'top', 'width', 'height'].every(key => Math.abs(selectedRect[key] - frameRect[key]) <= 3);
    }, null, {timeout: 3000});
    viewerSelectionContract = await page.evaluate(() => {
      const selected = document.querySelector('#sceneStage [data-select-scene-entity="module-02"]');
      const frame = document.querySelector('#sceneStage .selection-frame');
      const selectedRect = selected.getBoundingClientRect();
      const frameRect = frame.getBoundingClientRect();
      return {
        selectedId: selected.dataset.selectSceneEntity,
        pressed: selected.getAttribute('aria-pressed'),
        disabled: selected.getAttribute('aria-disabled'),
        tabIndex: selected.tabIndex,
        frameHidden: frame.hidden,
        geometry: ['left', 'top', 'width', 'height'].map(key => Math.abs(selectedRect[key] - frameRect[key]))
      };
    });
    assert.equal(viewerSelectionContract.selectedId, 'module-02');
    assert.equal(viewerSelectionContract.pressed, 'true');
    assert.equal(viewerSelectionContract.disabled, 'false');
    assert.equal(viewerSelectionContract.tabIndex, 0);
    assert.equal(viewerSelectionContract.frameHidden, false);
    assert(viewerSelectionContract.geometry.every(delta => delta <= 3),
      'Viewer selection frame follows a pointer-selected module');

    await page.locator('#sceneStage').press('ArrowRight');
    await page.waitForFunction(() =>
      document.querySelector('#sceneStage [data-select-scene-entity="module-03"]')?.getAttribute('aria-pressed') === 'true');
    viewerKeyboardContract = await page.evaluate(() => ({
      selectedId: document.querySelector('#sceneStage [data-select-scene-entity][aria-pressed="true"]')?.dataset.selectSceneEntity || null,
      focusedId: document.activeElement?.dataset?.selectSceneEntity || null
    }));
    assert.equal(viewerKeyboardContract.selectedId, 'module-03',
      'Viewer arrow-key navigation advances selection to the next published module');
    assert.equal(viewerKeyboardContract.focusedId, 'module-03',
      'Viewer arrow-key navigation moves focus with selection');
    await screenshot('03-viewer-shared-scene', 'Viewer scene: keyboard selection follows next module');
  }

  const fallbackPage = await browser.newPage({
    storageState: process.env.PLAYWRIGHT_AUTH_STATE_FILE || undefined,
    viewport: {width: 1366, height: 900}
  });
  const fallbackPageErrors = [];
  fallbackPage.on('pageerror', error => fallbackPageErrors.push(error.message));
  await fallbackPage.route('**/assets/kitchen/base.png', route => route.fulfill({
    status: 404,
    contentType: 'text/plain',
    body: 'Stone injected missing base image'
  }));
  const fallbackResponse = await fallbackPage.goto(targetUrl, {waitUntil: 'domcontentloaded', timeout: 15000});
  assertConfiguratorResponse(fallbackPage.url(), fallbackResponse?.status());
  await fallbackPage.locator('#sceneImageFallback[role="alert"]').waitFor({state: 'visible', timeout: 10000});
  const configuratorImageFallback = await fallbackPage.evaluate(() => {
    const stage = document.querySelector('#viewer');
    const fallback = document.querySelector('#sceneImageFallback');
    return {
      visible: Boolean(fallback && !fallback.hidden && getComputedStyle(fallback).display !== 'none'),
      unavailable: stage?.dataset.sceneImageUnavailable === 'true',
      accessibleName: stage?.getAttribute('aria-label'),
      baseHidden: document.querySelector('#sceneBase')?.hidden,
      baseDisplay: getComputedStyle(document.querySelector('#sceneBase')).display,
      layersHidden: document.querySelector('#sceneLayers')?.hidden,
      hotspotsHidden: document.querySelector('#sceneHotspots')?.hidden,
      hotspotsDisplay: getComputedStyle(document.querySelector('#sceneHotspots')).display,
      selectionFrameHidden: document.querySelector('#selectionFrame')?.hidden,
      selectionFrameDisplay: getComputedStyle(document.querySelector('#selectionFrame')).display,
      gridHidden: document.querySelector('#alignmentGrid')?.hidden,
      gridDisplay: getComputedStyle(document.querySelector('#alignmentGrid')).display
    };
  });
  assert.equal(configuratorImageFallback.visible, true, 'Configurator exposes the accessible fallback for a missing base image');
  assert.equal(configuratorImageFallback.unavailable, true);
  assert.equal(configuratorImageFallback.accessibleName,
    'Cena da cozinha indisponível. A composição completa não pôde ser exibida.');
  assert.equal(configuratorImageFallback.baseHidden, true);
  assert.equal(configuratorImageFallback.baseDisplay, 'none');
  assert.equal(configuratorImageFallback.layersHidden, true);
  assert.equal(configuratorImageFallback.hotspotsHidden, true);
  assert.equal(configuratorImageFallback.hotspotsDisplay, 'none');
  assert.equal(configuratorImageFallback.selectionFrameHidden, true);
  assert.equal(configuratorImageFallback.selectionFrameDisplay, 'none');
  assert.equal(configuratorImageFallback.gridHidden, true);
  assert.equal(configuratorImageFallback.gridDisplay, 'none');
  assert.deepEqual(fallbackPageErrors, [], 'missing scene art must not raise application exceptions');
  await fallbackPage.close();

  const layerFallbackPage = await browser.newPage({
    storageState: process.env.PLAYWRIGHT_AUTH_STATE_FILE || undefined,
    viewport: {width: 1366, height: 900}
  });
  const layerFallbackPageErrors = [];
  layerFallbackPage.on('pageerror', error => layerFallbackPageErrors.push(error.message));
  await layerFallbackPage.route('**/assets/kitchen/layers/01_modulo_lavanderia.png', route => route.fulfill({
    status: 404,
    contentType: 'text/plain',
    body: 'Stone injected missing visible module image'
  }));
  const layerFallbackResponse = await layerFallbackPage.goto(targetUrl, {waitUntil: 'domcontentloaded', timeout: 15000});
  assertConfiguratorResponse(layerFallbackPage.url(), layerFallbackResponse?.status());
  await layerFallbackPage.locator('#sceneImageFallback[role="alert"]').waitFor({state: 'visible', timeout: 10000});
  const configuratorVisibleLayerFallback = await layerFallbackPage.evaluate(() => {
    const stage = document.querySelector('#viewer');
    const fallback = document.querySelector('#sceneImageFallback');
    const failedModule = document.querySelector('#sceneLayers [data-entity-id="module-01"] img');
    return {
      visible: Boolean(fallback && !fallback.hidden && getComputedStyle(fallback).display !== 'none'),
      unavailable: stage?.dataset.sceneImageUnavailable === 'true',
      accessibleName: stage?.getAttribute('aria-label'),
      failedImage: Boolean(failedModule?.complete && failedModule.naturalWidth === 0),
      baseHidden: document.querySelector('#sceneBase')?.hidden,
      layersHidden: document.querySelector('#sceneLayers')?.hidden,
      hotspotsHidden: document.querySelector('#sceneHotspots')?.hidden,
      selectionFrameHidden: document.querySelector('#selectionFrame')?.hidden,
      gridHidden: document.querySelector('#alignmentGrid')?.hidden
    };
  });
  assert.equal(configuratorVisibleLayerFallback.failedImage, true,
    'the injected 404 must target the visible module layer, not the base image');
  assert.equal(configuratorVisibleLayerFallback.visible, true,
    'Configurator exposes the accessible fallback for a missing visible layer image');
  assert.equal(configuratorVisibleLayerFallback.unavailable, true);
  assert.equal(configuratorVisibleLayerFallback.accessibleName,
    'Cena da cozinha indisponível. A composição completa não pôde ser exibida.');
  assert.deepEqual([
    configuratorVisibleLayerFallback.baseHidden,
    configuratorVisibleLayerFallback.layersHidden,
    configuratorVisibleLayerFallback.hotspotsHidden,
    configuratorVisibleLayerFallback.selectionFrameHidden,
    configuratorVisibleLayerFallback.gridHidden
  ], [true, true, true, true, true], 'a failed visible layer covers the complete Configurator scene');
  assert.deepEqual(layerFallbackPageErrors, [], 'a missing visible layer must not raise application exceptions');
  await layerFallbackPage.close();

  const configuredImageAsset = await page.evaluate(() => {
    const image = window.CASA_EM_MODULOS_SCENE?.entities.find(entity => entity.id === 'module-02')?.asset;
    if (!image) throw new Error('scene fixture needs an existing alternative module image');
    return image;
  });
  const imageAssetConsumerPage = await browser.newPage({
    storageState: process.env.PLAYWRIGHT_AUTH_STATE_FILE || undefined,
    viewport: {width: 1366, height: 900}
  });
  const imageAssetConsumerPageErrors = [];
  imageAssetConsumerPage.on('pageerror', error => imageAssetConsumerPageErrors.push(error.message));
  let overriddenImageAssetPayload = null;
  await imageAssetConsumerPage.route('**/api/buyer-configuration', async route => {
    const response = await route.fetch();
    const payload = await response.json();
    assert.equal(payload.schemaVersion, 'BuyerConfiguratorPayload 1.0',
      'Configurator image-consumption probe starts from the existing validated Buyer DTO');
    const priorAssets = payload.displaySettings?.objectAssets?.['module-01'];
    assert(priorAssets, 'validated Buyer DTO carries module-01 object assets');
    payload.displaySettings.objectAssets['module-01'] = {
      ...priorAssets,
      imageAsset: configuredImageAsset
    };
    overriddenImageAssetPayload = {
      moduleId: 'module-01',
      imageAsset: configuredImageAsset,
      schemaVersion: payload.schemaVersion
    };
    await route.fulfill({response, body: JSON.stringify(payload)});
  });
  const imageAssetConsumerResponse = await imageAssetConsumerPage.goto(targetUrl, {
    waitUntil: 'domcontentloaded', timeout: 15000
  });
  assertConfiguratorResponse(imageAssetConsumerPage.url(), imageAssetConsumerResponse?.status());
  await imageAssetConsumerPage.waitForFunction(expectedAsset => {
    const image = document.querySelector('#sceneLayers .layer-group[data-entity-id="module-01"] img');
    return Boolean(image && image.complete && image.naturalWidth > 0
      && new URL(image.currentSrc || image.src, location.href).pathname.endsWith('/' + expectedAsset));
  }, configuredImageAsset, {timeout: 15000});
  const renderedConfiguredImageAsset = await imageAssetConsumerPage.evaluate(() => {
    const image = document.querySelector('#sceneLayers .layer-group[data-entity-id="module-01"] img');
    return image ? {
      source: new URL(image.currentSrc || image.src, location.href).pathname,
      loaded: image.complete && image.naturalWidth > 0
    } : null;
  });
  assert(overriddenImageAssetPayload, 'Configurator requested the validated DTO whose asset was overridden read-only');
  assert.equal(renderedConfiguredImageAsset?.loaded, true);
  assert(renderedConfiguredImageAsset.source.endsWith('/' + configuredImageAsset),
    'Configurator renders the DTO-selected imageAsset for the matching scene entity');
  assert.deepEqual(imageAssetConsumerPageErrors, [], 'configured image consumption must not raise application exceptions');
  await imageAssetConsumerPage.close();

  assert.deepEqual(configurationMutationRequests, [],
    'Configurator module, finish, and service choices never write administrative or Buyer configuration');
  if (mode === 'local-http') {
    const freshSessionPage = await browser.newPage({
      storageState: process.env.PLAYWRIGHT_AUTH_STATE_FILE || undefined,
      viewport: {width: 1366, height: 900}
    });
    const freshSessionWrites = [];
    freshSessionPage.on('request', request => {
      const requestUrl = new URL(request.url());
      if (['/api/configuration', '/api/buyer-configuration'].includes(requestUrl.pathname)
        && request.method() !== 'GET') {
        freshSessionWrites.push({method: request.method(), pathname: requestUrl.pathname});
      }
    });
    const freshSessionResponse = await freshSessionPage.goto(targetUrl, {
      waitUntil: 'domcontentloaded', timeout: 15000
    });
    assertConfiguratorResponse(freshSessionPage.url(), freshSessionResponse?.status());
    await freshSessionPage.waitForFunction(() =>
      document.documentElement.dataset.publishedConfigurationStatus === 'validated'
      && Boolean(window.CASA_EM_MODULOS_DEBUG), null, {timeout: 30000});
    const freshSessionState = await freshSessionPage.evaluate(() => {
      const {visibilityByEntity, globalSelections, localSelections} = window.CASA_EM_MODULOS_DEBUG.getState();
      return structuredClone({visibilityByEntity, globalSelections, localSelections});
    });
    assert.deepEqual(freshSessionState, {
      visibilityByEntity: initialConfiguratorSessionState.visibilityByEntity,
      globalSelections: initialConfiguratorSessionState.globalSelections,
      localSelections: initialConfiguratorSessionState.localSelections
    }, 'a fresh Configurator session returns to the validated V5 published defaults');
    assert.deepEqual(freshSessionWrites, [], 'loading the fresh Configurator session remains read-only');
    await freshSessionPage.close();
  }
  console.log('M2D_CONFIGURATOR_SESSION_STATE_IS_TRANSIENT ' + JSON.stringify({
    mode, noConfigurationWrites: configurationMutationRequests.length === 0,
    freshSessionDefaults: mode === 'local-http'
  }));

  assert.deepEqual(errors, [], 'browser console must remain clean');
  fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify({
    status: 'PASS',
    mode,
    targetUrl,
    stack,
    sharedSceneContract,
    selectedSceneContract,
    viewerSceneContract,
    viewerSelectionContract,
    viewerKeyboardContract,
    configuratorSceneCssContract,
    viewerSceneCssContract,
    configuratorKeyboardContract,
    configuratorImageFallback,
    configuratorVisibleLayerFallback,
    defaultContract,
    samplePoints: {leftPoint, rightPoint},
    matrix: {offBase, offAfterStone, offAfterMdf, onBase, onAfterMdf, onAfterStone},
    visibilityCases,
    configuratorSessionState: {
      noConfigurationWrites: configurationMutationRequests.length === 0,
      freshSessionDefaults: mode === 'local-http'
    },
    pageErrors: errors
  }, null, 2));

  await browser.close();
})().catch(error => {
  console.error(error);
  process.exit(1);
});


