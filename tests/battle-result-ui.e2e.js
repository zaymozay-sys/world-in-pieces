// Итого боя: победа и поражение в двух размерах экрана.
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch } = require('../tools/browser.js');
const base = process.env.WIP_URL || 'file://' + path.join(__dirname, '..', 'index.html');
(async () => {
  const browser = await launch();
  try {
    for (const width of [320, 390, 1280]) {
      for (const outcome of ['win', 'loss']) {
        const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 500 });
        const p = await ctx.newPage(), errors = [];
        p.on('pageerror', e => errors.push(e.message));
        await p.goto(base + '#dev-result-' + outcome);
        const panel = p.locator('.battle-result.result-' + outcome);
        await panel.waitFor({ state: 'visible', timeout: 20000 });
        assert.equal(await panel.locator('.result-metric').count(), 4);
        assert.equal(await panel.locator('.rw-title').count(), 1);
        assert.equal(await panel.locator('.to-map').count(), 1);
        const emblem=panel.locator('.result-emblem');
        const isBoss=await panel.evaluate(e=>e.classList.contains('result-boss'));
        assert.match(await emblem.evaluate(e=>getComputedStyle(e).backgroundImage),new RegExp('result-'+(isBoss?'boss':outcome==='win'?'victory':'defeat')+'\\.svg'));
        assert.ok(await emblem.evaluate(e=>{const b=e.getBoundingClientRect();return b.width>=44&&b.right<=innerWidth+1;}));
        if (await panel.locator('.rw-block').count()) {
          const progress = panel.locator('.result-xp progress').first();
          assert.ok(await progress.count());
          const n = Number(await progress.getAttribute('value'));
          assert.ok(n >= 0 && n <= 100);
        }
        if (outcome === 'win') {
          // Sandbox battles omit records. Exercise the real result panel with representative rows.
          const records = await panel.locator('.result-panel').evaluate(el => {
            const box = document.createElement('section');
            box.className = 'hm-records';
            box.innerHTML = '<h3>Новые личные рекорды</h3><div><span>⚔ Самый сильный удар</span><b>304 → 360 (+56 · +18,4%)</b></div>' +
              '<div><span>♜ Уровень побеждённого противника</span><b>100 · Впервые</b></div>' +
              '<div><span>✹ Урон за бой</span><b>999999 → 1234567 (+234568 · +23,5%)</b></div>';
            el.prepend(box);
            const h = box.firstChild;
            const size = { titleLines: h.offsetHeight / parseFloat(getComputedStyle(h).lineHeight),
              height: box.offsetHeight, font: parseFloat(getComputedStyle(box.querySelector('b')).fontSize),
              fits: box.scrollWidth <= box.clientWidth + 1 };
            box.remove();
            return size;
          });
          assert.ok(records.titleLines <= 1.05 && records.height <= 185 && records.font <= 16 && records.fits, JSON.stringify(records));
          // Карточка роста: переход через границу цвета открывает магию, но не уже доступные здания.
          await p.evaluate(() => {
            const beforeOpen = Unlocks.openIds(Profile.data);
            if (levelUpCard(10, 10, beforeOpen) !== '') throw Error('Ложное повышение уровня');
            document.querySelector('.battle-result .result-panel').insertAdjacentHTML('afterbegin', levelUpCard(10, 11, beforeOpen));
          });
          const level = panel.locator('.levelup-card').first();
          assert.equal(await level.locator('.levelup-medallion').textContent(), '11');
          assert.equal(await level.locator('.levelup-stat').count(), 2);
          assert.ok(await level.locator('.levelup-unlocks').textContent().then(t => t.length > 0));
          assert.ok(await level.evaluate(e => e.scrollWidth <= e.clientWidth + 1));
          await level.evaluate(e => e.remove());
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
