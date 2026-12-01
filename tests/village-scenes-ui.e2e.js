// Проверка оформления деревни и операций банка в изолированном профиле.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { launch } = require('../tools/browser.js');
const URL = process.env.WIP_URL || 'file://' + path.join(__dirname, '..', 'index.html#dev-map-village');
const scenes = ['tavern', 'mill', 'lighthouse', 'library', 'artistWorkshop', 'jeweler', 'junker', 'kennel', 'alchemist', 'market', 'village', 'arena', 'bank', 'valor', 'best'];
const screenshots = new Set(['tavern', 'library', 'alchemist', 'kennel', 'bank', 'arena', 'valor', 'jeweler', 'artistWorkshop']);
(async () => {
  const browser = await launch();
  try {
    for (const width of [390, 1280]) {
      const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 500 });
      const p = await ctx.newPage(), errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.goto(URL);
      await p.waitForFunction(() => typeof Profile !== 'undefined' && Profile.data.testX10 === true && typeof MapView !== 'undefined' && !!MapView.map && document.body.classList.contains('mode-map'));
      await p.evaluate(() => { Profile.data.wins = 100; Profile.data.xp = Hero.totalFor(51); Profile.data.coins = 100000; });
      const colors = new Set();
      for (const scene of scenes) {
        await p.evaluate(id => { Screens.close(); Screens.open(id); }, scene);
        const modal = p.locator('.scene-theme[data-scene="' + scene + '"]');
        await modal.waitFor({ state: 'visible' });
        colors.add(await modal.evaluate(el => getComputedStyle(el).getPropertyValue('--scene-accent').trim()));
        assert.equal(await modal.locator('header .close').count(), 1);
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
        if (screenshots.has(scene) && process.env.CI) {
          const dir = path.join(__dirname, '..', 'test-results', 'ui-scenes');
          fs.mkdirSync(dir, { recursive: true });
          await p.screenshot({ path: path.join(dir, scene + '-' + width + '.png') });
        }
      }
      assert.equal(colors.size, scenes.length);
      await p.evaluate(()=>{Screens.close();Screens.open('village');});
      await p.locator('[data-tab="build"]').click();
      assert.equal(await p.locator('.town-overview progress').getAttribute('value'),String(await p.evaluate(()=>Village.IDS.reduce((n,id)=>n+Village.lvl(Profile.data.village,id),0))));
      assert.equal(await p.locator('.vg-card').count(),5);
      await p.locator('[data-tab="wardrobe"]').click();
      assert.equal(await p.locator('.town-wardrobe .town-art img[src*="frame-"]').count(),6);
      await p.locator('[data-tab="crafts"]').click();
      assert.equal(await p.locator('.town-craft').count(),3);
      await p.evaluate(()=>{Profile.data.crafts.mill.at=Date.now()-Crafts.HOUR;Screens.refresh();});
      assert.equal(await p.locator('[data-town-craft="mill"]').getAttribute('data-town-state'),'active');
      assert.equal(await p.locator('[data-town-craft="mill"] progress').getAttribute('max'),String(3*3600000));
      await p.locator('[data-tab="home"]').click();
      assert.equal(await p.locator('.home-slot').count(),6);
      await p.locator('[data-tab="mail"]').click();
      assert.equal(await p.locator('.letter').count(),await p.locator('.letter .town-art img').count());
      await p.locator('[data-tab="build"]').click();
      // Бестиарий: реальный изолированный профиль с двумя открытыми видами.
      await p.evaluate(() => {
        Screens.close();
        Profile.data.seen.rat = 3; Profile.data.seen.wolf = 3;
        Profile.data.bestiary.rat = { wins: 7, tier: 3 };
        Profile.data.bestiary.wolf = { wins: 2, tier: 3 };
        Screens.openBestiary();
      });
      await p.locator('.beast-catalog-banner').waitFor({state:'visible'});
      assert.equal(await p.locator('.beast-catalog-banner [role="progressbar"]').count(),1);
      assert.equal(await p.locator('.beast-side [role="progressbar"]').count(),1);
      assert.ok(await p.locator('.beast-catalog-banner').evaluate(e=>getComputedStyle(e).backgroundImage.includes('bestiary-journal-cover.webp')));
      await p.evaluate(async()=>{const im=new Image();im.src=Art.url('ui/bestiary-journal-cover');await im.decode();if(im.naturalWidth<1000)throw Error('bestiary cover missing');});
      assert.equal(await p.locator('.beast-list .beast[data-species] .beast-entry-state').count(),await p.locator('.beast-list .beast[data-species]').count());
      if(process.env.CI) { const dir=path.join(__dirname,'..','test-results','bestiary-journal');fs.mkdirSync(dir,{recursive:true});await p.screenshot({path:path.join(dir,'catalog-'+width+'.png'),animations:'disabled'}); }
      const wolfName=await p.evaluate(()=>Bestiary.MONSTERS.wolf.name);
      const search=p.locator('[data-bq]');
      await search.fill(wolfName);
      assert.equal(await p.locator('.beast-list [data-species="wolf"]').count(),1);
      assert.equal(await p.locator('.beast-list [data-species="rat"]').count(),0);
      await p.evaluate(()=>Screens.openBestiary('rat',3));
      await p.locator('.beast-legend-head').waitFor({state:'visible'});
      assert.equal(await p.locator('.beast-name').textContent(),await p.evaluate(()=>Bestiary.MONSTERS.rat.name));
      assert.equal(await p.locator('.beast-stat-grid .beast-stat-tile').count(),4);
      await p.locator('.beast-portrait-art').evaluate(async e=>{await e.decode();if(e.naturalWidth<=0)throw Error('portrait missing');});
      await p.locator('.beast-figure img').evaluate(async e=>{await e.decode();if(e.naturalWidth<=0)throw Error('figure missing');});
      assert.ok(await p.locator('.beast-drop').count());
      assert.equal(await p.locator('.beast-drop').count(),await p.locator('.beast-drop-meter').count());
      assert.equal(await p.locator('[data-show="1"]').count(),1);
      assert.match(await p.locator('.beast-page-index').textContent(),/^\d+ \/ \d+$/);
      if(process.env.CI) { const dir=path.join(__dirname,'..','test-results','bestiary-journal');fs.mkdirSync(dir,{recursive:true});await p.screenshot({path:path.join(dir,'creature-'+width+'.png'),animations:'disabled'}); }
      await p.locator('[data-bback]').click();
      assert.equal(await p.locator('[data-bq]').inputValue(),'');
      assert.equal(await p.locator('.beast-list [data-species="rat"]').count(),1);
      await p.locator('.beast-list [data-species="wolf"]').click();
      await p.locator('[data-bstep="1"]').click();
      assert.ok(await p.locator('.beast-name').textContent());
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
      assert.deepEqual(errors,[]);

      // Сундуки: реальные состояния и выбранная карточка, без получения наград.
      await p.evaluate(()=>{Screens.close();Profile.data.chestOpened=true;Profile.data.xkeys={ruby:true};Profile.data.xchests={};Profile.data.diary=false;Profile.data.breath=false;Screens.openChest('emerald');});
      await p.locator('.chest-modal').waitFor({state:'visible'});
      assert.equal(await p.locator('.chest-track-card').count(),4);
      assert.equal(await p.locator('[data-chest-kind="sapphire"]').getAttribute('data-chest-state'),'opened');
      assert.equal(await p.locator('[data-chest-kind="ruby"]').getAttribute('data-chest-state'),'key');
      assert.equal(await p.locator('[data-chest-kind="emerald"]').getAttribute('aria-current'),'true');
      assert.equal(await p.locator('[data-chest-kind="obsidian"]').getAttribute('data-chest-state'),'blocked');
      assert.equal(await p.locator('.chest-track-art img').count(),4);
      assert.equal(await p.locator('.chest-modal .tip-box p').evaluate(e=>getComputedStyle(e).webkitLineClamp==='none'&&e.scrollHeight<=e.clientHeight+2),true);
      if(process.env.CI){const dir=path.join(__dirname,'..','test-results','ui-scenes');fs.mkdirSync(dir,{recursive:true});await p.screenshot({path:path.join(dir,'chests-'+width+'.png'),animations:'disabled'});}
      await p.evaluate(async()=>{const im=new Image();im.src=Art.url('ui/medal-tactician');await im.decode();if(im.naturalWidth<400)throw Error('tactician medal missing');});
      await p.evaluate(()=>{Screens.close();Screens.open('valor');});
      assert.equal(await p.locator('[data-medal="style:tactician"] img').count(),1);
      await p.locator('[data-medal="style:tactician"]').click();
      assert.equal(await p.locator('.medal-detail-art img').count(),1);
      if(process.env.CI){const dir=path.join(__dirname,'..','test-results','ui-scenes');fs.mkdirSync(dir,{recursive:true});await p.screenshot({path:path.join(dir,'tactician-'+width+'.png'),animations:'disabled'});}
      await p.evaluate(()=>Screens.close());
      await p.evaluate(() => { Screens.close(); Screens.open('tavern'); });
      const lottery = p.locator('.tavern-lottery');
      assert.equal(await lottery.locator('.tavern-ticket-art svg').count(), 1);
      assert.equal(await lottery.evaluate(e => e.scrollWidth <= e.clientWidth + 2), true);
      assert.ok(await p.locator('[data-quest-state]').count());
      assert.equal(await p.locator('[data-quest-state]').count(),await p.locator('[data-quest-state] .tavern-quest-state .village-state-icon').count());
      assert.equal(await p.locator('[data-quest-state]').evaluateAll(es => es.every(e => e.scrollWidth <= e.clientWidth + 2)), true);
      assert.equal(await p.locator('[data-buy-ticket]').count(), Number(await p.evaluate(() => Daily.canBuyTicket(Profile.data))));

      await p.evaluate(() => { Screens.close(); Stones.add(Profile.stones(), 4, 5); Screens.open('jeweler'); });
      assert.equal(await p.locator('.jew-stone .jew-stone-art').count(), 10);
      await p.locator('[data-cut-color="4"]').click();
      const cut = p.locator('[data-cut-do]:enabled').first();
      const uid = await cut.getAttribute('data-cut-do');
      assert.ok(await p.locator('.jew-cut .jew-compare em').count());
      assert.equal(await p.locator('.jew-row').evaluateAll(es=>es.every(e=>e.scrollWidth<=e.clientWidth+2)),true);
      if(process.env.CI) { const dir=path.join(__dirname,'..','test-results','ui-scenes');fs.mkdirSync(dir,{recursive:true});await p.screenshot({path:path.join(dir,'jeweler-selected-'+width+'.png')}); }
      const beforeCut = await p.evaluate(()=>Profile.stones().bag[4]);
      await cut.click();
      assert.equal(await p.evaluate(uid=>Profile.item(uid).cut,uid),4);
      assert.equal(await p.evaluate(()=>Profile.stones().bag[4]),beforeCut-1);
      await p.locator('[data-tab="seals"]').click();
      const seals = await p.evaluate(()=>Profile.stones().seals[4]);
      await p.locator('[data-seal-make="4"]').click();
      assert.equal(await p.evaluate(()=>Profile.stones().seals[4]),seals+1);
      await p.locator('[data-tab="sell"]').click();
      const beforeSell = await p.evaluate(()=>({n:Profile.stones().bag[4],coins:Profile.data.coins}));
      await p.locator('[data-gem-sell="4"]').click();
      assert.equal(await p.evaluate(()=>Profile.stones().bag[4]),beforeSell.n-1);
      assert.ok(await p.evaluate(()=>Profile.data.coins)>beforeSell.coins);
      await p.evaluate(() => { Screens.close(); Screens.open('artistWorkshop'); });
      assert.equal(await p.locator('.artist-rune .rune-icon').count(),await p.evaluate(()=>Runes.SHOP.length));
      assert.equal(await p.locator('.artist-rune-effect').count(),await p.evaluate(()=>Runes.SHOP.length));
      assert.equal(await p.locator('.artist-stone').count(),10);
      assert.equal(await p.locator('.artist-rune').evaluateAll(es=>es.every(e=>e.scrollWidth<=e.clientWidth+2)),true);
      const runeBuy=p.locator('[data-buy-rune="rune-might"]:enabled');
      const runeBefore=await p.evaluate(()=>Profile.rune('rune-might'));
      await runeBuy.click();
      assert.equal(await p.evaluate(()=>Profile.rune('rune-might')),runeBefore+1);
      await p.evaluate(()=>{Profile.addRune('rune-might');Screens.close();Screens.open('artistWorkshop');});
      const twinBefore=await p.evaluate(()=>Profile.rune('rune-might2'));
      const mightBefore=await p.evaluate(()=>Profile.rune('rune-might'));
      await p.locator('[data-fuse]:enabled').click();
      assert.equal(await p.evaluate(()=>Profile.rune('rune-might2')),twinBefore+1);
      assert.equal(await p.evaluate(()=>Profile.rune('rune-might')),mightBefore-2);
      const punchBefore=await p.evaluate(()=>Profile.stones().punch);
      await p.locator('[data-buy-punch]:enabled').click();
      assert.equal(await p.evaluate(()=>Profile.stones().punch),punchBefore+1);
      await p.evaluate(() => { Screens.close(); Screens.open('alchemist'); });
      const shelf = p.locator('.alch-shelf');
      assert.ok(await shelf.locator('[data-alch-state]').count());
      assert.equal(await shelf.locator('[data-alch-state]').count(),await shelf.locator('.alch-status .village-state-icon').count());
      assert.equal(await shelf.locator('.sh-card').evaluateAll(es => es.every(e => e.scrollWidth <= e.clientWidth + 2)), true);
      const increment = shelf.locator('[data-sh="inc"]:enabled').first();
      await increment.click();
      assert.equal(await p.locator('.sh-basket .sh-line').count(), 1);
      await p.locator('.sh-basket [data-sh="clear"]').click();
      assert.equal(await p.locator('.sh-basket.empty').count(), 1);
      const expectedPet=await p.evaluate(()=>{
        Screens.close(); Profile.data.pet=Pets.makePet('wolf',5); Profile.data.pet.trust=65; Profile.setPetChoice('tamed'); const pet=Profile.pet(),f=Pets.petFighter(pet);
        Screens.open('kennel');
        return {hp:Math.round(f.max*Pets.boardHp(pet)),hit:Pets.petAttackAmount(f),trust:Pets.trustOf(pet)};
      });
      await p.locator('[data-tab="pet"]').click();
      const metrics=p.locator('.pet-metrics');
      assert.equal(await metrics.locator('.pet-metric').count(),6);
      assert.equal(await metrics.locator('[data-pet-stat="health"] b').textContent(),String(expectedPet.hp));
      assert.equal(await metrics.locator('[data-pet-stat="power"] b').textContent(),'≈ '+expectedPet.hit);
      assert.equal(Number(await metrics.locator('[data-pet-stat="trust"] progress').getAttribute('value')),expectedPet.trust);
      assert.equal(await metrics.locator('.ui-stat-icon').count(),2);
      assert.ok(await p.locator('.pet-item-card .pet-item-art img').count()>=6);
      assert.equal(await metrics.evaluate(e=>e.scrollWidth<=e.clientWidth+2),true);
      assert.equal(await p.locator('.pet-overview + .pet-diary').count(),1);
      assert.equal(await p.locator('[data-k-choose="tamed"]').getAttribute('aria-pressed'),'true');
      if (process.env.CI) {
        const dir = path.join(__dirname, '..', 'test-results', 'ui-scenes');
        fs.mkdirSync(dir, { recursive: true });
        await p.screenshot({ path: path.join(dir, 'kennel-active-' + width + '.png') });
      }
      await p.locator('[data-tab="care"]').click();
      assert.ok(await p.locator('[data-k-repair]').count());
      assert.equal(await p.locator('[data-kennel-kind="activity"] .kennel-art img').count(),6);
      assert.equal(await p.locator('[data-kennel-kind="treat"] .kennel-art img').count(),4);
      assert.equal(await p.locator('.kennel-illustrated').evaluateAll(es=>es.every(e=>e.scrollWidth<=e.clientWidth+2)),true);
      await p.evaluate(()=>{Profile.data.eggs={griffin:1};Screens.refresh();});
      await p.locator('[data-tab="egg"]').click();
      assert.equal(await p.locator('[data-kennel-kind="egg"] .kennel-art img').count(),1);
      await p.evaluate(()=>{Profile.data.incubator={egg:'griffin',left:2};Screens.refresh();});
      assert.equal(await p.locator('.kennel-hatch-progress').getAttribute('value'),'3');
      // Regression: leaving the companion at home must not calculate active-pet stats.
      await p.locator('[data-tab="pet"]').click();
      await p.locator('[data-k-choose="none"]').click();
      assert.equal(await p.locator('.pet-metrics').count(), 0);
      assert.equal(await p.evaluate(() => Profile.pet()), null);
      await p.locator('[data-tab="care"]').click();
      assert.equal(await p.locator('[data-k-repair]').count(), 0);
      await p.locator('[data-tab="pet"]').click();
      await p.locator('[data-k-choose="tamed"]').click();
      assert.equal(await p.locator('.pet-metric').count(), 6);
      assert.equal(await p.locator('[data-pet-stat="health"] b').textContent(), String(expectedPet.hp));
      assert.deepEqual(errors, []);

      await p.evaluate(() => { Screens.close(); Screens.open('arena'); });
      await p.locator('[data-tab="shadows"]').click();
      const versus = p.locator('.arena-versus');
      assert.equal(await versus.locator('.arena-fighter').count(),2);
      assert.equal(await versus.locator('[data-side="hero"] .arena-fighter-level b').textContent(),String(await p.evaluate(()=>Profile.level())));
      assert.equal(await versus.locator('[data-side="opponent"] .arena-fighter-level b').textContent(),String(await p.evaluate(()=>Profile.data.arena.next.level)));
      assert.equal(await p.locator('[data-arena-metric="reward"] b').textContent(),await p.evaluate(()=>Math.max(0,World.ARENA_DAILY-Profile.data.arena.fights)+'/'+World.ARENA_DAILY));
      assert.equal(await versus.evaluate(e=>e.scrollWidth<=e.clientWidth+2),true);
      assert.equal(await p.locator('.arena-rank-panel').evaluate(e=>e.scrollWidth<=e.clientWidth+2),true);
      await p.locator('[data-tab="daily"]').click();
      assert.equal(await p.locator('.arena-foe .arena-fig').count(),1);
      await p.locator('[data-tab="results"]').click();
      assert.equal(await p.locator('.arena-rank').count(),1);
      await p.locator('[data-tab="shadows"]').click();
      assert.equal(await p.locator('[data-arena="fight"]').count(),1);
      await p.evaluate(() => { Screens.close(); Screens.open('bank'); });
      const cap = await p.evaluate(() => Bank.capFor(Hero.priceScale(Profile.level())));
      assert.equal(Number(await p.locator('.bank-limit .money').getAttribute('data-n')), cap);
      const before = await p.evaluate(() => ({ dep: Profile.data.bank.dep, coins: Profile.data.coins }));
      assert.equal(Number(await p.locator('[data-bank-fund="wallet"] .money').getAttribute('data-n')),before.coins);
      assert.equal(Number(await p.locator('[data-bank-fund="room"] .money').getAttribute('data-n')),cap-before.dep);
      assert.equal(await p.locator('.bank-account').evaluate(e=>e.scrollWidth<=e.clientWidth+2),true);
      const button = p.locator('.bank-buttons [data-bank="dep"]:enabled').first();
      const n = Number(await button.getAttribute('data-n'));
      await button.click();
      const after = await p.evaluate(() => ({ dep: Profile.data.bank.dep, coins: Profile.data.coins }));
      assert.equal(after.dep, before.dep + n);
      assert.equal(after.coins, before.coins - n);
      assert.equal(Number(await p.locator('.bank-balance .money').getAttribute('data-n')), after.dep);
      assert.equal(Number(await p.locator('[data-bank-fund="wallet"] .money').getAttribute('data-n')),after.coins);
      await p.locator('[data-bank="wd"]:enabled').last().click();
      assert.equal(await p.evaluate(()=>Profile.data.bank.dep),0);
      assert.equal(await p.evaluate(()=>Profile.data.coins),after.coins+after.dep);
      assert.deepEqual(errors, []);
      await ctx.close();
      console.log(`Деревня: ${scenes.length} окон, банк, ${width}px — OK`);
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
