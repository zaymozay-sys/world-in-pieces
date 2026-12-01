// Итого боя: победа и поражение в двух размерах экрана.
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch } = require('../tools/browser.js');
const base = process.env.WIP_URL || 'file://' + path.join(__dirname, '..', 'index.html');
(async () => {
  const browser = await launch();
  try {
    for (const width of [390, 1280]) {
      for (const outcome of ['win', 'loss']) {
        const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 500 });
        const p = await ctx.newPage(), errors = [];
        p.on('pageerror', e => errors.push(e.message));
        await p.goto(base + '#dev-result-' + outcome);
        const panel = p.locator('.battle-result.result-' + outcome);
        await panel.waitFor({ state: 'visible', timeout: 20000 });
        assert.equal(await panel.locator('.result-metric').count(), 4);
        assert.equal(await panel.locator('.rw-title').count(), 1);
        assert.equal(await panel.locator('.result-emblem svg').count(), 1);
        // Actual presentation helper, deterministic even if this test battle does not level up.
        const lv = await p.evaluate(() => {
          const box = document.createElement('div');
          box.innerHTML = levelUpRewardHtml(10, 11, ['Spell'], ['Building']);
          return {title:box.querySelector('.level-seal')?.textContent, stats:box.querySelectorAll('.level-stat-grid > div').length, unlocks:box.querySelectorAll('.level-unlock').length, empty:levelUpRewardHtml(11,11)};
        });
        assert.equal(lv.title, '11'); assert.equal(lv.stats, 2); assert.ok(lv.unlocks >= 2); assert.equal(lv.empty, '');
        for (const group of await panel.locator('.result-reward-group').all()) {
          assert.ok(await group.locator('h4').count());
          assert.ok(await group.locator('.loot-chip').count());
        }
        assert.equal(await panel.locator('.to-map').count(), 1);
        if (await panel.locator('.rw-block').count()) {
          const progress = panel.locator('.result-xp progress').first();
          assert.ok(await progress.count());
          const n = Number(await progress.getAttribute('value'));
          assert.ok(n >= 0 && n <= 100);
        }
        if (outcome === 'win') {
          // Детерминированная проверка независимо от случайной добычи.
          await p.evaluate(() => {
            const button = document.createElement('button'); button.type = 'button'; button.className = 'loot-chip'; button.dataset.rkind = 'essence'; button.dataset.rtier = '6'; button.textContent = 'Essence';
            document.querySelector('.battle-result .result-panel').prepend(button);
          });
          await panel.locator('[data-rkind="essence"][data-rtier="6"]').first().click();
          const card = p.locator('.resource-info-back .res-card');
          await card.waitFor({state:'visible'});
          assert.ok(await card.locator('.lc-ico').count());
          assert.equal(await card.locator('[data-rc]').evaluate(e => { const r=e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); }), true);
          await card.locator('[data-rc]').click();
          await card.waitFor({state:'detached'});
          assert.equal(await panel.isVisible(),true);
          await p.evaluate(() => document.querySelector('.battle-result .result-panel > button[data-rkind="essence"]')?.remove());
        }
        const more = panel.locator('.rw-more-btn');
        if (await more.count()) {
          await more.click();
          assert.equal(await more.getAttribute('aria-expanded'), 'true');
          const details = panel.locator('.rw-more');
          assert.equal(await details.locator('.analysis').isVisible(), false);
          assert.equal(await details.locator('.battle-log').isVisible(), false);
          const box = await details.boundingBox();
          assert.ok(box.height <= 180, 'Лишняя высота подробностей: '+box.height);
          const buttons = details.locator('.result-actions .result-action');
          assert.ok(await buttons.count() >= 2);
          assert.equal(await buttons.locator('svg').count(), await buttons.count());
          await buttons.first().click();
          assert.equal(await details.locator('.analysis').isVisible(), true);
          assert.ok(await details.locator('.analysis li').count() >= 6);
          await buttons.first().click();
          assert.equal(await details.locator('.analysis').isVisible(), false);
          await buttons.nth(1).click();
          assert.equal(await details.locator('.battle-log').isVisible(), true);
          await buttons.nth(1).click();
          assert.equal(await details.locator('.battle-log').isVisible(), false);
        }
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
        assert.deepEqual(errors, []);
        await ctx.close();
        console.log(`Результат ${outcome}, ${width}px: OK`);
      }
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
