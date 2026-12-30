// Витрина, фильтры и панель материалов кузницы: без изменения игровых данных.
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch } = require('../tools/browser.js');
const URL = process.env.WIP_URL || 'file://' + path.join(__dirname, '..', 'index.html#dev-map-village');
(async () => {
  const browser = await launch();
  try {
    for (const width of [390, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 500, reducedMotion: 'reduce' });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(URL);
      await page.waitForFunction(() => typeof Profile !== 'undefined' && Profile.data.testX10 === true && typeof MapView !== 'undefined' && !!MapView.map && document.body.classList.contains('mode-map'));
      // Тайник: реальная выдача, компактное окно и значки выданных ресурсов.
      const loot = await page.evaluate(() => {
        const e = MapView.world.events.find(x => x.kind === 'cache');
        if (!e) return null;
        MapView.state.evUsed[e.id] = 0; MapView.showEvent(e);
        const choices=document.querySelectorAll('.discovery-card .discovery-choice').length;
        const illustrated=!!document.querySelector('.discovery-card .discovery-head img');
        const safe=getComputedStyle(document.querySelector('.discovery-choice.safe')).backgroundImage;
        const risky=getComputedStyle(document.querySelector('.discovery-choice.risky')).backgroundImage;
        const coins = Profile.data.coins;
        document.querySelector('#map-card [data-ev="take"][data-mode="safe"]').click();
        const card = document.querySelector('#map-card .mc-compact-loot');
        return {coins:Profile.data.coins-coins, card:!!card, width:card?.getBoundingClientRect().width, choices,illustrated,safe,risky, icons:[...document.querySelectorAll('.mc-loot-item')].every(x=>!!x.querySelector('.mc-loot-icon') && !!x.querySelector('.mc-loot-label'))};
      });
      if (loot) {
        assert.ok(loot.coins > 0 && loot.card && loot.icons);
        assert.equal(loot.choices,2);
        assert.equal(loot.illustrated,true);
        assert.notEqual(loot.safe,loot.risky);
        assert.ok(loot.width <= Math.min(width,420)+1);
        await page.locator('#map-card [data-act="close"]').click();
      }
      const altar=await page.evaluate(()=>{const e=MapView.world.events.find(x=>x.kind==='altar');if(!e)return false;MapView.state.evUsed[e.id]=0;MapView.showEvent(e);return true;});
      if(altar){assert.equal(await page.locator('[data-discovery="altar"] [data-ev="bless"] img').count(),2);await page.locator('#map-card [data-act="close"]').click();}
      await page.evaluate(() => { Profile.data.wins = 25; Profile.data.xp = Hero.totalFor(21); Screens.openLighthouse(); });
      await page.locator('[data-tab="games"]').click();
      assert.equal(await page.locator('.lh-game-card').count(),5);
      assert.equal(await page.locator('.lh-game-card-head img').count(),5);
      const thumbs=await page.locator('.lh-game-card-head img').evaluateAll(async imgs=>{await Promise.all(imgs.map(i=>i.decode()));return imgs.map(i=>i.getAttribute('src'));});
      assert.equal(new Set(thumbs).size,5);
      for(const kind of ['av','mr','td','rp','dg']){
        await page.locator('[data-lhplay="'+kind+'"]').click();
        const room=page.locator('.lh-game-room');
        assert.equal(await room.getAttribute('data-lh-kind'),kind);
        assert.equal(await room.locator('.lh-cell').count(),36);
        assert.ok((await room.locator('.lh-stage').evaluate(e=>getComputedStyle(e).backgroundImage)).includes('lh-board-'+kind+'.webp'));
        assert.ok(await room.locator('.lh-stage').evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.width>200;}));
        if(kind==='av'||kind==='td'){
          const art=room.locator('.lh-gem-art');
          assert.ok(await art.count()>0);
          await art.first().evaluate(e=>e.decode());
        }
        page.once("dialog", dialog => dialog.accept());
        await room.locator('[data-lhquit]').click();
      }
      await page.evaluate(() => Screens.close());
      await page.evaluate(() => { Profile.data.wins = 25; Profile.data.xp = Hero.totalFor(21); Profile.data.coins = 0; Screens.open('forge'); });
      const stations=page.locator('.forge-stations [data-tab]');
      assert.ok(await stations.count()>=2);
      assert.equal(await page.locator('.forge-stations [data-tab] img').count(),await stations.count());
      assert.equal(await page.locator('.forge-stations [aria-pressed="true"]').count(),1);
      for(const station of await stations.all()){
        await station.scrollIntoViewIfNeeded();
        assert.ok(await station.evaluate(b=>{
          const r=b.getBoundingClientRect();
          return r.left>=0 && r.right<=innerWidth+1 && r.height>=44 && b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
        }));
      }
      assert.equal(await page.locator('.forge-scene-banner').count(),1);
      assert.ok(await page.locator('.forge-master-portrait').evaluate(async i=>{await i.decode();return i.naturalWidth>0;}));
      const pick=page.locator('.forge-workshop [data-pick]').first();
      if(await pick.count()){
        await pick.click();
        const comparison=page.locator('.forge-comparing');
        if(await comparison.count()){
          assert.equal(await comparison.locator('.forge-stage-label').count(),2);
          assert.ok(await comparison.evaluate(el=>{const a=el.querySelector('.forge-before').getBoundingClientRect(),b=el.querySelector('.forge-result').getBoundingClientRect();return a.right<=b.left+1&&Math.abs(a.top-b.top)<2;}));
        }
      }
      await page.locator('[data-tab="craft"]').click();
      assert.equal(await page.locator('.forge-stations [data-tab="craft"]').getAttribute('aria-pressed'),'true');
      assert.ok(await page.locator('.craft-unit .forge-cost-label').count()>0);
      assert.ok(await page.locator('.forge-blueprint').count()>0);
      assert.equal(await page.locator('.forge-blueprint-heading').count(),await page.locator('.forge-blueprint').count());
      assert.match(await page.locator('.forge-blueprint').first().evaluate(el=>getComputedStyle(el).backgroundImage),/forge-workbench\.webp/);
      assert.ok(await page.evaluate(async()=>{const i=new Image();i.src=Art.url('ui/forge-workbench');await i.decode();return i.naturalWidth===1200&&i.naturalHeight===800;}));
      if(process.env.CI){
        const fs=require('node:fs'); const dir=path.join(__dirname,'..','test-results','ui-scenes');
        fs.mkdirSync(dir,{recursive:true}); await page.screenshot({path:path.join(dir,'forge-workbench-'+width+'.png')});
      }
      assert.ok(await page.locator('.craft-unit .forge-readiness progress').count() > 0);
      await page.locator('[data-forge-ready]').click();
      assert.equal(await page.locator('.craft-unit').count(), 0);
      await page.locator('[data-forge-ready]').click();
      assert.ok(await page.locator('.craft-unit').count() > 0);
      const material = page.locator('.craft-unit [data-material-find]').first();
      assert.ok(await material.count(), 'Не хватает материалов — доступен поиск');
      const [kind,tier] = (await material.getAttribute('data-material-find')).split(':');
      // Слишком слабые существа не дают ресурс: переход в лавку к нужному цвету.
      await page.evaluate(() => { Profile.data.xp = Hero.totalFor(100); });
      await material.click();
      assert.equal(await page.evaluate(() => Screens.screen),'shop');
      assert.equal(await page.locator('.material-target [data-buy-res="'+kind+'"]').count(),1);
      assert.equal(await page.locator('[data-restier="'+tier+'"]').evaluate(e => e.classList.contains('on')),true);
      await page.evaluate(() => { Profile.data.xp = Hero.totalFor(21); Screens.close(); });
      await page.evaluate(() => Screens.open('shop'));
      assert.equal(await page.locator('.shop-counter-scene').count(),1);
      assert.equal(await page.locator('.shop-sections button img').count(),3);
      assert.ok(await page.locator('.shop-sections button img').evaluateAll(async imgs=>{await Promise.all(imgs.map(i=>i.decode()));return imgs.every(i=>i.naturalWidth>0);}));
      assert.ok(await page.evaluate(async()=>{const keys=['ui/shop-counter','ui/shop-display'];return (await Promise.all(keys.map(async k=>{const i=new Image();i.src=Art.url(k);await i.decode();return i.naturalWidth>0;}))).every(Boolean);}));
      assert.match(await page.locator('.shop-counter-scene').evaluate(e=>getComputedStyle(e).backgroundImage),/shop-counter\.webp/);
      assert.equal(await page.locator('.shop-catalog.shop-grid-view').count(), 1);
      const fold = page.locator(".shop-gear details.catalog-options:not([open]) > summary");
      if(await fold.count()) await fold.click();
      for(const key of ['grid','list','reset']){
        const b=page.locator('[data-shop-view="'+key+'"]');
        assert.ok(await b.getAttribute('aria-label'),'пиктограмма имеет доступное название');
        assert.equal(await b.locator('svg').count(),1);
        const rect=await b.evaluate(e=>({width:e.offsetWidth,height:e.offsetHeight}));
        assert.ok(rect.width>=44&&rect.height>=44,'доступная кнопка вида: '+JSON.stringify({key,...rect}));
      }
      assert.equal(await page.locator('.shop-section:not([hidden])').count(), 1);
      assert.equal(await page.locator('.shop-gear').isVisible(), true);
      await page.locator('[data-shop-section="resources"]').click();
      assert.equal(await page.locator('.shop-resources').isVisible(), true);
      assert.equal(await page.locator('.shop-gear').isVisible(), false);
      await page.locator('[data-shop-section="cons"]').click();
      assert.equal(await page.locator('.shop-cons [data-buy-ammo]').isVisible(), true);
      await page.locator('[data-tab="sell"]').click();
      assert.equal(await page.locator('.shop-cons').isVisible(), true);
      await page.locator('[data-tab="buy"]').click();
      await page.locator('[data-shop-section="gear"]').click();
      await page.locator('[data-catsel="sort"]').selectOption('price');
      const prices = await page.locator('.shop-catalog [data-buy-cat]').evaluateAll(bs => bs.map(b => {
        const [id,tier] = b.dataset.buyCat.split(':');
        return Math.round(Gear.item({id,tier:Number(tier)}).price * Factions.perk(Profile.data.faction,'shop'));
      }));
      assert.ok(prices.length > 0 && prices.every((p,i) => !i || prices[i-1] <= p), 'Сортировка по фактической цене');
      await page.locator('[data-shq]').fill('zzzz-no-such-item');
      assert.equal(await page.locator('.shop-catalog > .card:not([hidden]) [data-buy-cat]').count(),0);
      await page.locator('[data-shop-view="reset"]').click();
      assert.ok(await page.locator('.shop-catalog > .card:not([hidden]) [data-buy-cat]').count() > 0);
      assert.equal(await page.locator('[data-shq]').inputValue(),'');
      assert.equal(await page.locator('[data-catsel="sort"]').inputValue(),'order');
      assert.ok(await page.locator('.shop-product .shop-price').count() > 0);
      assert.ok(await page.locator('.shop-product .shop-comparison').count() > 0);
      const beforeTry = await page.evaluate(() => JSON.stringify([Profile.data.items,Profile.data.loadout,Profile.data.coins]));
      await page.locator('.shop-product [data-tryon]').first().click();
      const dialog = page.locator('.tryon[role="dialog"]');
      assert.equal(await dialog.locator('h3').count(), 1);
      assert.ok(await dialog.evaluate(e => { const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1; }));
      const actionSize = await dialog.locator('[data-act="tryon-close"]').evaluate(e=>({height:e.getBoundingClientRect().height,minHeight:getComputedStyle(e).minHeight}));
      assert.ok(actionSize.height>=43, 'Высота кнопки примерки: '+JSON.stringify(actionSize));
      assert.equal(await page.locator('.tryon-stats').count(),1);
      assert.ok(await page.locator('.tryon-stats tr[data-stat]').count()>0);
      assert.equal(await page.locator('.tryon-stats tr[data-stat] .ui-stat-icon').count(),await page.locator('.tryon-stats tr[data-stat]').count(),'Все строки сравнения имеют оригинальные значки');
      await page.locator('[data-act="tryon-close"]').click();
      assert.equal(await page.evaluate(() => JSON.stringify([Profile.data.items,Profile.data.loadout,Profile.data.coins])), beforeTry);
      assert.ok(await page.locator('.shop-product .shop-unavailable').count() > 0, 'Нет монет — понятное объяснение');
      const unavailable=await page.locator('.shop-product button.primary:disabled').first().evaluate(e=>{const c=getComputedStyle(e);return {opacity:c.opacity,cursor:c.cursor,border:c.borderTopStyle}});
      assert.deepEqual(unavailable,{opacity:'1',cursor:'not-allowed',border:'dashed'},'Недоступная покупка читаема и визуально отличается');
      const art = await page.locator('.shop-grid-view > .card > .icon-wrap').first().evaluate(e => {
        const card = e.parentElement.getBoundingClientRect(), a = e.getBoundingClientRect();
        const icon = e.querySelector('.item-icon').getBoundingClientRect();
        const style=getComputedStyle(e); return {center: Math.abs((card.left+card.right-a.left-a.right)/2), size:a.width, icon:icon.width, border:style.borderTopWidth, shadow:style.boxShadow, background:style.backgroundColor};
      });
      assert.match(await page.locator('.shop-grid-view > .card').first().evaluate(e=>getComputedStyle(e).backgroundImage),/shop-display\.webp/);
      if(process.env.CI) {
        const fs=require('node:fs');const dir=path.join(__dirname,'..','test-results','ui-scenes');
        fs.mkdirSync(dir,{recursive:true});await page.locator('.shop-grid-view > .card').first().scrollIntoViewIfNeeded();await page.screenshot({path:path.join(dir,'shop-display-'+width+'.png')});
      }
      assert.ok(art.center <= 3, 'Изображение товара должно быть по центру: '+JSON.stringify(art));
      assert.ok(art.size >= (width === 390 ? 100 : 135), 'Витрина должна показывать крупный предмет: '+JSON.stringify(art));
      assert.ok(art.icon >= art.size-4, 'Предмет должен занимать практически всю область изображения');
      assert.equal(art.border,'0px','Нет лишней рамки вокруг изображения');
      assert.equal(art.shadow,'none','Нет внутренней тени');
      assert.equal(art.background,'rgba(0, 0, 0, 0)','Прозрачная подложка изображения');
      await page.evaluate(() => ItemInfo.open('base:sword-novice:1'));
      const seal = await page.locator('.scroll[style*="--seal"] .ic-close').evaluate(e => {
        const c=getComputedStyle(e); return [c.backgroundColor,c.backgroundImage,c.boxShadow,getComputedStyle(e,'::before').backgroundImage];
      });
      assert.deepEqual(seal.slice(0,3), ['rgba(0, 0, 0, 0)','none','none']);
      assert.notEqual(seal[3],'none','Изображение печати сохранено');
      await page.evaluate(() => ItemInfo.close());

      await page.locator('[data-shop-view="list"]').click();
      assert.equal(await page.locator('.shop-catalog.shop-grid-view').count(), 0);
      await page.locator('[data-shop-view="affordable"]').click();
      assert.equal(await page.locator('.shop-catalog > .card:not([hidden]) [data-buy-cat]').count(), 0);
      await page.locator('[data-shop-view="affordable"]').click();
      await page.locator('[data-shop-view="grid"]').click();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      assert.equal(await page.evaluate(() => Profile.data.coins), 0);
      // Недоступная покупка не должна выдавать печать успеха.
      assert.equal(await page.locator('.workshop-success').count(), 0);
      await page.evaluate(() => { Profile.data.coins = 1e7; Screens.refresh(); });
      await page.locator('.shop-catalog [data-buy-cat]:enabled').first().click();
      assert.equal(await page.locator('.workshop-success.shop-seal').count(), 1);
      const flashed = page.locator('.shop-catalog .bought-flash');
      assert.equal(await flashed.count(), 1);
      const content = await flashed.innerHTML();
      const spec = await flashed.getAttribute('data-buy-cat');
      await page.waitForFunction(() => !document.querySelector('.bought-flash'));
      assert.equal(await page.locator('.shop-catalog [data-buy-cat="'+spec+'"]').first().innerHTML(), content, 'Кнопка сохраняет цену и пиктограммы после отклика');
      await page.locator('[data-act="tryon-close"]').click();
      const sample = await page.evaluate(() => {
        const id=Gear.itemsFor(Profile.data.faction).find(x=>x.rarity!=='epic').id;
        const entries=Array.from({length:4},()=>Gear.makeEntry(id,1));
        for(const entry of entries) Profile.addItem(entry);
        Profile.toggleFavorite(entries[2].uid);
        Profile.data.equipmentPresets=[{name:'QA',slots:{...Gear.emptyLoadout(),main:entries[3].uid}}];
        Profile.save();
        return {uids:entries.map(e=>e.uid),coins:Profile.data.coins,total:Profile.saleQuote(entries.slice(0,2).map(e=>e.uid)).total};
      });
      await page.locator('[data-tab="sell"]').click();
      for(const uid of sample.uids.slice(2)) assert.equal(await page.locator('[data-sale-pick="'+uid+'"]').count(),0);
      for(const uid of sample.uids.slice(0,2)) await page.locator('[data-sale-pick="'+uid+'"]').click();
      await page.locator('[data-sale-act="review"]').click();
      assert.equal(await page.evaluate(()=>Profile.data.coins),sample.coins);
      const actions=await page.evaluate(()=>{
        const yes=document.querySelector('[data-sale-act="confirm"]'), no=document.querySelector('[data-sale-act="cancel"]');
        const a=getComputedStyle(yes), b=getComputedStyle(no);
        return {danger:a.backgroundImage,neutral:b.backgroundImage,border:a.borderImageSource,height:yes.getBoundingClientRect().height};
      });
      assert.match(actions.danger,/116, 58, 43/,'Подтверждение продажи имеет красный тон');
      assert.notEqual(actions.danger,actions.neutral,'Отмена отличается от необратимого действия');
      assert.equal(actions.border,'none','Золотая рамка не перекрывает опасное действие');
      assert.ok(actions.height >= (width===390?44:40));
      await page.locator('[data-sale-act="cancel"]').click();
      assert.equal(await page.evaluate(()=>Profile.data.coins),sample.coins);
      await page.locator('[data-sale-act="review"]').click();
      await page.locator('[data-sale-act="confirm"]').click();
      assert.equal(await page.evaluate(()=>Profile.data.coins),sample.coins+sample.total);
      assert.deepEqual(await page.evaluate(uids=>uids.map(uid=>!!Profile.item(uid)),sample.uids),[false,false,true,true]);
      assert.equal(await page.evaluate(uids=>Profile.sellItems(uids,0),sample.uids),null);
      await page.locator('[data-tab="buy"]').click();
      await page.evaluate(() => {
        for (const kind of Object.keys(Bestiary.RESOURCES)) for (let tier = 1; tier <= 3; tier++) Profile.addRes(kind, tier, 10000);
        Screens.open('forge');
      });
      await page.locator('[data-tab="craft"]').click();
      assert.match(await page.locator('.craft-unit [data-craft]:enabled').first().evaluate(e=>getComputedStyle(e).borderImageSource),/btn-gold\.webp/,'Создание вещи — основное золотое действие');
      await page.evaluate(()=>{window.__forgeSounds=0;Sound.forge=()=>{window.__forgeSounds++;};});
      await page.locator('.craft-unit [data-craft]:enabled').first().click();
      assert.equal(await page.locator('.workshop-success.forge-spark').count(), 1);
      assert.equal(await page.evaluate(()=>window.__forgeSounds),1);
      await page.evaluate(()=>Screens.refresh());
      assert.equal(await page.evaluate(()=>window.__forgeSounds),1);
      // Civic halls use existing full-size paintings without changing rules.
      for(const [scene,selector,asset,pseudo] of [
        ['arena','.arena-versus','bg-arena.webp',null],
        ['bank','.bank-account','bg-bank.webp',null],
        ['market','.npc-row','bg-market.webp','::before'],
        ['village','.town-overview','bg-village.webp','::before'],
        ['artistWorkshop','.npc-row','bg-artistWorkshop.webp','::before'],
      ]) {
        await page.evaluate(scene=>{Screens.close();Screens.open(scene);},scene);
        const panel=page.locator(`.modal[data-scene="${scene}"] ${selector}`);
        assert.equal(await panel.count(),1);
        assert.ok((await panel.evaluate((el,pseudo)=>getComputedStyle(el,pseudo).backgroundImage,pseudo)).includes(asset),`${scene}: original painting visible`);
        assert.ok(await panel.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.width>100;}));
        if(process.env.CI) {
          const fs=require('node:fs'),dir=path.join(__dirname,'..','test-results','ui-scenes');
          fs.mkdirSync(dir,{recursive:true}); await page.screenshot({path:path.join(dir,`${scene}-hall-${width}.png`)});
        }
      }
      await page.evaluate(()=>{Screens.close();Screens.open('village');});
      await page.locator('.modal[data-scene="village"] [data-tab="wardrobe"]').click();
      const wardrobe=page.locator('.modal[data-scene="village"] .screen-body');
      assert.match(await wardrobe.evaluate(e=>getComputedStyle(e,'::before').backgroundImage),/bg-home\.webp/);
      assert.ok(await wardrobe.locator('.town-wardrobe').count()>0);
      assert.ok(await wardrobe.locator('.town-wardrobe').evaluateAll(rows=>rows.filter(r=>r.getBoundingClientRect().width>0).every(r=>r.getBoundingClientRect().right<=innerWidth+1)));
      if(process.env.CI) {
        const fs=require('node:fs'),dir=path.join(__dirname,'..','test-results','ui-scenes');
        fs.mkdirSync(dir,{recursive:true}); await page.screenshot({path:path.join(dir,`wardrobe-${width}.png`)});
      }
      await page.locator('.modal[data-scene="village"] [data-tab="home"]').click();
      const residence=page.locator('.modal[data-scene="village"] .screen-body');
      assert.match(await residence.evaluate(e=>getComputedStyle(e,'::before').backgroundImage),/bg-home\.webp/);
      assert.equal(await residence.locator('.home-slot').count(),6);
      await page.evaluate(()=>{Screens.close();Inventory.open('left',{armory:true});});
      const armory=page.locator('.home-modal');
      assert.equal(await armory.locator('.home-layout').getAttribute('data-arm'),'1');
      assert.ok(await armory.locator('.doll-frame .dslot').count()>10);
      if(width<700) await armory.locator('[data-itab="gear"]').click();
      assert.equal(await armory.locator('.bag-gear').evaluate(e=>getComputedStyle(e).borderTopStyle),'double');
      if(width<700) await armory.locator('[data-itab="pack"]').click();
      assert.equal(await armory.locator('.bag-pack').evaluate(e=>getComputedStyle(e).borderTopStyle),'double');
      assert.ok(await armory.locator('.bag-pack').evaluate(e=>e.getBoundingClientRect().right<=innerWidth+1));
      if(process.env.CI) {
        const fs=require('node:fs'),dir=path.join(__dirname,'..','test-results','ui-scenes');
        fs.mkdirSync(dir,{recursive:true}); await page.screenshot({path:path.join(dir,`hero-residence-${width}.png`)});
      }
      await page.evaluate(()=>Inventory.close());
      await page.evaluate(()=>document.getElementById('m-log').click());
      const diary=page.locator('#map-card .jr-cover');
      assert.equal(await diary.count(),1);
      assert.match(await diary.evaluate(e=>getComputedStyle(e,'::before').backgroundImage),/map-overview\.webp/);
      assert.ok(await diary.evaluate(e=>e.getBoundingClientRect().right<=innerWidth+1));
      if(process.env.CI) {
        const fs=require('node:fs'),dir=path.join(__dirname,'..','test-results','ui-scenes');
        fs.mkdirSync(dir,{recursive:true}); await page.screenshot({path:path.join(dir,`explorer-atlas-${width}.png`)});
      }
      await page.locator('#map-card [data-act="close"]').click();
      assert.deepEqual(errors, []);
      await context.close();
      console.log(`Кузница и Лавка ${width}px: проверка пройдена`);
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
