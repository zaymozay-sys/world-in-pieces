// NODE_PATH=<isolated prefix>/node_modules node tests/pvp-items-pg.cjs <built tree>
'use strict';
const {PGlite}=require('@electric-sql/pglite'),assert=require('node:assert/strict'),fs=require('node:fs');
const root=require('node:path').resolve(process.argv[2]);
const {openArenaStore}=require(root+'/core/tools/hm-authoritative-pg-rows.cjs');
const {createMatchmakingQA}=require(root+'/core/tools/hm-authoritative-matchmaking.cjs');
const {arenaInventory}=require(root+'/core/tools/hm-authoritative-card.cjs');
const read=p=>fs.readFileSync(p,'utf8');
(async()=>{
 const db=new PGlite();
 const schema=read('ops/hm005/schema.sql'),cloud=read('ops/database-v1.sh');
 await db.exec('CREATE ROLE hm_analytics_app; CREATE ROLE hm_arena; CREATE SCHEMA cloud_v1;'+cloud.slice(cloud.indexOf('CREATE TABLE IF NOT EXISTS cloud_v1.saves'),cloud.indexOf('$fn$;',cloud.indexOf('CREATE TABLE IF NOT EXISTS cloud_v1.saves'))+5)+schema.slice(schema.indexOf('CREATE SCHEMA hm_arena'),schema.indexOf('CREATE INDEX IF NOT EXISTS hm_arena_members_room')));
 await db.exec('BEGIN;'+read(root+'/arena-items.sql')+'COMMIT;');
 await db.exec('CREATE VIEW hm_arena.cards AS SELECT account_id,payload AS campaign FROM cloud_v1.saves; CREATE VIEW hm_arena.online AS SELECT account_id, null::text AS zone FROM hm_arena.cards; CREATE TABLE hm_arena.results(match_id text PRIMARY KEY,a uuid,b uuid,winner text,friendly boolean);');
 await db.exec(read(root+'/arena-social.sql'));
 const ids=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'];
 const payload={backpack:{scroll:2,scrollvenom:1,dust:2},elixirs:{bag:{'stones:1':2,'health:1':1,'defense:6':2}},coins:123};
 for(const id of ids)await db.query('SELECT cloud_v1.save($1,0,$2)',[id,JSON.stringify(payload)]);
 const latest=async id=>(await db.query('select * from cloud_v1.saves where account_id=$1 order by revision desc limit 1',[id])).rows[0];
 await db.exec('GRANT USAGE ON SCHEMA hm_arena TO hm_arena; GRANT SELECT,UPDATE,INSERT,DELETE ON hm_arena.rooms,hm_arena.members,hm_arena.lobby TO hm_arena; GRANT SELECT ON hm_arena.cards,hm_arena.results TO hm_arena');
 let fault=false,locked=0;
 const client={release(){},async query(q,v){
  if(q.startsWith('UPDATE hm_arena.rooms')&&fault)throw Error('injected failure');
  if(q==='BEGIN'){await db.exec('BEGIN; SET LOCAL ROLE hm_arena');return {}}
  const r=await db.query(q,v);
  if(q.includes('FROM hm_arena.rooms')&&q.includes('FOR UPDATE'))locked+=r.rows.length;
  return {...r,rowCount:r.affectedRows};
 }};
 const storage=await openArenaStore({query:async(q,v)=>q.includes('current_database')?{rows:[{db:'wip_hm',role:'hm_arena'}]}:db.query(q,v),connect:async()=>client});
 let now=1000;
 const match=createMatchmakingQA({storage,tacticalProfile:'progress',restrictedStage:true,identify:t=>ids[Number(t[0])],clock:()=>now,
 loadTrustedProfile:async id=>{const r={payload,revision:1};return {level:10,faction:'human',gear:{},inventory:arenaInventory(r.payload,r.revision)}}});
 const req=(i,path,body={})=>match.request({method:['status','history'].includes(path)?'GET':'POST',path:'/qa/hm/'+path,headers:{origin:'https://wipgame.ru','content-type':'application/json',cookie:'__Host-wip='+String(i).repeat(64)},raw:JSON.stringify(body)});
 assert.equal((await req(0,"status")).body.state,"idle");
 // Only the participant can see the compact archived summary.
 const archived={id:'archived',players:{left:ids[0],right:'guest'},winner:'left',reason:'hp',
  fighters:{left:{name:'Hero'},right:{name:'Opponent'}},endedAt:900};
 await db.query("UPDATE hm_arena.lobby SET waiting=jsonb_set(waiting,'{history}',$1::jsonb)",[JSON.stringify([[archived.id,archived]])]);
 const past=await req(0,'history');
 assert.equal(past.body.items[0].opponent.name,'Opponent');
 assert.equal(past.body.totals.wins,1);
 assert.equal((await req(1,'history')).body.items.length,0);
 const {social}=require(root+'/core/tools/hm-authoritative-social.cjs');
 const contact=(i,action,code,paused)=>social({connect:async()=>client},ids[i],{action,code},paused);
 const ca=(await contact(0,'list')).body.code,cb=(await contact(1,'list')).body.code;
 // Exercise the configurable award in an isolated transaction. Keep the real default unchanged.
 const guest='33333333-3333-4333-8333-333333333333';
 const claim=(who,code)=>social(db,who,{action:'claim',code});
 await db.exec('BEGIN; UPDATE hm_arena.gift SET coins=25');
 try{
  assert.equal((await claim(ids[0],ca)).body.coins,0);
  let rev=0;
  for(const marker of ['battle','activeBattle','ticket','pve','hm304']){
   await db.query('SELECT cloud_v1.save($1,$2,$3)',[guest,rev++,JSON.stringify({...payload,battle:null,[marker]:{v:1}})]);
   const busy=await claim(guest,ca);
   assert.equal(busy.status,409);assert.equal(busy.body.reason,'hero-busy');
   assert.equal((await latest(guest)).revision,rev);
  }
  await db.query('SELECT cloud_v1.save($1,$2,$3)',[guest,rev++,JSON.stringify({...payload,battle:null})]);
  assert.equal((await claim(guest,ca)).body.coins,25);
  assert.equal((await claim(guest,cb)).body.coins,0);
  assert.equal((await latest(guest)).payload.coins,payload.coins+25);
  assert.equal((await latest(guest)).revision,rev+1);
 }finally{await db.exec('ROLLBACK')}
 assert.equal((await contact(0,'request',cb)).body.friends[0].online,false);
 assert.notEqual((await contact(0,'accept',cb)).status,200);
 assert.notEqual((await contact(0,'challenge',cb)).status,200);
 assert.equal((await contact(1,'accept',ca)).body.friends[0].online,true);
 assert.equal((await contact(0,'challenge',cb,true)).status,503);
 const challenge=async()=>{
  assert.equal((await contact(0,'challenge',cb)).status,200);
  const status=(await req(0,'status')).body;
  assert.ok(status.direct&&!status.code);
  const token=(await contact(1,'list')).body.friends[0].invitation;
  assert.ok(token);return token;
 };
 const token=await challenge();
 ids.push('33333333-3333-4333-8333-333333333333');
 assert.equal((await req(2,'accept',{code:token})).body.reason,'invalid-invite');
 ids.pop();
 await contact(1,'remove',ca);
 assert.equal((await req(1,'accept',{code:token})).body.reason,'invalid-invite');
 await contact(1,'request',ca);await contact(0,'accept',cb);
 await challenge();await contact(1,'decline',ca);
 assert.equal((await req(0,'status')).body.state,'idle');
 let start;
 if(process.env.CHROMIUM){
  const invite=(await req(0,'invite')).body;
  assert.equal(invite.state,'invited');
  assert.equal((await req(0,"status")).body.code,invite.code);
  await req(0,'leave');
  start=(await req(1,'accept',{code:await challenge()})).body.view;
 }else{
 assert.equal((await req(0,'queue')).body.state,'queued');
 assert.equal((await req(0,"status")).body.state,"queued");
 assert.equal((await storage.readStatus(ids[0],now+21000)).status.state,"idle");
 assert.equal(await storage.due(now),false);
 assert.equal(await storage.due(now+21000),true);
 now+=1234;
 start=(await req(1,'queue')).body.view;
 }
 assert.equal((await claim(ids[0],cb)).body.reason,'hero-busy');
 assert.equal((await latest(ids[0])).revision,1);
 const i=start.you===start.turn?1:0,other=1-i;
 const cmd=(key,revision,requestId)=>({v:2,kind:'item',matchId:start.matchId,key,revision,requestId});
 if(process.env.CHROMIUM){
  const browser=await require('playwright').chromium.launch({executablePath:process.env.CHROMIUM});
  try{
   const pages=[],errors=[];
   for(const [n,width,height] of [[i,360,740],[other,1366,768]]){
    const page=await browser.newPage({viewport:{width,height},serviceWorkers:'block'});
    pages.push(page);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,100))});
    await page.addInitScript(()=>Object.defineProperty(navigator,'serviceWorker',{value:undefined}));
    await page.route('**/*',async route=>{
     const r=route.request(),path=new URL(r.url()).pathname;
     if(['/qa/hm/command','/qa/hm/status'].includes(path)){
      const result=await req(n,path.split('/').pop(),r.postDataJSON()||{});
      return route.fulfill({status:result.status,json:{...result.body,serverTimeMs:1000}});
     }
     const file=path.startsWith('/online/')?root+path:process.cwd()+path;
     if(fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
     return route.fulfill({json:{}});
    });
    await page.goto('http://127.0.0.1:8145/online/battle.html#hm-arena');
    await page.waitForSelector('#bagbar [data-item="scroll"]',{timeout:6000});
    assert.equal(await page.locator('#bagbar [data-item="scroll"]').isEnabled(),n===i);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth));
   }
   const [me,them]=pages;
   await me.locator('#bagbar [data-item="scroll"]').click({timeout:3000});
   await me.waitForSelector('#bagbar [data-item="scroll"]:disabled',{timeout:4000});
   await them.waitForFunction(()=>document.body.textContent.includes('Свиток спешки'),null,{timeout:5000});
   await me.locator('#bagbar [data-elx="stones:1"]').click({timeout:3000});
   await me.waitForSelector('#bagbar [data-elx="stones:1"]:disabled',{timeout:4000});
   await me.locator('#bagbar [data-elx="defense:6"]').click({timeout:3000});
   await me.waitForSelector('#fighter-left .elx-badge',{timeout:4000});
   await them.waitForSelector('#fighter-right .elx-badge',{timeout:5000});
   await me.reload();
   await me.waitForSelector('#bagbar [data-elx="stones:1"]:disabled',{timeout:6000});
   assert.equal(await me.locator('#bagbar [data-item="scroll"] b').textContent(),'1');
   assert.equal(await me.locator('#fighter-left .elx-badge i').textContent(),'10');
   const cells=me.locator('#board [role=gridcell]');
   assert.equal(await cells.count(),36);
   // Enter the grid with Tab, then drive a real server-approved move with the keyboard.
   await cells.first().focus();
   await me.keyboard.press('Shift+Tab');await me.keyboard.press('Tab');
   assert.ok(await cells.first().evaluate(el=>el===document.activeElement));
   const current=(await req(i,'status')).body.view;
   const [{a,b}]=require('../js/engine.js').legalMoves(current.board.typ,true);
   for(let j=0;j<Math.floor(a/6);j++)await me.keyboard.press('ArrowDown');
   for(let j=0;j<a%6;j++)await me.keyboard.press('ArrowRight');
   await me.keyboard.press('Enter');
   assert.equal(await cells.nth(a).getAttribute('aria-selected'),'true');
   await me.keyboard.press(b-a===1?'ArrowRight':'ArrowDown');
   await me.keyboard.press('Space');
   for(const page of pages)await page.waitForFunction(()=>document.getElementById('moves').textContent==='1',null,{timeout:9000});
   assert.ok(await cells.nth(b).evaluate(el=>el===document.activeElement));
   assert.deepEqual(errors,[]);
   const frames=(await db.query("SELECT detail FROM hm_arena.steps WHERE match_id=$1 ORDER BY rev",[start.matchId])).rows;
   assert.deepEqual(frames.map(f=>f.detail.action.key||f.detail.action.kind),['start','scroll','stones:1','defense:6','swap']);
   assert.deepEqual(frames.at(-1).detail.board.typ,(await req(i,'status')).body.view.board.typ);
   console.log('PASS: two Chromium clients, scroll, elixir, reconnect, keyboard swap');
  }finally{await browser.close()}
  await db.close();return;
 }
 const first=cmd('scroll',0,'a');
 assert.equal((await req(other,'command',first)).body.reason,'wrong-turn');
 assert.equal((await req(i,'command',{...first,amount:2})).status,409);
 assert.equal((await req(i,'command',cmd('health:1',0,'full'))).body.reason,'full-health');
 fault=true;
 assert.equal((await req(i,'command',first)).status,503);
 fault=false;
 assert.equal((await latest(ids[i])).revision,1);
 const [one,two]=await Promise.all([req(i,'command',first),req(i,'command',first)]);
 for(const x of [one,two]){
  assert.equal(x.status,200,JSON.stringify(x.body.reason));
  assert.equal(x.body.view.revision,1);
  assert.equal(x.body.view.fighters[start.turn].bag.scroll,1);
 }
 assert.equal((await req(i,'command',cmd('scroll',1,'b'))).body.reason,'already-used-this-turn');
 assert.equal((await req(i,'command',cmd('stones:1',1,'c'))).status,200);
 const opp=(await req(other,'status')).body.view;
 assert.equal(opp.fighters[start.turn].bag,undefined);
 assert.equal(opp.effects.events[0].key,'stones:1');
 const saved=await latest(ids[i]);
 assert.equal(saved.revision,3);assert.equal(saved.payload.backpack.scroll,1);
 assert.equal(saved.payload.elixirs.bag['stones:1'],1);assert.equal(saved.payload.coins,123);
 assert.equal((await latest(ids[other])).revision,1);
 await db.query('select cloud_v1.save($1,3,$2)',[ids[i],JSON.stringify({...saved.payload,coins:456})]);
 assert.equal((await req(i,'command',cmd('dust',2,'d'))).body.reason,'inventory-changed');
 assert.equal((await latest(ids[i])).revision,4);
 assert.equal((await req(i,'status')).body.view.revision,2);
 assert.equal(await storage.due(now),false);
 await db.query(`INSERT INTO hm_arena.rooms(id,record)
  SELECT 'load-'||i,jsonb_set(jsonb_set(record,'{matchId}',to_jsonb('load-'||i)),'{state,clock,deadlineMs}',to_jsonb($1::bigint))
  FROM hm_arena.rooms CROSS JOIN generate_series(1,24) i`,[start.deadlineMs+60000]);
 locked=0;
 now=start.deadlineMs+1;
 assert.equal(await storage.due(now),true);
 await match.tick();
 assert.equal(locked,1);
 assert.equal((await db.query("SELECT record FROM hm_arena.rooms WHERE id=$1",[start.matchId])).rows[0].record.waitMs,1234);
 await db.query("DELETE FROM hm_arena.rooms WHERE id LIKE 'load-%'");
 assert.equal((await req(other,'status')).body.view.revision,3);
 const turn=(await req(other,'status')).body.view;
 assert.equal(turn.turn,turn.you);
 const {a,b}=require(root+'/core/tools/vendor/hm-core/engine.cjs').legalMoves(turn.board.typ.slice())[0];
 const move={v:2,kind:'swap',matchId:start.matchId,requestId:'swap1',a,b,revision:turn.revision};
 const after=(await req(other,'command',move)).body.view;
 assert.equal(after.revision,4);
 assert.deepEqual((await req(i,'status')).body.view.board,after.board);
 await db.close();console.log('PASS: two players, ownership, rejection, rollback, duplicate, public FX, private stock, stale save');
})().catch(e=>{console.error(e);process.exit(1)});
