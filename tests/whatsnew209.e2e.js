// 2.0.9: «Что нового» (браузер; в `npm test` не входит): окно после обновления один раз, пункт меню, версия запоминается
const { launch } = require(require('path').join(__dirname, '..', 'tools', 'browser.js'));
const path = require('path'); const URL = process.env.WIP_URL || 'file://' + path.join(__dirname, '..', 'index.html');
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL:', m); } else console.log('ok  :', m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await launch();
  const seedCtx = await b.newContext();
  const seed = await seedCtx.newPage();
  await seed.goto(URL + '#dev-map-village');
  await seed.waitForFunction(() => typeof Profile !== 'undefined' && Profile.isSandbox() && Profile.data.testX10 === true && !!MapView.map);
  const fixture = await seed.evaluate(() => {
    Profile.data.wins = 10; Profile.data.seenVersion = '2.0.7';
    Profile.data.testX10 = false; Profile.data.testAllSpells = false;
    Profile.data.streak = { ...Streak.clean(Profile.data.streak), last: Daily.today(), claimed: Daily.today(), total: 1, pos: 1 };
    return Profile.exportSave();
  });
  await seedCtx.close();
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 } });
  // Separate dev and real contexts. A persistent marker prevents reseeding on reload.
  await ctx.addInitScript(save => {
    if (!localStorage.getItem('wip-whatsnew-test-seeded')) {
      localStorage.setItem('gem-match-profile-v2', save);
      localStorage.setItem('wip-whatsnew-test-seeded', '1');
    }
  }, fixture);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(URL);
  await p.waitForFunction(() => typeof Profile !== 'undefined' && Profile.data.seenVersion === GAME_VERSION && Screens.screen === 'whatsnew');
  ok(await p.evaluate(() => Screens.screen === 'whatsnew'), 'после обновления окно открылось само');
  ok(await p.evaluate(() => document.querySelectorAll('.modal li').length >= 4), 'в окне есть пункты');
  ok(await p.evaluate(() => Profile.data.seenVersion === GAME_VERSION), 'версия запомнена');
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('gem-match-profile-v2')).seenVersion === GAME_VERSION), 'версия записана в постоянное сохранение');
  await p.reload(); await p.waitForFunction(() => typeof Profile !== 'undefined' && !!MapView.map); await sleep(2500);
  ok(await p.evaluate(() => Screens.screen !== 'whatsnew'), 'второй раз само не открывается');
  await p.evaluate(() => document.getElementById('m-whatsnew').click()); await sleep(200);
  ok(await p.evaluate(() => Screens.screen === 'whatsnew'), 'открывается из меню');
  ok(!errs.length, 'без ошибок ' + errs.join('; '));
  await b.close(); console.log(bad ? `\nwhatsnew209.e2e: ошибок ${bad}` : '\nwhatsnew209.e2e: всё в порядке'); process.exit(bad ? 1 : 0);
})();
