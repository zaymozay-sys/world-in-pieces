const assert = require('assert');
const { launch } = require('../tools/browser.js');
const { pathToFileURL } = require('url');
const path = require('path');
const fs = require('fs');
const version = require('../js/version.js').GAME_VERSION;
const url = process.env.WIP_URL || pathToFileURL(path.join(__dirname,'..','index.html')).href;
(async () => {
  const browser = await launch();
  try {
    for (const width of [320,390,1280]) for (const lang of ['ru','en']) {
      const ctx = await browser.newContext({viewport:{width,height:844}});
      await ctx.addInitScript(({lang,version}) => {
        window.WIP_LANG = lang;
        // Use a returning hero: a fresh profile starts the tutorial after 4.6s,
        // which would replace the open Library during these long article checks.
        const d=new Date(), day=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
        localStorage.setItem('gem-match-profile-v2',JSON.stringify({name:'Wiki',faction:'human',wins:1,tutorial:{done:true},seenVersion:version,streak:{last:day,claimed:day,total:1,pos:1}}));
      },{lang,version});
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(url,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(() => typeof Screens !== 'undefined' && typeof Wiki !== 'undefined');
      await page.evaluate(() => {
        Profile.data.streak = {...Streak.clean(Profile.data.streak),last:Daily.today(),claimed:Daily.today(),total:1,pos:1};
        document.getElementById('splash')?.remove();
        Screens.open('wiki');
      });
      await page.locator('.wiki-res [data-wart="battle"]').click();
      await page.locator('.wk-diagram').first().waitFor();
      assert.strictEqual(await page.locator('.wk-diagram').count(),6);
      assert.strictEqual(await page.locator('.wiki-contents [data-wjump]').count(),6);
      await page.locator('[data-wjump="5"]').click();
      assert(await page.evaluate(()=>document.activeElement?.dataset.wanchor==='5'&&document.querySelector('.screen-body').scrollTop>0),'Diagram navigation did not jump');
      await page.locator('[data-wtop]').click();
      assert(await page.evaluate(()=>document.querySelector('.screen-body').scrollTop<3),'Article top navigation failed');

      assert.strictEqual(await page.locator('.wk-diagram-board').count(),13);
      assert.strictEqual(await page.locator('.wk-diagram-cell').count(),13*36);
      assert.strictEqual(await page.locator('.wk-diagram-reject').count(),4);
      assert.strictEqual(await page.locator('.wk-diagram-line').count(),4);
      const body = await page.locator('.wk-diagram').first().innerText();
      assert(body.includes(lang === 'ru' ? 'Соседние клетки' : 'Adjacent cells'));
      assert(await page.evaluate(() => {
        const outer = document.querySelector('.wiki-codex').getBoundingClientRect();
        return [...document.querySelectorAll('.wk-diagram,.wk-diagram-board')].every(el => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.left >= outer.left-2 && r.right <= outer.right+2;
        });
      }), 'Diagrams overflow the article');
      await page.locator('[data-wback]').click();
      assert(await page.locator('.wiki-res [data-wart="battle"]').count());
      await page.locator('[data-wfilter="s:games"]').click();
      assert(await page.locator('.wiki-res [data-wart="arena"]').count());
      assert.strictEqual(await page.locator('.wiki-res [data-wart="battle"]').count(),0);
      await page.locator('[data-wfilter="all"]').click();
      await page.locator('[data-wq]').fill(lang==='ru'?'бой':'battle');
      await page.locator('[data-wclear]').click();
      assert.strictEqual(await page.locator('[data-wq]').inputValue(),'');
      assert(await page.locator('.wiki-res [data-wart="battle"]').count());

      for (const [id,count] of [['field',3],['magic',3],['stats',1],['effects',2],['xp',1],['talents',1],['medals',3],['peoples',1],['gear',1],['sets',1],['forge',2],['runes',2],['gems',2],['craft',1],['zones',3],['dungeon',4],['compass',1],['story',1],['hunt',3],['buildings',2],['village',2],['economy',1],['market',2],['bank',1],['crafts',1],['house',1],['residents',1],['daily',1],['pets',2],['petcare',3],['pettraits',6],['pair',1],['elixirs',6],['supplylist',2],['trophyelix',1],['lighthouse',6],['arena',4],['ranks',1],['chess',1]]) {
        // The list can re-render between Playwright's actionability check and click.
        // These checks verify article contents; activate the current DOM button atomically.
        await page.locator('.wiki-res [data-wart="'+id+'"]').evaluate(el=>el.click());
        if(id==='story') {
          assert.strictEqual(await page.locator('.wk-story-spoilers').getAttribute('open'),null);
          await page.locator('.wk-story-spoilers summary').evaluate(el=>el.click());
        }
        await page.locator('.wk-diagram').first().waitFor();
        assert.strictEqual(await page.locator('.wk-diagram').count(),count);
        assert(await page.evaluate(() => {
          const outer = document.querySelector('.wiki-codex').getBoundingClientRect();
          return [...document.querySelectorAll('.wk-diagram,.wk-diagram-tile,.wk-diagram-value-gem,.wk-journey-step,.wk-talent-branch,.wk-medal-card,.wk-people-card,.wk-equip-slot,.wk-rune-card,.wk-gem-card,.wk-recipe-part,.wk-world-card,.wk-depth-step,.wk-map-plate,.wk-story-card,.wk-village-plate,.wk-unlock-step,.wk-village-upgrade,.wk-day-tile,.wk-pet-duo,.wk-diagram-board,.wk-alchemy-tier,.wk-alchemy-cdrow,.wk-alchemy-recipe,.wk-mini-grid,.wk-lh-plate,.wk-token-row,.wk-arena-wave')].every(el => {
            const r=el.getBoundingClientRect();
            return r.width>0 && r.left>=outer.left-2 && r.right<=outer.right+2;
          });
        }),id+' overflows the article');
        const visibleText=await page.locator('.wk-diagram').allTextContents();
        if(id==='magic') for(const mult of ['×1.5','×1.75','×2','×1.4','×1.6','×1.8']) assert(visibleText[1].includes(mult),'Missing cascade multiplier: '+mult);
        assert(!visibleText.some(s=>/undefined|NaN/.test(s)));
        if(lang==='en') assert(!visibleText.some(s=>/[А-Яа-яЁё]/.test(s)),id+' untranslated');
        if(lang==='ru' && [390,1280].includes(width) && ['xp','talents','medals','peoples','gear','gems','craft','zones','dungeon','hunt','buildings','village','market','house','pets','petcare','pettraits','pair','elixirs','supplylist','trophyelix','lighthouse','arena','ranks','chess'].includes(id)) {
          fs.mkdirSync('test-results/wiki-art',{recursive:true});
          await page.locator('.wk-diagram').first().screenshot({path:'test-results/wiki-art/'+id+'-'+width+'.png',timeout:5000}).catch(e=>console.warn('Optional preview:',e.message));
        }
        await page.locator('[data-wback]').evaluate(el=>el.click());
      }
      assert.deepStrictEqual(errors,[]);
      await ctx.close();
      console.log(width,lang,'OK');
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
