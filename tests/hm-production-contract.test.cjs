'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const Module = require('node:module');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function loadLive() {
  const original = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'pg') return { Pool: class Pool { on() {} } };
    return original.apply(this, arguments);
  };
  try {
    return require(path.join(root, 'ops/hm005/hm-live.cjs'));
  } finally {
    Module._load = original;
  }
}

test('hm-live finish records match and both battle_end events, skips duplicates, tolerates missing character', async () => {
  const live = loadLive();
  const calls = [];
  const client = {
    async query(sql, params) {
      calls.push([sql, params]);
      if (sql.startsWith('INSERT INTO hm_arena.results')) return { rowCount: 1, rows: [] };
      if (sql.startsWith('SELECT hm_arena.link_player')) return { rows: [{ id: params[0] === 'acc-left' ? 'char-left' : 'char-right' }] };
      if (sql.startsWith('INSERT INTO hm_analytics.events')) return { rowCount: 1, rows: [] };
      throw Error('unexpected SQL: ' + sql);
    },
  };
  const record = {
    matchId: 'hmqa-test-1', friendly: false,
    players: { left: 'acc-left', right: 'acc-right' },
    state: { result: { winner: 'left', reason: 'hp' }, fighters: { left: { level: 5, faction: 'elf' }, right: { level: 6, faction: 'dwarf' } } },
  };
  await live.finish(client, record);
  assert.equal(calls.filter(c => c[0].startsWith('INSERT INTO hm_arena.results')).length, 1);
  assert.deepEqual(calls[0][1].slice(0, 5), ['hmqa-test-1', 'acc-left', 'acc-right', 'left', false]);
  const events = calls.filter(c => c[0].startsWith('INSERT INTO hm_analytics.events'));
  assert.equal(events.length, 2);
  const payloads = events.map(c => JSON.parse(c[1][1]));
  assert.deepEqual(payloads.map(p => p.result), ['win', 'loss']);
  assert.deepEqual(payloads.map(p => p.mode), ['pvp', 'pvp']);
  assert.deepEqual(payloads.map(p => p.level), [5, 6]);
  assert.ok(events.every(c => c[0].includes("'battle_end','server','hm005'")));

  // Duplicate completion is a no-op.
  calls.length = 0;
  const duplicate = { async query(sql, params) { calls.push([sql, params]); return { rowCount: 0, rows: [] }; } };
  await live.finish(duplicate, record);
  assert.equal(calls.length, 1);

  // A missing character must not roll back the stored match result.
  calls.length = 0;
  const missing = {
    async query(sql, params) {
      calls.push([sql, params]);
      if (sql.startsWith('INSERT INTO hm_arena.results')) return { rowCount: 1, rows: [] };
      if (sql.startsWith('SELECT hm_arena.link_player')) return { rows: [{ id: null }] };
      throw Error('unexpected SQL: ' + sql);
    },
  };
  await live.finish(missing, { ...record, friendly: true });
  assert.equal(calls.filter(c => c[0].startsWith('INSERT INTO hm_analytics.events')).length, 0);
});

test('hm-live card accepts a clean profile and rejects in-battle or invalid profiles', () => {
  const live = loadLive();
  const { createHero } = require('../server/accounts/hm-hero-model.cjs');
  assert.equal(live.card(null), null);
  assert.equal(live.card({ battle: true }), null);
  assert.equal(live.card({ name: '<script>', faction: 'human', gender: 'm', items: [] }), null);
  const profile = createHero({ name: 'Герой', faction: 'human', gender: 'm' });
  const card = live.card(profile);
  assert.ok(card);
  assert.equal(card.level, 1);
  assert.equal(card.faction, 'human');
});

