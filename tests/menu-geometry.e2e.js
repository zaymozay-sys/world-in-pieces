'use strict';
const assert = require('node:assert/strict');
const {launch} = require('../tools/browser.js');
const check = require('./control-overlap.cjs');
const base = process.env.WIP_URL || 'http://127.0.0.1:8126/index.html';

(async () => {
  const browser = await launch();
  try {
    for (const dock of ['old','new']) {
      const ctx = await browser.newContext({viewport:{width:320,height:568},hasTouch:true, reducedMotion:'reduce'});
      await ctx.addInitScript(mode => localStorage.setItem('wip-battle-dock',mode),dock);
      const page = await ctx.newPage();
      await page.goto(base+'#dev-fight-wolf-1-solo');
      await page.waitForSelector('#board .tile');
      for (const [width,height] of [[320,568],[390,844],[568,320],[844,390],[768,1024]]) {
        await page.setViewportSize({width,height});
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const more = page.locator('#more');
        if (!await more.isVisible()) await page.locator('#dock-menu').click();
        await more.click();
        const menu = page.locator('#more-menu');
        await menu.waitFor({state:'visible'});
        const r = await menu.boundingBox();
        assert.ok(r.x>=0 && r.y>=0 && r.x+r.width<=width+1 && r.y+r.height<=height+1, JSON.stringify(r));
        for (const selector of ['#more-menu','.bar']) {
          const problems = await page.evaluate(check,selector);
          assert.deepEqual(problems,[],[dock,width,height,selector,...problems].join(' '));
        }
        await page.evaluate(() => document.body.click());
        console.log(dock,width,height,'OK');
      }
      await ctx.close();
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode=1; });
