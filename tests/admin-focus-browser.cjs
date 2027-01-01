const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({ headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
  try {
    const page = await browser.newPage();
    const root = path.resolve(__dirname, "..");
    await page.setContent(`<!doctype html><html lang="pt-BR"><body>
      <div class="admin-tabs" role="tablist"><button class="admin-tab" role="tab">Etapas</button></div>
      <select aria-label="Tipo"><option>Etapa</option></select>
      <textarea aria-label="Descrição"></textarea>
      <details><summary>Opções</summary></details>
    </body></html>`);
    await page.addStyleTag({ path: path.join(root, "app/admin/admin.css") });
    await page.addStyleTag({ path: path.join(root, "app/ui-theme.css") });
    for (const [theme, color] of [["light", "rgb(104, 77, 30)"], ["dark", "rgb(224, 196, 120)"]]) {
      await page.evaluate(theme => { document.documentElement.dataset.theme = theme; document.activeElement.blur(); }, theme);
      for (const [selector, offset] of [[".admin-tab", "-3px"], ["select", "3px"], ["textarea", "3px"], ["summary", "3px"]]) {
        const control = page.locator(selector);
        await control.focus();
        await page.keyboard.press("Tab");
        await page.keyboard.press("Shift+Tab");
        const ring = await control.evaluate(node => {
          const style = getComputedStyle(node);
          return [node.matches(":focus-visible"), style.outlineStyle, style.outlineColor, style.outlineOffset];
        });
        assert.deepEqual(ring, [true, "solid", color, offset], `${theme} ${selector} keyboard focus`);
      }
    }
    console.log("Admin focus themes: PASS");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
