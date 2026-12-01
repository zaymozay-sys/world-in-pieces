const assert = require('node:assert/strict');
const path = require('node:path');
const { launch } = require('../tools/browser.js');
const url = process.env.WIP_URL || 'file://' + path.join(__dirname, '..', 'index.html#dev-map-village');
(async () => {
  const browser = await launch();
  try {
    for (const width of [320, 390, 1280]) {
      const context = await browser.newContext({viewport:{width,height:844}});
      await context.addInitScript(() => { try { localStorage.setItem('wip-lang', 'ru'); } catch (e) { /* storage unavailable */ } });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(url);
      await page.waitForFunction(() => typeof Profile !== 'undefined' && Profile.data.testX10 === true && typeof MapView !== 'undefined' && !!MapView.map && typeof Screens !== 'undefined' && document.body.classList.contains('mode-map'));
      await page.evaluate(() => {
        Profile.data.wins = 30;
        Profile.data.puzzle = Puzzle.clean({day:Daily.today()});
        Profile.data.challenge = {day:Daily.today(),tries:0};
        Profile.data.daily = {date:Daily.today(),wins:0,questClaimed:false};
        Screens.openToday();
      });
      assert.equal(await page.locator('.today-task').count(),3);
      assert.equal(await page.locator('.today-progress progress').getAttribute('max'),'3');
      assert.equal(await page.locator('.today-progress progress').getAttribute('value'),'0');
      await page.evaluate(() => {
        Profile.data.puzzle.done = true;
        Profile.data.puzzle.stars = 3;
        Profile.data.challenge.tries = World.CH_TRIES;
        Profile.data.daily.wins = Daily.libraryQuest(Profile.data).goal;
        Screens.refresh();
      });
      assert.equal(await page.locator('[data-task="puzzle"]').getAttribute('data-state'),'done');
      assert.equal(await page.locator('[data-task="daily"]').getAttribute('data-state'),'spent');
      assert.equal(await page.locator('[data-task="library"]').getAttribute('data-state'),'ready');
      assert.equal(await page.locator('.today-progress progress').getAttribute('value'),'1');
      assert.equal(await page.locator('[data-today="daily"]').count(),0);
      await page.locator('[data-today="claim"]').click();
      assert.equal(await page.locator('.today-progress progress').getAttribute('value'),'2');
      assert.equal(await page.locator('[data-task="library"]').getAttribute('data-state'),'done');
      assert.equal(await page.locator('.today-task').evaluateAll(es => es.every(e=>e.scrollWidth<=e.clientWidth+2)),true);
      assert.equal(await page.locator('.today-art img').evaluateAll(es => es.every(e=>e.complete && e.naturalWidth>0)),true);
      await page.locator('[data-today="journal"]').click();
      await page.locator('.quest-journal').waitFor({state:'visible'});
      assert.equal(await page.locator('.quest-journal').count(),1);
      assert.deepEqual(errors,[]);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
