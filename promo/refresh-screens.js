// Реальные снимки игры из изолированного тестового профиля; сохранения игроков не затрагиваются.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const dest = path.join(__dirname, 'screens-274');
fs.mkdirSync(dest, { recursive: true });
const game = pathToFileURL(path.join(root, 'index.html')).href;
const promo = pathToFileURL(path.join(root, 'promo.html')).href;
(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  try {
    for (const [name, width, height, hash, scene] of [
      ['map', 1440, 900, 'map-village'],
      ['bag', 1440, 900, 'scr-bag'],
      ['bestiary', 1440, 900, 'scr-best'],
      ['valor', 1440, 900, 'map-village', 'valor'],
      ['herocard', 1440, 900, 'map-village', 'herocard'],
      ['dungeon', 1440, 900, 'map-village', 'tower'],
      ['townhall', 1440, 900, 'map-village', 'village'],
      ['tavern', 1440, 900, 'map-village', 'tavern'],
      ['alchemist', 1440, 900, 'map-village', 'alchemist'],
      ['market', 1440, 900, 'map-village', 'market'],
      ['battle', 1440, 900, 'fight-wolf-3-solo'],
      ['battle-phone', 390, 844, 'fight-wolf-3-solo']
    ]) {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width < 500 ? 2 : 1, hasTouch: width < 500, locale: 'ru-RU', reducedMotion: 'reduce' });
      await ctx.addInitScript(() => { localStorage.setItem('wip-lang', 'ru'); localStorage.setItem('wip-battle-dock', 'new'); });
      const page = await ctx.newPage(), errors = [];
      page.on('pageerror', err => errors.push(err.message));
      await page.goto(game + '#dev-' + hash);
      await page.waitForFunction(() => typeof Profile !== 'undefined' && Profile.data.testX10 === true && typeof MapView !== 'undefined' && !!MapView.map, null, { timeout: 40000 });
      await page.waitForTimeout(1400);
      if (scene) {
        await page.evaluate(id => { Screens.close(); if (id === 'tower') MapView.devEnterTower(5); else Screens.open(id); }, scene);
        if (scene !== 'tower') await page.waitForFunction(id => Screens.isOpen && Screens.screen === id, scene);
        else await page.waitForFunction(() => MapView.map.kind === 'tower');
      }
      if (hash.startsWith('fight')) await page.waitForFunction(() => document.body.classList.contains('mode-battle'));
      await page.waitForTimeout(2200);
      await page.evaluate(() => document.fonts.ready);
      assert.deepEqual(errors, [], name);
      await page.screenshot({ path: path.join(dest, name + '.jpg'), type: 'jpeg', quality: 95, animations: 'disabled' });
      await ctx.close();
      console.log('Снимок:', name);
    }
    for (const width of [360, 390, 1440]) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const page = await ctx.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(promo);
      await page.evaluate(() => document.fonts.ready);
      for (const lang of ['ru', 'en']) {
        if (lang === 'en') await page.locator('.promo-nav-lang').click();
        assert.equal(await page.locator('html').getAttribute('lang'),lang);
        const root = page.locator('#promo-' + (lang === 'ru' ? 'russian' : 'english'));
        assert.equal(await root.isVisible(), true);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, lang + ' ' + width);
        const shots = root.locator('img[src*="screens-274/"]');
        assert.ok(await shots.count() >= 12, lang + ': missing screenshots');
        for (let i = 0; i < await shots.count(); i++) {
          const image = shots.nth(i);
          await image.scrollIntoViewIfNeeded();
          await image.evaluate(im => im.decode());
          assert.ok(await image.evaluate(im => im.naturalWidth > 0));
        }
        const image = shots.first(); await image.click();
        await page.waitForFunction(() => document.querySelector('#lb img').naturalWidth > 0);
        assert.equal(await page.locator('#lb').getAttribute('aria-hidden'), 'false');
        await page.locator('.lb-plus').click();
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#lb').getAttribute('aria-hidden'), 'true');
      }
      assert.deepEqual(errors, []);
      await ctx.close();
      console.log('Промо: русский и английский, ' + width + 'px — OK');
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
