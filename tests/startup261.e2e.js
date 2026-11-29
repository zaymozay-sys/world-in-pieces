// Запуск с настоящей заставкой, а не с обходом для Playwright.
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch } = require('../tools/browser.js');
const base = process.env.WIP_URL || 'file://' + path.join(__dirname, '..', 'index.html');
(async () => {
  const b = await launch();
  try {
    for (const viewport of [{width: 390, height: 844}, {width: 1366, height: 768}]) {
      const ctx = await b.newContext({viewport, reducedMotion: 'no-preference'});
      const p = await ctx.newPage(), errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.goto(base + '#splash');
      await p.waitForFunction(() => typeof MapView !== 'undefined' && !!MapView.map);
      await p.locator('#splash').waitFor({state: 'detached', timeout: 20000});
      assert.deepEqual(errors, []);
      await ctx.close();
    }
    const ctx = await b.newContext({viewport: {width: 390, height: 844}});
    await ctx.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (...args) {
        if (this.classList.contains('splash-fx')) throw new Error('Canvas unavailable');
        return orig.apply(this, args);
      };
    });
    const p = await ctx.newPage();
    await p.goto(base + '#splash');
    await p.waitForFunction(() => typeof MapView !== 'undefined' && !!MapView.map);
    await p.locator('#splash').waitFor({state: 'detached', timeout: 20000});
    await ctx.close();
    console.log('2.6.1: запуск с заставкой и аварийное завершение — OK');
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