test('hm-analytics summary returns peak online and keeps real zeroes', async () => {
  const { summary } = require('../ops/hm005/hm-analytics-summary.cjs');
  const calls = [];
  const row = {
    dau: '3', wau: '5', mau: '9', sessions: '20', ended_sessions: '18', avg_seconds: '42.5',
    battle_results: '11', wins: '6', losses: '5', draws: '0', save_errors: '0', reconnects: '0',
  };
  const pool = {
    async query(sql, params) {
      calls.push([sql, params]);
      if (sql.includes('WITH e AS')) return { rows: [row] };
      if (sql.includes('SELECT count(*) AS total')) return { rows: [{ total: '12', online: '4', players: '10', empty: '2', synced: new Date('2026-12-22T00:00:00Z') }] };
      if (sql.includes('to_regclass')) return { rows: [{ present: true }] };
      if (sql.includes('SELECT peak FROM hm_arena.online_peak')) return { rows: [{ peak: 7 }] };
      throw Error('unexpected SQL: ' + sql);
    },
  };
  const out = await summary(pool, { days: 7, includeStaff: true });
  assert.equal(out.charactersTotal, 12);
  assert.equal(out.onlineTotal, 4);
  assert.equal(out.peakOnline, 7);
  assert.equal(out.dau, 3);
  assert.equal(out.wau, 5);
  assert.equal(out.mau, 9);
  assert.equal(out.sessions, 20);
  assert.equal(out.endedSessions, 18);
  assert.equal(out.averageSeconds, 42.5);
  assert.equal(out.battleResults, 11);
  assert.equal(out.wins, 6);
  assert.equal(out.losses, 5);
  assert.equal(out.draws, 0);
  assert.equal(out.saveErrors, 0);
  assert.equal(out.reconnects, 0);
  assert.equal(out.days, 7);
  assert.equal(out.includeStaff, true);
  assert.equal(out.source, 'server');

  const legacy = {
    async query(sql) {
      if (sql.includes('WITH e AS')) return { rows: [row] };
      if (sql.includes('SELECT count(*) AS total')) return { rows: [{ total: '0', online: '0', players: '0', empty: '0', synced: null }] };
      if (sql.includes('to_regclass')) return { rows: [{ present: false }] };
      throw Error('unexpected SQL: ' + sql);
    },
  };
  const old = await summary(legacy, {});
  assert.equal(old.peakOnline, null);
  assert.equal(old.days, 30);
  await assert.rejects(() => summary(legacy, { days: 2 }), /invalid-filter/);
});

test('hm-analytics HTTP enforces read/manage permissions and routes commands', async () => {
  const { createHandler } = require('../ops/hm005/hm-analytics-http.cjs');
  const uuid = '11111111-1111-1111-1111-111111111111';
  const calls = [];
  const services = {
    async summary(pool, opts) { calls.push(['summary', opts]); return { ok: true }; },
    async trends() { return { points: [] }; },
    async balance(pool, opts) { calls.push(['balance', opts]); return { factions: [] }; },
    async listCharacters(pool, opts) { calls.push(['characters', opts]); return { characters: [], next: null }; },
    async getCharacter(pool, id) { calls.push(['getCharacter', id]); return { id }; },
    async change(pool, principal, id, cmd) { calls.push(['change', principal.id, id, cmd]); return { ok: true }; },
  };
  let principal = null;
  let writeOk = true;
  const handle = createHandler({
    pool: {}, identify: async () => principal, verifyWrite: async () => writeOk, services,
  });
  const req = (method, p, body, rawBody) => ({ method, path: p, headers: {}, raw: rawBody !== undefined ? rawBody : body === undefined ? '' : JSON.stringify(body) });
  assert.equal((await handle(req('GET', '/api/analytics/summary'))).status, 403);
  principal = { id: uuid, canReadAnalytics: true, canManageAnalytics: false };
  const ok = await handle(req('GET', '/api/analytics/summary?days=7&staff=1'));
  assert.equal(ok.status, 200);
  assert.deepEqual(calls.pop(), ['summary', { days: 7, includeStaff: true }]);
  assert.equal((await handle(req('GET', '/api/analytics/players?after=bad'))).status, 400);
  const dossier = await handle(req('GET', '/api/analytics/characters/' + uuid));
  assert.equal(dossier.status, 200);
  assert.deepEqual(calls.pop(), ['getCharacter', uuid]);
  const denied = await handle(req('POST', '/api/analytics/characters/' + uuid, { kind: 'favorite_change', value: true }));
  assert.equal(denied.status, 403);
  principal = { id: uuid, canReadAnalytics: true, canManageAnalytics: true };
  writeOk = false;
  assert.equal((await handle(req('POST', '/api/analytics/characters/' + uuid, { kind: 'favorite_change', value: true }))).status, 403);
  writeOk = true;
  const changed = await handle(req('POST', '/api/analytics/characters/' + uuid, { kind: 'tags_change', value: ['beta', 'beta'] }));
  assert.equal(changed.status, 200);
  assert.deepEqual(calls.pop(), ['change', uuid, uuid, { kind: 'tags_change', value: ['beta', 'beta'] }]);
  assert.equal((await handle(req('POST', '/api/analytics/characters/' + uuid, undefined, '{bad'))).status, 400);
  assert.equal((await handle(req('GET', '/api/analytics/unknown'))).status, 404);
});

