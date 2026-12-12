// Run from the repository root, optionally with WIP_URL pointing to the release archive.
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { launch } = require('../tools/browser');
(async () => {
  const b = await launch();
  try {
    for (const locale of ['ru-RU', 'en-US']) {
      const p = await b.newPage({ viewport: { width:390, height:844 }, locale });
      const errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.goto((process.env.WIP_URL || pathToFileURL(process.cwd() + '/index.html').href) + '#dev-map-village');
      await p.waitForFunction(() => typeof MapView !== 'undefined' && !!MapView.map);
      assert.equal(await p.evaluate(() => I18N.lang), locale.slice(0, 2));
      await p.evaluate(async () => {
        const types = Array.from({length:36}, (_,i) => (i + i%6 + Math.floor(i/6)) % 3);
        types[0]=1; types[1]=0; types[2]=1; types[7]=1;
        const values = types.map(() => 1);
        const choose = AI.choose;
        AI.choose = () => { throw Error('Unexpected synchronous fallback'); };
        try {
          const moves = await Promise.all([false, {fire:true,heal:true}].map(magic =>
            chooseInBackground(types, values, 50, 100, 100, magic, {maxMe:100, rain:1.25})));
          if (moves.some(m => !m?.kind)) throw Error('Missing worker reply');
        } finally { AI.choose = choose; }
      });
      const counts = await p.evaluate(() => {
        Screens.open('shop');
        const items = () => [...document.querySelectorAll('.shop-catalog [data-buy-cat]')];
        const first = items().length;
        for (let i=0; i<50 && document.querySelector('.catalog-more'); i++) document.querySelector('.catalog-more').click();
        const all = items(), unique = new Set(all.map(b => b.dataset.buyCat)).size;
        const last = all[all.length-1];
        const name = last.closest('.card').querySelector('.item-title').textContent;
        const key = last.dataset.buyCat;
        Screens.close();
        return {first, total:all.length, unique, name, key};
      });
      assert.equal(counts.first, 12);
      assert.ok(counts.total > counts.first);
      assert.equal(counts.total, counts.unique);
      await p.reload();
      await p.waitForFunction(() => typeof MapView !== 'undefined' && !!MapView.map);
      await p.evaluate(() => Screens.open('shop'));
      await p.locator('[data-shq]').fill(counts.name);
      assert.equal(await p.locator('.shop-catalog .card:not([hidden]) [data-buy-cat="'+counts.key+'"]').count(), 1);
      assert.deepEqual(errors, []);
      console.log(locale, 'worker and catalog OK', counts.total);
      await p.close();
    }
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
