// Проверка боя в реальном времени двумя браузерными страницами против настоящего сервера (память вместо базы).
// Запуск: node tools/live-e2e.js [число боёв]. Каждая страница — отдельный игрок; ходы за обоих делает ИИ-водитель.
// Успех: оба клиента закончили бой согласованно (один победил, другой проиграл), без «Бой прерван».
const http = require('http'), fs = require('fs'), path = require('path');
const browser = require('./browser');
const live = require('../server/src/live');
const { create, cleanCard, trustedLevel, sha } = require('../server/src/app');
const { load } = require('../server/src/config');

const ROOT = path.join(__dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json' };

const DRIVER = require('./e2e-driver');
const rating = require('../server/src/rating');
const VERSION = require('../package.json').version;
const sleep = ms => new Promise(r=>setTimeout(r,ms));

(async () => {
  const bouts = Number(process.argv[2]) || 1;
  const cfg = load({ PLATFORMS: 'site', ALLOWED_ORIGINS: '*' });
  const store = require('../server/src/store-memory').create();
  const { handler } = create({ cfg: { ...cfg, allowedOrigins: [] }, store });
  let port = 0;
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent((req.url || '/').split('?')[0]);
    if (/^\/(auth|snapshot|card|opponents|me|health|rewards|rating)/.test(u)) {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
      return handler(req, res);
    }
    if (u === '/js/config.js') { res.writeHead(200, { 'Content-Type': MIME['.js'] }); return res.end('window.GEM_SERVER = ' + JSON.stringify('http://127.0.0.1:' + port) + ';'); }
    const f = path.join(ROOT, u === '/' ? 'index.html' : u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  const ends=[];
  const lvRef = {};
  lvRef.core = null;
  const award = rating.hook(store, Date.now, (pid,m)=>lvRef.core&&lvRef.core.sendPid(pid,m));
  const lvA = live.attach({ server: srv, store, cfg, sha, live: { cleanCard, cleanCardFor:async(pid,card)=>cleanCard(card,await trustedLevel(store,pid)), onEnd: e => {
      ends.push(e);
      console.log('MATCH_RESULT',JSON.stringify({winner:e.winner,reason:e.reason,actsA:e.actsA,actsB:e.actsB,ms:e.ms,eligible:rating.counts(e)}));
      award(e);
    }, cfg: { spread: 5, turnMs: Number(process.env.TURN_MS) || 30000, graceMs: 300 } } });
  lvRef.core = lvA.core;
  await new Promise((r) => srv.listen(0, r)); port = srv.address().port;
  const base = 'http://127.0.0.1:' + port;

  const br = await browser.launch();
  const mkPage = async (name, faction, level) => {
    const ctx = await br.newContext({ viewport: { width: 1000, height: 800 } }); const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('response', async r => { if(r.status()>=400 && r.status()!==404) { try { console.error('HTTP_DIAGNOSTIC',r.status(),r.request().method(),new URL(r.url()).pathname,(await r.text()).slice(0,400)); } catch(e) { console.error('HTTP_DIAGNOSTIC',r.status(),r.request().method(),new URL(r.url()).pathname); } } }); page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push('console: ' + m.text()); });
    await page.addInitScript(({name,faction,version}) => {
      localStorage.setItem('wip-sync-off','0');window.__LIVE_DEBUG=true;
      const key='gem-match-profile-v2';
      if(!localStorage.getItem(key)){
        const now=new Date(), day=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
        localStorage.setItem(key,JSON.stringify({name,faction,gender:'m',xp:0,wins:10,tutorial:{done:true,rewarded:true},seenVersion:version,streak:{last:day,claimed:day,run:1,best:1,total:1,pos:1}}));
      }
    }, {name,faction,version:VERSION});
    await page.addInitScript(DRIVER);
    await page.goto(base + '/index.html');
    await page.waitForFunction(()=>typeof Profile!=='undefined'&&Profile.data.tutorial?.done&&typeof MapView!=='undefined'&&!!MapView.map&&document.body.classList.contains('mode-map')&&!Tutorial.active&&!Screens.isOpen,{},{timeout:20000});
    if(Number(process.env.LEVEL)>0){
      // This in-memory server fixture represents an already-established player.
      // Seed ONLY the private test store; never bypass the real HTTP/WS card checks.
      await page.waitForFunction(()=>Net.current?.remote?.enabled&&Net.current.ready);
      const fixture=await page.evaluate(async target=>{
        if(!await Net.current.remote.auth())throw Error('test fixture auth failed');
        await Net.current.flush();
        return {pid:Profile.data.pid,xp:Hero.totalFor(target),wins:Math.max(Profile.data.wins||0,10)};
      },Number(process.env.LEVEL));
      const previous=await store.getCheck(fixture.pid);
      await store.setCheck(fixture.pid,{at:Date.now(),xp:fixture.xp,tx:fixture.xp,wins:fixture.wins,tw:fixture.wins,floor:previous?.floor||0,tf:previous?.tf||0,flagUntil:0,reason:''});
      if(await trustedLevel(store,fixture.pid)!==Number(process.env.LEVEL))throw Error('trusted level fixture failed');
    }
    await page.evaluate(({ name, faction, level, target }) => { Profile.data.name = name; Profile.data.faction = faction; Profile.data.gender = 'm'; if(target>0)Profile.data.xp=Hero.totalFor(target); else if (level > 1) Profile.data.xp = level; Profile.data.wins = Math.max(Profile.data.wins || 0, 10); Profile.save(); }, { name, faction, level, target:Number(process.env.LEVEL)||0 });
    return { page, errs, name };
  };
  const FORCE = process.env.FORCE ? process.env.FORCE.split(',') : null;
  const XP = Number(process.env.XP) || 1;
  const FACS = (process.env.FACS || 'elf,dwarf').split(',');
  const A = await mkPage('Аня', FACS[0], XP), B = await mkPage('Боря', FACS[1], XP);
  console.log('уровни', await A.page.evaluate(() => Profile.level()), await B.page.evaluate(() => Profile.level()));
  for (const P of [A, B]) {
    await P.page.waitForFunction(() => Net.current && Net.current.remote && Net.current.remote.enabled && Net.current.ready, null, { timeout: 15000 });
    if (!await P.page.evaluate(() => Net.current.remote.auth())) throw new Error('Локальная авторизация тестового клиента не прошла: ' + P.name);
    await P.page.evaluate(() => Net.current.flush ? Net.current.flush() : 0);
    if(Number(process.env.LEVEL)>0){
      const p=await P.page.evaluate(()=>({pid:Profile.data.pid,level:Profile.level()}));
      if(await trustedLevel(store,p.pid)!==p.level)throw Error('profile fixture lost trusted level');
    }
  }
  let okAll = true;
  for (let n = 1; n <= bouts; n++) {
    for (const P of [A, B]) {
      await P.page.evaluate(() => { Screens.open('arena'); });
      try {
        await P.page.locator('[data-tab="players"]').click({ timeout: 10000 });
        await P.page.locator('[data-arena="live-find"]').click({ timeout: 10000 });
      } catch (e) {
        console.log('Подготовка PvP:', P.name, JSON.stringify(await P.page.evaluate(() => ({ screen: Screens.screen, tab: Screens.arenaTab(), remote: !!Net.current?.remote?.enabled, tabs: [...document.querySelectorAll('[data-tab]')].map(b => b.dataset.tab), dialog: document.querySelector('.modal')?.textContent?.slice(0, 700) }))), P.errs);
        throw e;
      }
    }
    for (const P of [A,B]) await P.page.waitForFunction(()=>typeof liveActive!=='undefined'&&liveActive&&inBattle&&grid.flat().filter(Boolean).length>10,null,{timeout:30000});
    if(process.env.REQUIRE_FACS==='1'){
      for(const P of [A,B]){const negotiated=await P.page.evaluate(()=>liveState().split('|')[0].split(',').length);console.log('Mastery room state fields',negotiated);if(negotiated<16)throw Error('Mastery not negotiated');}
      for(const P of [A,B])await P.page.evaluate(()=>{fighters.left.charge=Factions.CHARGE;fighters.right.charge=Factions.CHARGE;});
    }
    for (const P of [A, B]) await P.page.evaluate(([spells, force, facs]) => window.__drive({ spells, force, facs, opening:true }), [true, FORCE, !!process.env.FACS]);
    const SC = process.env.SCENARIO || '';
    if (SC) {
      // сценарии отказов: один из игроков (Аня) перестаёт ходить сам; Боря играет водителем
      for (const P of [A, B]) await P.page.waitForTimeout(100);
      await A.page.evaluate(() => { clearInterval(window.__timer); });                // Аня больше не ходит сама
      await A.page.waitForTimeout(3000);
      if (SC === 'forfeit') {
        await A.page.evaluate(() => { const b = document.getElementById('restart'); b.click(); b.click(); });
      }
      if (SC === 'offline') {
        await A.page.context().setOffline(true); await A.page.waitForTimeout(4000); await A.page.context().setOffline(false);
        await A.page.evaluate(() => window.__drive({ spells: false }));               // и снова играет
      }
    }
    const fin = async (P) => {
      try { await P.page.waitForFunction(() => over, null, { timeout: 240000 }); }
      catch (e) {
        for (const client of [A, B]) console.error('PvP timeout:', client.name, JSON.stringify(await client.page.evaluate(() => ({ over, busy, aiming, turnSide, liveActive, state: liveState(), log: window.__log?.slice(-30), desync: window.__desync || null }))), client.errs);
        throw e;
      }
      return P.page.evaluate(() => ({ win: Combat.enemyDefeated(fighters.right), overlay: (document.getElementById('overlay') || {}).textContent || '', hp: [fighters.left.hp, fighters.right.hp], log: window.__log.slice(-6), spells: window.__log.filter((x) => /^(cast|inst|fac)/.test(x)).reduce((o, x) => (o[x] = (o[x] || 0) + 1, o), {}), hash: liveHash(), desync: window.__desync || null }));
    };
    if (SC === 'forfeit') {
      const rb = await fin(B); console.log('сдача: Боря', JSON.stringify({ win: rb.win, ov: rb.overlay.slice(0, 40) }));
      if (!rb.win) { okAll = false; console.log('РАСХОЖДЕНИЕ: после сдачи Ани Боря должен победить'); }
      await B.page.evaluate(() => { clearInterval(window.__timer); });
      break;
    }
    const [ra, rb] = await Promise.all([fin(A), fin(B)]);
    const deadline=Date.now()+10000;
    while(ends.length<n&&Date.now()<deadline)await sleep(100);
    const result=ends[n-1];
    if(!result||!rating.counts(result))throw Error('Match not eligible for rewards: '+JSON.stringify(result&&{reason:result.reason,ms:result.ms,actsA:result.actsA,actsB:result.actsB}));
    const flagged=await Promise.all([store.isFlagged(result.A,Date.now()),store.isFlagged(result.B,Date.now())]);
    if(flagged.some(Boolean))throw Error('Unexpected flagged fixture: '+JSON.stringify(flagged));
    console.log('бой', n, 'Аня:', JSON.stringify({ win: ra.win, hp: ra.hp, ov: ra.overlay.slice(0, 40) }), 'Боря:', JSON.stringify({ win: rb.win, hp: rb.hp, ov: rb.overlay.slice(0, 40) }));
    console.log('  заклинания:', JSON.stringify(ra.spells), JSON.stringify(rb.spells));
    const good = (ra.win !== rb.win) && !/прерван/.test(ra.overlay + rb.overlay) && ra.hp[0] === rb.hp[1] && ra.hp[1] === rb.hp[0];
    if (!good || ra.desync || rb.desync || [...ra.log,...rb.log].some(x=>x.startsWith('ERR '))) { okAll = false; console.log('РАСХОЖДЕНИЕ', JSON.stringify(ra), JSON.stringify(rb)); }
    if(process.env.REQUIRE_FACS==='1'){
      for(const [result,id] of [[ra,FACS[0]],[rb,FACS[1]]]){
        const ability={human:'banner',dwarf:'hammer',elf:'growth',lizard:'venom'}[id];
        if(!result.spells['fac '+ability]){okAll=false;console.error('No mastery action',id,result.spells);}
      }
    }
    for (const P of [A, B]) await P.page.evaluate(() => { clearInterval(window.__timer); MapView.returnFromBattle(Combat.enemyDefeated(fighters.right) ? 'win' : 'loss'); });
    await A.page.waitForTimeout(800);
    // серверные награды: квитанция гасится один раз и меняет счёт арены у обоих
    for (const P of [A, B]) {
      // Сервер записывает рейтинг асинхронно, а клиент может уже получать
      // квитанцию по уведомлению. Дожидаемся реального начисления с лимитом.
      const deadline=Date.now()+15000;
      let claimed=false;
      while(Date.now()<deadline&&!claimed){
        claimed=await P.page.evaluate(async expected=>{
          const a=claimLiveRewards(),b=claimLiveRewards();
          if(a!==b)throw Error('Одновременные запросы квитанций не объединены');
          await Promise.all([a,b]);
          const p=Profile.data.pvp||{};
          return (p.wins||0)+(p.losses||0)>=expected;
        },n);
        if(!claimed)await sleep(250);
      }
      if(!claimed)throw Error('Eligible match reward not received: '+P.name);
      const r = await P.page.evaluate(async () => { const b = (Profile.data.arena || {}); const n0 = (b.wins || 0) + (b.losses || 0); await claimLiveRewards(); const a = Profile.data.arena || {}; const n1 = (a.wins || 0) + (a.losses || 0); await claimLiveRewards(); const a2 = Profile.data.arena || {}; return { n0, n1, n2: (a2.wins || 0) + (a2.losses || 0), pvp: Profile.data.pvp || null, titles: ((Profile.data.cosmetics || {}).titles || []).filter((t) => /^pvp/.test(t)) }; });
      console.log('  квитанция', P.name, JSON.stringify(r));
      if (!r.pvp || r.pvp.wins + r.pvp.losses !== n || (n===1 && (r.pvp.wins === 1) !== (r.titles.length === 1))) { okAll = false; console.log('РАНГ ЖИВЫХ БОЁВ: счётчик не сошёлся'); }
      if (r.n2 < 1 || r.n2 !== r.n1) { okAll = false; console.log('КВИТАНЦИЯ: счёт арены не сошёлся'); }
    }
  }
  for (const P of [A, B]) if (P.errs.length) { console.log(P.name, 'ошибки:', P.errs.slice(0, 5)); okAll = false; }
  await br.close(); srv.close();
  console.log(okAll ? 'live-e2e: OK' : 'live-e2e: ЕСТЬ ПРОБЛЕМЫ'); process.exit(okAll ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