test('hm005 schema and admin contain the 3.0.2 peak/tags additions', () => {
  const schema = read('ops/hm005/schema.sql');
  assert.match(schema, /CREATE TABLE hm_arena\.online_peak/);
  assert.match(schema, /INSERT INTO hm_arena\.online_peak/);
  assert.match(schema, /GRANT SELECT ON hm_arena\.online,hm_arena\.results,hm_arena\.online_peak TO hm_analytics_app/);
  assert.doesNotMatch(schema, /GRANT .*cloud_v1/i);
  const admin = read('ops/hm005/admin.js');
  for (const key of ['peakOnline', 'endedSessions', 'averageSeconds', 'battleResults', 'draws', 'reconnects', 'tags_change']) {
    assert.ok(admin.includes(key), 'admin.js missing ' + key);
  }
  const backend = read('server/accounts/hm-analytics-admin.cjs');
  assert.ok(backend.includes("kind==='tags_change'"));
  const install004 = read('ops/hm004/install.sh');
  assert.ok(install004.includes('H=/etc/systemd/system/hm-analytics.service.d'));
  assert.ok(install004.includes('HC=$H/004.conf'));
  assert.ok(install004.includes('Environment=HM_ANALYTICS_DB=wip_hm'));
  assert.ok(install004.includes('Environment=HM_ANALYTICS_DB_USER=hm_analytics_app'));
  assert.ok(install004.includes('systemctl show hm-analytics.service -p Environment --value'));
  const rollback004 = read('ops/hm004/rollback.sh');
  assert.ok(rollback004.includes('rm -f /etc/systemd/system/hm-analytics.service.d/004.conf'));
  const install005 = read('ops/hm005/install.sh');
  assert.ok(!install005.includes('hm-analytics.service.d/004.conf'));
  const rollback005 = read('ops/hm005/rollback.sh');
  assert.ok(!rollback005.includes('hm-analytics.service.d/004.conf'));
  // Production analytics code must not fall back to hm_qa_test after 004.
  assert.ok(read('ops/hm004/hm-analytics-service.cjs').includes("database:'wip_hm'"));
  assert.ok(read('ops/hm004/hm-analytics-service.cjs').includes("user:'hm_analytics_app'"));
});

test('hm005 shell scripts parse and production client stays on the cloud/online endpoints', () => {
  const bash = process.env.HM_BASH || 'bash';
  for (const rel of ['ops/hm005/install.sh', 'ops/hm005/rollback.sh', 'ops/hm004/install.sh', 'ops/hm004/rollback.sh', 'ops/hm004/sync.sh']) {
    const r = spawnSync(bash, ['-n', path.join(root, rel)], { encoding: 'utf8' });
    if (r.error && r.error.code === 'ENOENT') return; // bash is optional on developer machines
    assert.equal(r.status, 0, rel + ': ' + r.stderr);
  }
  const campaign = read('ops/hm005/campaign.js');
  assert.ok(campaign.includes("const endpoint='/api/v1/save'"));
  assert.ok(campaign.includes("arena='/online/arena.html'"));
  assert.ok(campaign.includes("window.HMCampaignStorage"));
  assert.doesNotMatch(campaign, /hm_qa_test|qa\/hm\/campaign/);
  const lobby = read('ops/hm005/hm-network-lobby.js');
  assert.ok(lobby.includes("new URL('/online/arena.html'"));
  const ui = read('ops/hm005/hm-network-lobby-ui.js');
  assert.ok(ui.includes("location.replace('/online/battle.html#hm-arena')"));
  const presence = read('ops/hm005/presence.js');
  assert.ok(presence.includes("fetch('/qa/hm/hero'"));
  assert.ok(presence.includes("zone"));
});

