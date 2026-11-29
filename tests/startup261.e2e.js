// Запуск с настоящей заставкой, а не с обходом для Playwright.
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch } = require('../tools/browser.js');
let base = process.env.WIP_URL || 'file://' + path.join(__dirname, '..', 'index.html');
const http = require('node:http'), fs = require('node:fs'), { fileURLToPath } = require('node:url');
let server;
async function serve() {
  if (!base.startsWith('file:')) return;
  const root = path.dirname(fileURLToPath(base));
  server = http.createServer((req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
      if (!file.startsWith(root + path.sep)) { res.writeHead(404); return res.end(); }
      const mime = { '.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.json':'application/json','.woff2':'font/woff2' };
      if (!fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
      res.setHeader('Content-Type',mime[path.extname(file)] || 'application/octet-stream'); fs.createReadStream(file).pipe(res);
    } catch (e) { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  base = 'http://127.0.0.1:' + server.address().port + '/index.html';
}
(async () => {
  await serve();
  const b = await launch();
  try {
    const seed = await b.newContext();
    const seedPage = await seed.newPage();
    await seedPage.goto(base + '#dev-map-village');
    await seedPage.waitForFunction(() => typeof MapView !== 'undefined' && !!MapView.map && Profile.data.testX10 === true && !!Profile.data.faction);
    const fixture = await seedPage.evaluate(() => {
      for (const kind of Object.keys(Elixirs.KINDS)) Profile.addElixir(kind, 2, 3);
      Profile.data.coins = 123456;
      Profile.data.testX10 = false;
      Profile.data.testAllSpells = false;
      Profile.data.streak = { ...Streak.clean(Profile.data.streak), last: Daily.today(), claimed: Daily.today(), total: 1, pos: 1 };
      Profile.save();
      return { save: Profile.exportSave(), bag: Profile.elixirBag(), coins: Profile.data.coins };
    });
    await seed.close();
    for (const viewport of [{width: 390, height: 844}, {width: 1366, height: 768}]) {
      const ctx = await b.newContext({viewport, reducedMotion: 'no-preference'});
      await ctx.addInitScript(save => { if (!sessionStorage.getItem('seed262')) { localStorage.setItem('gem-match-profile-v2', save); sessionStorage.setItem('seed262', '1'); } }, fixture.save);
      const p = await ctx.newPage(), errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.goto(base + '#splash');
      await p.waitForFunction(() => typeof MapView !== 'undefined' && !!MapView.map);
      await p.locator('#splash').waitFor({state: 'detached', timeout: 20000});
      const actual = await p.evaluate(() => ({bag: Profile.elixirBag(), coins: Profile.data.coins}));
      assert.deepEqual(actual.bag, fixture.bag);
      assert.equal(actual.coins, fixture.coins);
      assert.deepEqual(errors, []);
      await p.evaluate(() => Profile.save());
      const persisted = await p.evaluate(() => JSON.parse(localStorage.getItem('gem-match-profile-v2')).elixirs.bag);
      assert.equal(Object.keys(persisted).length, fixture.bag.length);
      await p.reload();
      await p.waitForFunction(() => typeof MapView !== 'undefined' && !!MapView.map);
      await p.locator('#splash').waitFor({state: 'detached', timeout: 20000});
      assert.deepEqual(await p.evaluate(() => Profile.elixirBag()), fixture.bag);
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
    console.log('2.6.2: запуск с запасом эликсиров и аварийное завершение — OK');
  } finally { await b.close(); if (server) await new Promise(resolve => server.close(resolve)); }
})().catch(e => { console.error(e); process.exitCode = 1; });
