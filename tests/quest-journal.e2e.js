// Проверка сводного журнала: состояния, навигация, отсутствие удалённой выдачи награды.
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch } = require('../tools/browser.js');
const URL = process.env.WIP_URL || 'file://' + path.join(__dirname, '..', 'index.html#dev-map-village');
(async () => {
  const browser = await launch();
  try {
    for (const width of [390, 1280]) {
      const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 500 });
      const p = await ctx.newPage(), errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.goto(URL);
      await p.waitForFunction(() => typeof Profile !== 'undefined' && Profile.data.testX10 === true && typeof MapView !== 'undefined' && !!MapView.map && document.body.classList.contains('mode-map'));
      // Фильтры не меняют мир, а выбранные настройки остаются в браузере.
      await p.locator('#m-more').click();
      await p.locator('#mm-map-filters').click();
      const ordinary = p.locator('#mm-sub-map [data-map-filter="ordinary"]');
      assert.equal(await ordinary.getAttribute('aria-pressed'),'true');
      const before = await p.evaluate(() => MapView.map.spawns.length);
      await ordinary.click();
      assert.equal(await ordinary.getAttribute('aria-pressed'),'false');
      assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('wip-map-filters')).ordinary),true);
      assert.equal(await p.evaluate(() => MapView.map.spawns.length),before);
      assert.equal(await p.locator('#map-view.hide-map-ordinary').count(),1);
      const icons = p.locator('#l-mon .mon:not(.boss):not(.elite):not(.rare):not(.next-step):not(.want):not(.next-glow)');
      if (await icons.count()) assert.equal(await icons.first().evaluate(e => getComputedStyle(e).display),'none');
      await p.locator('#mm-sub-map [data-map-filter="all"]').click();
      assert.equal(await ordinary.getAttribute('aria-pressed'),'true');
      assert.equal(await p.locator('#map-view.hide-map-ordinary').count(),0);
      await p.locator('#m-more').click();
      // Вход в другую местность показывает название, не перекрывая управление.
      await p.evaluate(() => {
        const c = MapView.map.cells.find(c => c.d > HexMap.VILLAGE_R && c.terrain === 'forest' && HexMap.passable(MapView.map,c.idx));
        if (!c) throw Error('Нет леса для проверки');
        MapView.devTeleport(c.idx);
      });
      await p.locator('.region-banner.show').waitFor();
      assert.equal(await p.locator('.region-banner').innerText(),await p.evaluate(() => HexMap.TERRAIN.forest.name));
      assert.equal(await p.locator('.region-banner').evaluate(e => getComputedStyle(e).pointerEvents),'none');
      await p.evaluate(() => MapView.devTeleport(HexMap.center(MapView.map)));
      await p.evaluate(()=>{Chron.add(Profile.data,'win',1);Chron.add(Profile.data,'level',5);document.querySelector('#m-log').click();});
      const atlas=p.locator('.jr-card');
      await atlas.waitFor({state:'visible'});
      assert.equal(await atlas.locator('.jr-cover progress').getAttribute('max'),'100');
      assert.equal(await atlas.locator('.jr-grid .jr-section').count(),4);
      assert.equal(await atlas.locator('.jr-grid .jr-bars:not(.jr-wins) .jr-row').count(),10);
      assert.ok(await atlas.locator('.jr-event[data-event="level"] img').count());
      assert.equal(await atlas.evaluate(e=>e.scrollWidth<=e.clientWidth+2 && e.getBoundingClientRect().top>=0),true);
      await atlas.locator('[data-act="close"]').click();
      assert.equal(await atlas.count(),0);
      await p.evaluate(() => {
        Profile.data.accepted = { 'first-blood': true }; Profile.data.quests = {}; Profile.data.wins = 0;
        Screens.openQuestJournal();
      });
      assert.equal(await p.locator('.journal-quest').count(), 1);
      assert.equal(await p.locator('.journal-quest progress').getAttribute('value'), '0');
      assert.equal(await p.locator('[data-journal-state="active"] .journal-state .village-state-icon').count(),1);
      assert.equal(await p.locator('.journal-giver-art').count(),1);
      assert.match(await p.locator('.journal-intro').evaluate(e=>getComputedStyle(e,'::before').backgroundImage),/quest-chronicle-seal\.svg/);
      assert.equal(await p.locator('.journal-quest').evaluate(e=>e.scrollWidth<=e.clientWidth+2),true);
      await p.evaluate(() => { Profile.data.wins = 1; Screens.refresh(); });
      await p.locator('.quest-journal [data-tab="ready"]').click();
      assert.equal(await p.locator('.journal-quest.quest-ready').count(), 1);
      assert.equal(await p.locator('[data-journal-state="claimable"]').count(),1);
      assert.equal(await p.locator('.journal-quest [data-claim]').count(), 0);
      assert.equal(await p.evaluate(() => Screens.questPending()), 1);
      await p.locator('.journal-quest [data-quest-locate]').click();
      assert.equal(await p.locator('.quest-journal').count(), 0);
      assert.equal(await p.locator('.coach-ring').count(), 1);
      await p.evaluate(() => { Profile.data.quests['first-blood'] = true; Screens.openQuestJournal(); });
      await p.locator('.quest-journal [data-tab="done"]').click();
      assert.equal(await p.locator('.journal-quest.is-done').count(), 1);
      assert.equal(await p.locator('[data-journal-state="received"]').count(),1);
      await p.evaluate(()=>{Profile.data.accepted['fest-1']=true;Screens.refresh();});
      assert.equal(await p.locator('[data-chain="fest-"] progress').getAttribute('max'), '3');
      assert.equal(await p.locator('.journal-story-path progress').getAttribute('max'),'5');
      assert.equal(await p.locator('.journal-story-path .journal-story-steps>span').count(),5);
      assert.equal(await p.locator('.journal-story-steps>span.locked').evaluateAll(els=>els.every(e=>!getComputedStyle(e).backgroundImage.includes('shard-'))),true,'Закрытые осколки не раскрывают артефакты');
      assert.equal(await p.locator('[data-chain="fest-"]').getAttribute('open'),null);
      await p.locator('[data-chain="fest-"] summary').click();
      assert.equal(await p.locator('[data-chain="fest-"] [data-chapter-state="active"]').count(),1);
      assert.equal(await p.locator('[data-chain="fest-"] [data-chapter-state="locked"]').count(),2);

      assert.equal(await p.evaluate(() => Screens.questPending()), 0);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      await p.evaluate(()=>{Screens.close();MapView.devEnterTower(3);});
      await p.locator('#goal-strip.dungeon-goal').waitFor({state:'visible'});
      assert.equal(await p.locator('#goal-strip').getAttribute('data-guard'),'false');
      assert.ok((await p.locator('#goal-strip').textContent()).includes('3'));
      await p.evaluate(()=>MapView.devEnterTower(5));
      assert.equal(await p.locator('#goal-strip').getAttribute('data-guard'),'true');
      assert.ok((await p.locator('#goal-strip').textContent()).includes('5'));
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