test('node package builder creates a complete, loadable 005 install tree', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hm005-package-test-'));
  const out = path.join(tmp, 'build');
  try {
    const r = spawnSync(process.execPath, [path.join(root, 'ops/hm005/package.cjs'), root, out], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    for (const rel of [
      'admin.js', 'schema.sql', 'install.sh', 'rollback.sh', 'service.conf',
      'core/server/accounts/hm-live.cjs', 'core/server/accounts/hm-hero-model.cjs',
      'core/tools/hm-authoritative-pg-rows.cjs', 'core/tools/hm-authoritative-matchmaking.cjs',
      'core/tools/vendor/hm-core/protocol.cjs', 'core/js/balance.js',
      'online/index.html', 'online/battle.html', 'online/arena.html',
      'online/campaign.js', 'online/game.js', 'online/battle.js', 'online/screen.js', 'online/presence.js',
      'online/hm-account-client.js', 'online/hm-online-account.js',
      'online/hm-network-lobby.js', 'online/hm-network-lobby-ui.js', 'online/app.webmanifest',
    ]) assert.ok(fs.existsSync(path.join(out, rel)), 'missing ' + rel);
    assert.ok(read('ops/hm005/hm-live.cjs').includes('local('));
    const index = fs.readFileSync(path.join(out, 'online/index.html'), 'utf8');
    assert.ok(index.includes('/online/campaign.js?hm331'));
    assert.ok(index.includes('/online/presence.js?hm331'));
    assert.ok(index.includes('/online/hm-account-client.js?hm331'));
    assert.ok(index.includes('/online/hm-online-account.js?hm331'));
    assert.ok(!index.includes('?hm005'));
    assert.ok(!index.includes('Проверочный сетевой режим'));
    assert.ok(!index.includes('id="hero-create"'));
    const arena = fs.readFileSync(path.join(out, 'online/arena.html'), 'utf8');
    assert.ok(arena.includes('id="consent"'));
    assert.ok(arena.includes('id="return-game"'));
    assert.ok(arena.includes('/online/hm-account-client.js?hm331'));
    assert.ok(arena.includes('/online/hm-network-lobby-ui.js?hm331'));
    assert.ok(arena.includes('/online/presence.js?hm331'));
    const battle = fs.readFileSync(path.join(out, 'online/battle.html'), 'utf8');
    for (const page of [index, arena, battle]) {
      assert.deepEqual(page.match(/<link[^>]*rel="manifest"[^>]*>/gi), ['<link rel="manifest" href="/online/app.webmanifest">']);
      assert.equal(page.match(/name="apple-mobile-web-app-capable"/gi)?.length, 1);
    }
    const manifest = JSON.parse(fs.readFileSync(path.join(out, 'online/app.webmanifest'), 'utf8'));
    assert.equal(manifest.start_url, '/online/');
    assert.equal(manifest.scope, '/online/');
    for (const size of [192, 512]) {
      assert.ok(manifest.icons.some(i => i.sizes === size + 'x' + size && i.type === 'image/png' && !i.purpose));
    }
    for (const icon of manifest.icons) {
      assert.match(icon.src, /^\/icons\/[a-z0-9.-]+$/);
      assert.ok(fs.existsSync(path.join(root, icon.src)));
    }
    assert.ok(battle.includes('/online/screen.js'));
    assert.ok(battle.includes('/online/presence.js?hm331'));
    const game = fs.readFileSync(path.join(out, 'online/game.js'), 'utf8');
    assert.ok(game.includes('/online/arena.html'));
    assert.ok(!game.includes('unlockAll: true'));
    assert.ok(!game.includes('testX10 ? 10 : 1'));
    assert.ok(!game.includes('loadFailed = raw !== null;'));
    const onlineCampaign = fs.readFileSync(path.join(out, 'online/campaign.js'), 'utf8');
    assert.ok(onlineCampaign.includes("const endpoint='/api/v1/save'"));
    assert.ok(onlineCampaign.includes('hm007-invite'));
    assert.ok(!onlineCampaign.includes('/qa/hm/campaign'));
    const onlineLobbyUi = fs.readFileSync(path.join(out, 'online/hm-network-lobby-ui.js'), 'utf8');
    assert.ok(onlineLobbyUi.includes('hm-arena-auth-pending-v1'));
    assert.ok(onlineLobbyUi.includes('hm007-invite'));
    assert.ok(onlineLobbyUi.includes('form.hidden=true'));
    assert.ok(onlineLobbyUi.includes("location.replace('/online/battle.html#hm-arena')"));
    // Core copies stay byte-identical to the repository; only the online build disables debug unlocks.
    const storeSource=fs.readFileSync(path.join(out,"core/tools/hm-authoritative-pg-rows.cjs"),"utf8");
    assert.match(storeSource,/identity.db!==.wip_hm./);
    assert.match(storeSource,/hm_arena\.rooms/);
    assert.doesNotMatch(storeSource,/hm_qa_test|hm_match_rows_qa|hm_server_heroes/);
    assert.doesNotMatch(onlineLobbyUi,/api\.createHero/);
    const coreBalance = fs.readFileSync(path.join(out, 'core/js/balance.js'), 'utf8');
    assert.equal(coreBalance, read('js/balance.js'));
    // Use the shipped handlers directly, without a database or external services.
    const {createMatchmakingQA}=require(path.join(out,'core/tools/hm-authoritative-matchmaking.cjs'));
    const {createHero}=require(path.join(out,'core/server/accounts/hm-hero-model.cjs'));
    const {card}=loadLive();
    const players={};
    for(const id of ['a','b','c']){
      const profile=createHero({name:'Hero'+id,gender:'m',faction:id==='a'?'human':'elf'});
      if(id==='b')profile.xp=100000;
      players[id]=card(profile);
    }
    assert.ok(players.b.level>players.a.level+5);
    let now=100000;
    const origin='http://127.0.0.1:18144';
    const mm=createMatchmakingQA({origin,clock:()=>now,tacticalProfile:'progress',
      identify:async token=>token[0],loadTrustedProfile:async id=>players[id]});
    async function send(id,action,body){
      const res=await mm.request({method:body?'POST':'GET',path:'/qa/hm/'+action,raw:JSON.stringify(body),
        headers:{cookie:'__Host-wip='+id.repeat(64),origin,'content-type':'application/json'}});
      assert.equal(res.status,200,res.body.reason);
      return res.body;
    }
    const {code}=await send('a','invite',{});
    const b=await send('b','accept',{code}),a=await send('a','status');
    assert.equal(a.view.matchId,b.view.matchId);
    assert.notEqual(a.view.you,b.view.you);
    assert.equal(a.view.moves,0);
    assert.equal(b.view.moves,0);
    assert.deepEqual(a.view.board,b.view.board);
    assert.equal(a.view.fighters[b.view.you].level,players.b.level);
    assert.equal((await send('c','status')).state,'idle');
    const mover=a.view.turn===a.view.you?'a':'b';
    const move=require(path.join(out,'core/tools/vendor/hm-core/engine.cjs')).legalMoves(a.view.board.typ.slice())[0];
    const cmd={v:2,kind:'swap',a:move.a,b:move.b,matchId:a.view.matchId,requestId:'swap307',revision:a.view.revision};
    const first=await send(mover,'command',cmd);
    assert.ok(first.receipt.ok);
    assert.equal(first.view.moves,1);
    assert.equal((await send(mover,'command',cmd)).view.moves,1);
    assert.equal((await send(mover==='a'?'b':'a','status')).view.moves,1);
    assert.equal((await send(mover,'command',cmd)).view.revision,first.view.revision);
    assert.deepEqual((await send(mover==='a'?'b':'a','status')).view.board,first.view.board);
    async function finish(){
      for(let i=0;i<20;i++){
        now+=60000;await mm.tick();
        if((await send('a','status')).state==='finished')return;
      }
      assert.fail('Unfinished match');
    }
    await finish();
    await send('a','rematch',{matchId:a.view.matchId});
    const next=await send('b','rematch',{matchId:a.view.matchId});
    assert.equal(next.state,'matched');
    assert.notEqual(next.view.matchId,a.view.matchId);
    await finish();
    for(const id of ['a','b'])await send(id,'leave',{});
    const history=await send('a','history');
    assert.equal(history.totals.battles,2);
    assert.ok(history.items.every(x=>x.opponent.name===players.b.name && typeof x.reason==='string' && x.reason));
    const otherHistory=await send("b","history");
    assert.equal(otherHistory.items.length,2);
    for(const match of history.items){
      const other=otherHistory.items.find(item=>item.matchId===match.matchId);
      assert.ok(other);
      assert.equal(other.opponent.name,players.a.name);
      assert.equal(other.reason,match.reason);
    }
    assert.equal((await send('a','queue',{})).state,'queued');
    assert.equal((await send('b','queue',{})).state,'queued');
    assert.equal((await send('c','queue',{})).state,'matched');
    // Restart the actual matchmaking handler with a persisted snapshot (no live database).
    let snapshot={version:1,queue:[],invites:[],rooms:[],byAccount:[],history:[]};
    const storage={async transact(fn){const out=await fn(structuredClone(snapshot));snapshot=structuredClone(out.snapshot);return out.response;}};
    const make=()=>createMatchmakingQA({origin,clock:()=>now,storage,identify:async token=>token[0],loadTrustedProfile:async id=>players[id]});
    let restarted=make();
    const request=(id,action,body)=>restarted.request({method:body?'POST':'GET',path:'/qa/hm/'+action,raw:JSON.stringify(body),headers:{cookie:'__Host-wip='+id.repeat(64),origin,'content-type':'application/json'}});
    const invitation=await request('a','invite',{});
    assert.equal(invitation.status,200);
    restarted=make();
    const joined=await request('b','accept',{code:invitation.body.code});
    assert.equal(joined.status,200);
    restarted=make();
    const left=await request('a','status'),right=await request('b','status');
    assert.equal(left.body.state,'matched');
    assert.equal(left.body.view.matchId,joined.body.view.matchId);
    assert.deepEqual(left.body.view.board,right.body.view.board);
    assert.equal((await request('a','leave',{})).body.reason,'active-match');
    assert.equal((await request('a','queue',{})).body.reason,'active-match');
    assert.equal((await request('a','status')).body.view.matchId,left.body.view.matchId);

  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('arena profile diagnostics preserve saved battle and show real identity without authorizing entry',()=>{
 const {card,heroResponse}=loadLive();
 const {createHero}=require('../server/accounts/hm-hero-model.cjs');
 const hero=createHero({name:'Эльфи',faction:'elf',gender:'f'});
 for(const flag of ['battle','activeBattle','pve','ticket','hm304']){
  const campaign={...hero,[flag]:{id:'existing'}};
  const before=JSON.stringify(campaign);
  const response=heroResponse({campaign,revision:7});
  assert.equal(response.blocked,'campaign-busy');
  assert.equal(response.detail,'campaign-marker');
  assert.deepEqual(response.character.profile,{name:'Эльфи',faction:'elf',level:1});
  assert.equal(card(campaign),null);
  assert.equal(JSON.stringify(campaign),before);
 }
 assert.equal(heroResponse({campaign:{...hero,xp:-1}}).detail,'experience');
 assert.equal(heroResponse({campaign:{...hero,items:null}}).detail,'inventory');
 assert.equal(heroResponse({campaign:{...hero,loadout:{main:'missing'}}}).detail,'equipment-or-rules');
 assert.equal(heroResponse(null).detail,'missing-save');
 assert.equal(heroResponse({campaign:hero}).blocked,null);
});

test('maintenance drains new fights and preserves commands, status, leave and timers', async () => {
  let paused=true, ticks=0;
  const calls=[];
  const match=loadLive().withMaintenance({
    tick(){ticks++},
    async request(input){calls.push(input.path);return {status:200,body:{state:'matched'}}}
  },()=>paused);
  const request=action=>match.request({method:action==='status'?'GET':'POST',path:'/qa/hm/'+action});
  for(const action of ['queue','invite','accept','rematch']){
    assert.deepEqual(await request(action),{status:503,body:{reason:'maintenance'}});
  }
  assert.equal(calls.length,0);
  assert.deepEqual((await request('status')).body,{state:'matched',maintenance:true});
  for(const action of ['command','leave'])assert.equal((await request(action)).status,200);
  await match.tick();assert.equal(ticks,1);
  paused=false;assert.equal((await request('queue')).status,200);
  assert.equal((await request('status')).body.maintenance,undefined);
});
