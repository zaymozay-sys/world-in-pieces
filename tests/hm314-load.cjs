// Isolated, disposable PostgreSQL cluster. Requires an empty cluster with no wip_hm database.
'use strict';
const {Pool}=require('pg'),fs=require('fs'),assert=require('assert/strict'),{randomUUID}=require('crypto');
const root=require('path').resolve(process.argv[2]),read=p=>fs.readFileSync(p,'utf8');
const {openArenaStore}=require(root+'/core/tools/hm-authoritative-pg-rows.cjs');
const {createMatchmakingQA}=require(root+'/core/tools/hm-authoritative-matchmaking.cjs');
const {arenaInventory}=require(root+'/core/tools/hm-authoritative-card.cjs');
const {social}=require(root+'/core/tools/hm-authoritative-social.cjs');
const {createHandler}=require('../ops/hm005/hm-analytics-http.cjs');
assert.ok(process.env.PGHOST?.startsWith('/tmp/'));
(async()=>{
 const setup=new Pool({database:'postgres',user:'postgres'});
 await setup.query('CREATE DATABASE wip_hm');await setup.end();
 const db=new Pool({database:'wip_hm',user:'postgres'});
 const cloud=read('ops/database-v1.sh');
 await db.query('CREATE ROLE hm_arena LOGIN; CREATE ROLE hm_analytics_app LOGIN; CREATE SCHEMA cloud_v1;'+
 cloud.slice(cloud.indexOf('CREATE TABLE IF NOT EXISTS cloud_v1.saves'),cloud.indexOf('$fn$;',cloud.indexOf('CREATE TABLE IF NOT EXISTS cloud_v1.saves'))+5)+
 `CREATE SCHEMA hm_analytics;
 CREATE VIEW hm_analytics.latest AS SELECT DISTINCT ON(account_id) account_id,revision,payload campaign FROM cloud_v1.saves ORDER BY account_id,revision DESC;
 CREATE TABLE hm_analytics.players(account_id uuid primary key);
 CREATE TABLE hm_analytics.characters(account_id text primary key,character_id uuid default gen_random_uuid());
 CREATE TABLE hm_analytics.live_accounts(account_id text primary key);
 CREATE TABLE hm_analytics.events(event_id uuid,character_id uuid,kind text,source text,game_version text,data jsonb);
 GRANT USAGE ON SCHEMA hm_analytics TO hm_analytics_app; GRANT SELECT ON hm_analytics.latest TO hm_analytics_app;`+read('ops/hm005/schema.sql'));
 await db.query('BEGIN;'+read(root+'/arena-items.sql')+read(root+'/arena-social.sql')+read(root+'/arena-social.sql')+'COMMIT;');
 if(process.env.HM_TEST_UPGRADE){
  for(const phase of ['previous','next','previous','next']){
   const base=process.env.HM_TEST_UPGRADE+'/'+phase;
   await db.query(read(base+'.sql'));
   const r=await db.query("SELECT prosrc FROM pg_proc WHERE oid='hm_arena.claim(uuid,text)'::regprocedure AND prosecdef");
   assert.equal(r.rows[0].prosrc,read(base+'.body'));
  }
 }
 const pool=new Pool({database:'wip_hm',user:'hm_arena',max:6}),storage=await openArenaStore(pool);
 const n=Number(process.env.HM_TEST_ROOMS||16),ids=Array.from({length:n*2},()=>randomUUID());
 const idle=Array.from({length:Number(process.env.HM_TEST_IDLE||0)},()=>randomUUID());
 const clients=ids.concat(idle);
 const payload={coins:100,backpack:{},elixirs:{bag:{}}};
 await Promise.all(ids.map((id,i)=>db.query('SELECT cloud_v1.save($1,0,$2)',[id,{...payload,name:'Player '+i}])));
 await require('./faces349.cjs')({db,pool,root,Pool,ids});
 const act=(i,action,code)=>social(pool,ids[i],{action,code});
 const {world}=require(root+'/core/tools/hm-authoritative-world.cjs');
 const saved=(i,pos,seed=42)=>({name:'Hero '+i,xp:10,gender:'f',faction:'elf',map:{seed,ver:8,pos,revealed:[1,2,3]}});
 const x=randomUUID(),y=randomUUID();
 const readWorld=(id,d)=>world(pool,id,d,5);
 const villageHero=(i,pos,seed)=>{const d=saved(i,pos,seed);d.map.revealed=[1395,1396];return d};
 const aVillage=villageHero(1,1395,42),bVillage=villageHero(2,1396,55);
 const human={...aVillage,faction:'human',winter:true};
 const seen=async()=> (await readWorld(y,bVillage)).people[0].profile;
 await readWorld(x,human);
 assert.equal((await seen()).winter,undefined);
 await db.query('CREATE TABLE cloud_v1.winter27(owner_id text PRIMARY KEY,gender text,nickname text)');
 await db.query("INSERT INTO cloud_v1.winter27 VALUES($1,'f','private')",[x]);
 await readWorld(x,human);
 assert.deepEqual(await seen(),{name:human.name,faction:'human',gender:'f',level:5,winter:true});
 for(const other of [{...human,gender:'m'},{...human,cosmetics:{portrait:'classic'}},aVillage]){
  await readWorld(x,other);
  const shown=await seen();
  assert.equal(shown.winter,undefined);
  assert.equal(shown.cosmetics,undefined);
 }
 console.log('PASS verified gift, missing table, privacy, classic, gender and faction');
 await readWorld(x,aVillage);
 await db.query("INSERT INTO hm_arena.rooms(id,record) VALUES('past',$1)",[{matchId:'past',state:{result:{winner:'left'}}}]);
 await db.query("INSERT INTO hm_arena.members VALUES($1,'past')",[x]);
 assert.equal((await readWorld(y,bVillage)).people.length,1);
 await db.query("UPDATE hm_arena.rooms SET record=record-'state' WHERE id='past'");
 assert.equal((await readWorld(y,bVillage)).others,0);
 await db.query("DELETE FROM hm_arena.members WHERE room='past'; DELETE FROM hm_arena.rooms WHERE id='past'");
 for(const code of [0,121,1.2,"hello"])assert.equal((await social(pool,x,{action:"say",code})).status,400);
 assert.equal((await social(pool,x,{action:"say",code:120})).status,200);
 assert.equal((await readWorld(y,bVillage)).people[0].saying,120);
 assert.equal((await social(pool,x,{action:"reaction",code:2})).status,409);
 await db.query("UPDATE hm_arena.world_people SET reacted=NULL");
 assert.equal((await social(pool,x,{action:'reaction',code:25})).status,400);
 assert.equal((await social(pool,x,{action:'reaction',code:24})).status,200);
 assert.equal((await social(pool,x,{action:'reaction',code:1})).status,409);
 assert.equal((await readWorld(y,bVillage)).people[0].reaction,24);
 assert.equal((await readWorld(y,bVillage)).people[0].pos,1395);
 assert.equal((await readWorld(x,aVillage)).people[0].pos,1396);
 const fog=await readWorld(x,{...aVillage,map:{...aVillage.map,revealed:[1395]}});
 assert.deepEqual(fog,{area:'map:42:8:0',others:1,people:[]});
 assert.equal((await readWorld(y,bVillage)).people.length,1);
 assert.equal((await readWorld(x,aVillage)).people.length,1);
 assert.equal((await readWorld(x,villageHero(1,1,42))).people.length,1);
 const createHero=require(root+'/core/server/accounts/hm-hero-model.cjs').createHero;
 const home={...createHero({name:'Север',gender:'f',faction:'elf'}),...saved(1,1)};
 home.map.revealed.push(1395,1396);
 await db.query('SELECT cloud_v1.save($1,0,$2)',[x,home]);
 await db.query('SELECT cloud_v1.save($1,0,$2)',[y,{...createHero({name:'Восток',gender:'f',faction:'elf'}),...saved(2,2)}]);
 const contact=(id,action,code)=>social(pool,id,{action,code});
 await readWorld(y,saved(2,2));
 const near=await readWorld(x,saved(1,1));
 assert.equal(near.people.length,1);
 const t=near.people[0].token;
 assert.ok(!JSON.stringify(near).includes(y));assert.equal(near.people[0].pos,2);
 await readWorld(y,saved(2,3));assert.equal((await readWorld(x,saved(1,1))).people[0].pos,3);
 await readWorld(y,saved(2,4));assert.equal((await readWorld(x,saved(1,1))).people.length,0);
 assert.equal((await contact(x,'world-duel',t)).status,409);
 for(const loc of ['map','castle','island','tower']){
  const hero=(i,seed,floor)=>({...saved(i,i,seed),loc,[loc]:{seed,ver:8,pos:i,revealed:[1,2,3],floor}});
  const one=hero(1,42,2),two=hero(2,55,2),before=JSON.stringify([one,two]);
  await readWorld(x,one);
  assert.equal((await readWorld(y,two)).people[0].pos,1);
  assert.equal((await readWorld(x,one)).people[0].pos,2);
  assert.equal(JSON.stringify([one,two]),before);
  if(loc==='tower')assert.equal((await readWorld(y,hero(2,55,3))).people.length,0);
  two[loc].ver=7;
  assert.equal((await readWorld(y,two)).people.length,0);
 }
 await readWorld(x,saved(1,1));
 assert.equal((await readWorld(y,{...bVillage,loc:'castle',castle:bVillage.map})).people.length,0);
 await readWorld(y,saved(2,2,55));
 assert.equal((await readWorld(x,saved(1,1))).people.length,1);
 const inspection=await contact(x,'world-inspect',t);
 assert.equal(inspection.status,200);
 const cmp=inspection.body.comparison;
 assert.deepEqual(Object.keys(cmp.self).sort(),['block','cunning','defense','fury','initiative','level','max','power','ricochet','venom']);
 assert.ok(cmp.other.max>0&&cmp.self.level===cmp.other.level);
 assert.ok(Object.values(cmp.self).every(Number.isFinite));
 assert.ok(!JSON.stringify(inspection).includes(y));
 assert.equal((await contact(x,'world-duel',t)).status,200);
 await readWorld(x,saved(1,1));
 await readWorld(y,saved(2,2));
 const guest=(await contact(y,'list')).body.friends.find(f=>f.state==='guest');
 assert.ok(guest.invitation);
 assert.equal((await contact(y,'decline',guest.code)).status,200);
 assert.equal((await contact(x,'world-duel',t)).body.reason,'cooldown');
 assert.equal((await contact(x,'world-request',t)).status,200);
 for(const code of ['hello',-1,1.2,91,null])assert.equal((await contact(x,'signal',code)).status,400);
 assert.equal((await contact(x,'signal',60)).status,200);
 assert.equal((await contact(x,'signal',2)).status,409);
 assert.equal((await contact(x,'mood',1)).status,200);
 const asker=(await readWorld(y,saved(2,2))).people[0];
 assert.equal(asker.link,'received');
 assert.equal(asker.phrase,null);assert.equal(asker.mood,null);
 assert.equal((await contact(y,'list')).body.friends[0].phrase,null);
 assert.equal((await contact(x,'world-meet',t)).status,409);
 assert.equal((await contact(y,'world-accept',asker.token)).status,200);
 assert.equal((await readWorld(x,saved(1,1))).people[0].link,'friend');
 const target=(await contact(x,'list')).body.friends.find(f=>f.state==='friend');
 assert.equal((await contact(y,'mood',5)).status,200);
 assert.equal((await contact(x,'challenge',target.code)).body.reason,'quiet');
 assert.equal((await contact(x,'world-meet',t)).status,409);
 assert.equal((await contact(y,'mood',0)).status,200);
 await readWorld(x,saved(1,1395));
 assert.equal((await contact(x,'world-meet',t)).status,409);
 await readWorld(x,saved(1,1));
 assert.equal((await contact(x,'world-meet',t)).status,200);
 assert.equal((await contact(x,'world-meet',t)).body.reason,'meeting-wait');
 const invitation=(await readWorld(y,saved(2,2))).people[0].invitation;
 assert.match(invitation,/^[a-f0-9]{16}$/);
 assert.equal((await readWorld(y,saved(2,2))).people[0].invited_route,false);
 assert.equal((await contact(x,'world-coming',invitation)).status,409);
 assert.equal((await contact(y,'world-coming',invitation)).status,200);
 assert.equal((await readWorld(y,saved(2,2))).people[0].invited_route,true);
 assert.equal((await contact(y,'world-later',invitation)).status,409);
 assert.equal((await readWorld(x,saved(1,1))).people[0].response,'coming');
 await db.query("UPDATE hm_arena.rendezvous SET created=now()-interval '61 seconds'");
 assert.equal((await readWorld(y,saved(2,2))).people[0].invited_route,false);
 assert.equal((await readWorld(x,saved(1,1))).people[0].response,null);
 assert.equal((await contact(y,'signal',90)).status,200);
 assert.equal((await contact(x,'list')).body.friends[0].phrase,90);
 const buddy=(await readWorld(y,saved(2,2))).people[0];
 assert.equal(buddy.mood,1);assert.equal(buddy.phrase,60);
 assert.equal((await contact(y,'list')).body.friends[0].phrase,60);
 await db.query("UPDATE hm_arena.signals SET sent=now()-interval '4 minutes',changed=now()-interval '31 minutes' WHERE actor=$1",[x]);
 assert.equal((await contact(x,'banner',1919)).status,200);
 assert.equal((await contact(x,'banner',1920)).status,400);
 assert.equal((await contact(x,'highlights')).body.card.style,1919);
 assert.equal((await contact(x,'block',target.code)).status,200);
 const otherCode=(await contact(y,'list')).body.friends[0].code;
 assert.equal((await contact(y,'challenge',otherCode)).body.reason,'quiet');
 assert.equal((await contact(x,'list')).body.friends[0].phrase,null);
 assert.equal((await contact(x,'unblock',target.code)).status,200);
 assert.equal((await contact(y,'challenge',otherCode)).status,200);
 assert.equal((await contact(x,'decline',target.code)).status,200);
 assert.equal((await contact(y,'challenge',otherCode)).body.reason,'quiet');
 await db.query("UPDATE hm_arena.silence SET until_time=now()-interval '1 second' WHERE owner=$1",[x]);
 assert.equal((await contact(y,'challenge',otherCode)).status,200);
 assert.equal((await contact(x,'decline',target.code)).status,200);
 assert.ok((await db.query('SELECT refusals FROM hm_arena.silence WHERE owner=$1 AND peer=$2',[x,y])).rows[0].refusals===2);
 await db.query("UPDATE hm_arena.silence SET until_time=now()-interval '1 second' WHERE owner=$1",[x]);
 const expired=(await readWorld(y,saved(2,2))).people[0];
 assert.equal(expired.phrase,null);assert.equal(expired.mood,null);
 assert.equal((await contact(x,'signal',78)).status,200);
 assert.equal((await contact(x,'signal',0)).status,200);
 assert.equal((await contact(y,'list')).body.friends[0].phrase,0);
 await readWorld(y,null);assert.equal((await readWorld(x,saved(1,1))).people.length,0);
 console.log('PASS world movement, fog, different maps, privacy, hidden players, duel, decline, cooldown and friendship');
 if(process.env.HM_TEST_WORLD){
  await readWorld(x,null);
  const crowd=Array.from({length:Number(process.env.HM_TEST_WORLD)},()=>randomUUID());
  for(let step=0;step<2;step++){
   const start=performance.now();
   const batches=await Promise.all(crowd.map((id,i)=>readWorld(id,saved(i,(i+step)%3+1,900))));
   for(const {people} of batches){
    assert.ok(people.length<crowd.length);
    if(step)assert.equal(people.length,crowd.length-1);
   }
   console.log('PASS map wave',step+1,'players',crowd.length,'ms',Math.round(performance.now()-start));
  }
  await Promise.all(crowd.map(id=>readWorld(id,null)));
 }
 const ref=(await act(0,'list')).body.code;
 assert.equal((await act(1,'list')).body.gift,10000);
 assert.equal((await act(0,'claim',ref)).body.coins,0);
 assert.equal((await Promise.all(Array.from({length:12},()=>act(1,'claim',ref)))).reduce((a,v)=>a+v.body.coins,0),10000);
 assert.equal((await db.query('SELECT campaign FROM hm_arena.cards WHERE account_id=$1',[ids[1]])).rows[0].campaign.coins,10100);
 assert.equal((await act(1,'claim',(await act(2,'list')).body.code)).body.coins,0);
 let now=Date.now();
 const workers=Array.from({length:4},()=>createMatchmakingQA({storage,tacticalProfile:'progress',restrictedStage:true,identify:t=>clients[parseInt(t.slice(0,8),16)],clock:()=>now,
 loadTrustedProfile:async()=>({level:10,faction:'human',gear:{},inventory:arenaInventory(payload,1)})}));
 const req=async(i,path='status',body={})=>{
  if(path==='queue'&&i!==ids.length-1)body={...body,allowWatch:true};
  const r=await workers[i%4].request({path:'/qa/hm/'+path,method:['status','history'].includes(path)?'GET':'POST',headers:{origin:'https://wipgame.ru','content-type':'application/json',cookie:'__Host-wip='+i.toString(16).padStart(8,'0').padEnd(64,'0')},raw:JSON.stringify(body)});
  assert.equal(r.status,200,JSON.stringify(r.body).slice(0,150));return r.body;
 };
 let queries=0,locks=0;
 pool.on('connect',instrument);
 function instrument(c){
  if(c.counted)return;
  c.counted=true;
  const query=c.query;
  c.query=function(sql,...args){
   queries++;
   if(/FOR UPDATE/i.test(sql))locks++;
   return query.call(this,sql,...args);
  };
 }
 pool.on('acquire',instrument);
 async function measure(state){
  queries=locks=0;
  const start=performance.now();
  await Promise.all(ids.map(async(_,i)=>assert.equal((await req(i)).state,state)));
  console.log(state,ids.length,'requests',queries,'queries',locks,'locking statements',Math.round(performance.now()-start),'ms');
  assert.equal(queries,ids.length);assert.equal(locks,0);
 }
 await measure('idle');
 const join=async i=>{
  const result=await req(i,'queue',{confirm:true});
  assert.equal(result.state,'queued');
  return result;
 };
 if(process.env.HM_TEST_READY){
  await req(0,'queue',{publish:true});
  assert.equal((await act(0,'overview')).body.hall.length,0);
  const hall=(await act(1,'overview')).body.hall;
  assert.equal(hall.length,1);assert.ok(!JSON.stringify(hall).includes(ids[0]));
  now+=26000;
  assert.equal((await req(0)).state,'queued');
  assert.ok((await req(1,'queue',{pick:hall[0].ticket})).offer);
  await req(1,'leave');await req(0,'leave');
  await join(0);const test=await join(1);
  assert.ok(test.preview.name);assert.ok((await req(0)).preview.level);
  assert.ok(test.offer);assert.equal((await req(0)).offer,test.offer);
  await req(1,'leave');assert.equal((await req(0)).offer,null);
  await join(1);now+=31000;assert.equal((await req(0)).state,'idle');
  await join(0);const offer=(await join(1)).offer;
  assert.equal((await req(0,'queue',{ready:offer})).accepted,true);
  assert.equal((await req(1)).state,'queued');
  assert.equal((await req(1,'queue',{ready:offer})).state,'matched');
 }else{await req(0,'queue');await req(1,'queue');}
 // A slow transaction on one battle must not block unrelated admissions.
 const blocker=await db.connect();
 try{
  await blocker.query('BEGIN');
  await blocker.query('SELECT id FROM hm_arena.rooms FOR UPDATE');
  assert.equal((await req(2,'invite')).state,'invited');
  assert.equal((await req(2,'leave')).state,'idle');
  if(process.env.HM_TEST_READY){
   for(let i=2;i<ids.length;i+=2){
    await join(i);const {offer}=await join(i+1);
    await req(i,'queue',{ready:offer});await req(i+1,'queue',{ready:offer});
   }
  }else await Promise.all(ids.slice(2).map((_,i)=>req(i+2,'queue')));
 }finally{await blocker.query('ROLLBACK');blocker.release();}
 await measure('matched');
 assert.ok(Number.isInteger((await req(0)).honor.left));
 if(process.env.HM_TEST_READY)assert.equal((await act(0,'overview')).body.battles,n);
 console.log('clients',clients.length,'idle',idle.length);
 if(process.env.HM_TEST_UPGRADE)assert.equal((await act(2,'claim',ref)).body.reason,'hero-busy');
 const rooms=await db.query('SELECT * FROM hm_arena.rooms');assert.equal(rooms.rowCount,n);
 assert.ok(rooms.rows.every(({record})=>Number.isSafeInteger(record.rankedAt)));
 const statusView=(await req(0)).view;
 const same=await workers[0].request({path:'/qa/hm/status',method:'GET',headers:{cookie:'__Host-wip='+'0'.repeat(64),'x-hm-view':[statusView.matchId,statusView.revision,statusView.you].join(':')}});
 assert.equal(same.body.unchanged,true);
 const times=[];
 for(let j=0;j<10;j++)await Promise.all(clients.map(async(_,i)=>{
  if(i>=ids.length){assert.equal((await req(i)).state,'idle');return;}
  const t=performance.now();assert.equal((await req(i)).state,'matched');times.push(performance.now()-t);
 }));
 const moves=require(root+'/core/tools/vendor/hm-core/engine.cjs');
 queries=locks=0;
 const moveTimes=[]; await Promise.all(rooms.rows.map(async ({record:r})=>{
  const {a,b}=moves.legalMoves(r.state.board.typ.slice())[0];
  const start=performance.now();await req(ids.indexOf(r.players[r.state.turn]),'command',{v:2,kind:'swap',matchId:r.matchId,requestId:'move1',a,b,revision:0});
  moveTimes.push(performance.now()-start);
 }));
 console.log("queries per move",queries/n,"locks per move",locks/n);
 console.log('swap p95 ms',Math.round(moveTimes.sort((a,b)=>a-b)[Math.ceil(moveTimes.length*.95)-1]));
 const privateRoom=rooms.rows.find(r=>Object.values(r.record.players).includes(ids.at(-1)));
 assert.equal((await db.query("SELECT detail ? 'watch' enabled FROM hm_arena.steps WHERE match_id=$1 AND rev=0",[privateRoom.id])).rows[0].enabled,false);
 const watched=rooms.rows.find(r=>r.id!==privateRoom.id).id;
 const token=(await db.query("SELECT detail->>'watch' AS token FROM hm_arena.steps WHERE match_id=$1 AND rev=0",[watched])).rows[0].token;
 assert.match(token,/^[0-9a-f]{32}$/);
 assert.equal((await act(0,'watch',token+':-1')).status,404);
 const ageStep=rev=>db.query("UPDATE hm_arena.steps SET at=now()-interval '65 seconds' WHERE match_id=$1 AND rev=$2",[watched,rev]);
 await ageStep(0);
 assert.ok((await act(0,'broadcasts')).body.rooms.some(r=>r.token===token));
 const delayed=(await act(0,'watch',token+':-1')).body.steps;
 assert.deepEqual(delayed.map(s=>s.rev),[0]);
 assert.ok(!delayed[0].detail.watch);
 assert.ok((await act(0,'broadcasts')).body.rooms.some(r=>r.token===token&&r.viewers===1));
 await ageStep(1);
 assert.deepEqual((await act(0,'watch',token+':0')).body.steps.map(s=>s.rev),[1]);
 if(process.env.HM_LONG){
  const since=performance.now(),heap=process.memoryUsage().heapUsed;
  let swaps=0,saves=0,rounds=0;
  const user=randomUUID();await db.query('SELECT cloud_v1.save($1,0,$2)',[user,saved(3,1)]);
  for(let k=0;k<Number(process.env.HM_LONG);k++){
   const {rows:active}=await db.query("SELECT record FROM hm_arena.rooms WHERE record#>>'{state,result}' IS NULL");
   if(!active.length)break;
   const jobs=active.map(async({record:r})=>{
    const move=moves.legalMoves(r.state.board.typ.slice())[0];if(!move)return;
    const {a,b}=move;
    const res=await req(ids.indexOf(r.players[r.state.turn]),'command',{v:2,kind:'swap',matchId:r.matchId,requestId:'round'+k,a,b,revision:r.state.revision});
    assert.ok(res.receipt.ok);swaps++;
   });
   jobs.push(readWorld(x,saved(1,1+k%3)),act(0,'watch',token+':0').then(r=>assert.equal(r.status,200)),
    db.query('SELECT cloud_v1.save($1,$2,$3)',[user,k+1,saved(3,1+k%3)]).then(()=>saves++));
   await Promise.all(jobs);rounds++;
  }
  console.log('MIXED', {rounds,swaps,saves,ms:Math.round(performance.now()-since),heapDelta:process.memoryUsage().heapUsed-heap});
  assert.ok(swaps>n*3);
 }
 for(let j=0;j<12;j++){now+=120000;await Promise.all(workers.map(w=>w.tick()));}
 const {rows}=await db.query('SELECT * FROM hm_arena.results');
 assert.equal(rows.length,n);assert.equal(new Set(rows.map(x=>x.battle_no)).size,n);
 await measure('finished');
 const matchId=(await req(0)).view.matchId;
 const peer=ids.indexOf(Object.values(rooms.rows.find(r=>r.id===matchId).record.players).find(id=>id!==ids[0]));
 await req(0,'rematch',{matchId});
 assert.equal((await req(0)).rematch.mine,true);
 assert.equal((await req(peer)).rematch.opponent,true);
 now+=61000;
 assert.equal((await req(peer)).rematch,null);
 await req(peer,'leave');
 assert.equal((await req(0)).rematchAvailable,false);
 if(process.env.HM_TEST_READY){const s=(await req(0,'history')).items[0].series;assert.equal(s.win+s.loss+s.draw,1);}
 const report=(await req(0,'history')).items[0].stats;
 assert.ok(report.damage>=0&&report.heal>=0&&report.casts===0);
 const number=(await req(0,'history')).items[0].number;
 assert.match(number,/^\d{12}$/);
 const replay=(await act(0,'replay',number)).body;
 assert.equal(replay.public,true);
 assert.equal(replay.steps[0].detail.board.typ.length,36);
 assert.ok(replay.steps.at(-1).detail.result);
 assert.ok(!JSON.stringify(replay).includes(ids[0]));
 assert.equal((await act(0,'replay','124')).status,404);
 assert.equal((await contact(x,'salute',number+':1')).status,404);
 assert.equal((await contact(ids[0],'salute',number+':1')).status,200);
 assert.equal((await contact(ids[0],'salute',number+':2')).status,409);
 assert.equal((await contact(ids[peer],'career')).body.thanks[0].number,number);
 assert.equal((await contact(ids[0],'star',number)).status,200);
 assert.equal((await contact(ids[0],'career')).body.rivals[0].star,true);
 assert.equal((await contact(ids[0],'unstar',number)).status,200);
 assert.equal((await contact(ids[0],'device',['phone',100,30,1,0])).status,200);
 assert.equal((await contact(ids[0],'device',['phone',-1,30,1,0])).status,400);
 assert.equal((await contact(x,'rival',number)).body.items.length,0);
 assert.equal((await contact(ids[0],'rival',number)).body.items[0].number,number);
 const monitor=read('ops/hm005/hm-live.cjs').match(/`(INSERT INTO hm_arena.health[^`]+)`/)[1];
 await pool.query(monitor,[new Date(),1,0,0,0,5,0,5]);
 const analytics=new Pool({database:'wip_hm',user:'hm_analytics_app'});
 const api=createHandler({pool:analytics,identify:async()=>({canReadAnalytics:true}),services:{}});
 if(process.env.HM_TEST_READY){
  const stats=await api({path:'/api/analytics/matches',method:'GET'});
  assert.equal(stats.status,200);assert.equal(stats.body.devices[0].kind,'phone');assert.ok(stats.body.daily.some(d=>d.samples>0&&Number.isInteger(d.fast_matches)));
 }
 const requestView={path:'/api/analytics/visibility?a=Scout&b=Ranger',method:'GET'};
 assert.equal((await api(requestView)).status,403);
 const manager=createHandler({pool:analytics,identify:async()=>({canReadAnalytics:true,canManageAnalytics:true}),services:{}});
 await readWorld(x,{...saved(1,1),name:'Scout'});
 await readWorld(y,{...saved(2,1396),name:'Ranger'});
 const lookup={path:'/api/analytics/encounters?name=Scout',method:'GET'};
 assert.equal((await api(lookup)).status,403);
 assert.equal((await manager(lookup)).status,200);
 assert.ok((await manager({path:'/api/analytics/matches',method:'GET'})).body.density.some(c=>c.pos===1396));
 assert.deepEqual((await manager(requestView)).body.items,[{name:'Scout',reason:'visible'},{name:'Ranger',reason:'visible'}]);
 await readWorld(x,{...saved(1,1395),name:'Scout'});
 assert.deepEqual((await manager(requestView)).body.items.map(r=>r.reason),['visible','fog']);
 await readWorld(y,null);
 assert.deepEqual((await manager(requestView)).body.items.map(r=>r.reason),['other-offline','offline']);
 const log=await api({path:'/api/analytics/battle?number='+number,method:'GET'});
 assert.equal(log.body.battle.steps[0].detail.action.kind,'start');
 assert.equal(log.body.battle.steps[1].detail.action.kind,'swap');
 assert.ok(log.body.battle.steps.at(-1).detail.result);
 // Only the opening side played. A bonus turn can leave that player
 // first to time out, so the inactive winner is ineligible for Elo.
 const starters=new Map(rooms.rows.map(({id,record})=>[id,record.state.turn]));
 const rated=process.env.HM_LONG?(await db.query('SELECT match_id FROM hm_arena.rating_log')).rows:rows.filter(r=>r.reason==='timeout-limit'&&r.winner===starters.get(r.match_id));
 assert.equal((await act(0,'leaders')).body.leaders.length,Math.min(50,rated.length*2));
 // Trusted result insert and rating must succeed or roll back together.
 const {finish}=require(root+'/core/server/accounts/hm-live.cjs');
 const {eligible}=require(root+'/core/server/accounts/hm-elo.cjs');
 const event=(left,right)=>({matchId:randomUUID(),players:{left,right},rankedAt:1000,
  played:{left:true,right:true},state:{clock:{lastMs:13000},result:{winner:'left',reason:'hp'},
  fighters:{left:{level:10},right:{level:10}}}});
 const [a,b]=[randomUUID(),randomUUID()],first=event(a,b);
 assert.ok(eligible(first));
 for(const patch of [{friendly:true},{rankedAt:undefined},{rankedAt:1001},{played:{left:true}},
  {state:{...first.state,result:{winner:'draw',reason:'hp'}}}])assert.ok(!eligible({...first,...patch}));
 async function commit(r,rollback=false){
  const c=await pool.connect();
  try{await c.query('BEGIN');await finish(c,r);await c.query(rollback?'ROLLBACK':'COMMIT')}
  catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 const scores=async()=> (await db.query('SELECT elo,played FROM hm_arena.ratings WHERE actor IN ($1,$2) ORDER BY elo',[a,b])).rows;
 await commit(first,true);assert.deepEqual(await scores(),[]);
 await Promise.all([commit(first),commit(first)]);
 assert.deepEqual(await scores(),[{elo:984,played:1},{elo:1016,played:1}]);
 const history=await storage.ratingHistory(a,[first.matchId]);
 assert.deepEqual(history.get(first.matchId),{elo:1016,delta:16});
 await Promise.all([commit(event(b,a)),commit(event(a,b)),commit(event(b,a))]);
 const capped=await scores();
 assert.equal(capped[0].played,3);assert.equal(capped[1].played,3);
 assert.equal(capped[0].elo+capped[1].elo,2000);
 await db.query("UPDATE hm_arena.rating_log SET at_time=now()-interval '25 hours' WHERE match_id=$1",[first.matchId]);
 await commit(event(b,a));assert.equal((await scores())[0].played,4);
 // A battle exactly at Moscow midnight belongs to the new month.
 const boundary="date_trunc('month',now() AT TIME ZONE 'Europe/Moscow') AT TIME ZONE 'Europe/Moscow'";
 await db.query("UPDATE hm_arena.rating_log SET at_time=("+boundary+")-interval '1 second' WHERE match_id=$1",[first.matchId]);
 const tie=event(randomUUID(),randomUUID());
 await commit(tie);
 await db.query("UPDATE hm_arena.rating_log SET at_time=("+boundary+")-interval '2 seconds' WHERE match_id=$1",[tie.matchId]);
 const previous=await social(pool,a,{action:'leaders'});
 assert.equal(previous.body.archive.find(x=>x.me).gain,16);
 assert.equal(previous.body.archive.find(x=>x.me).place,a<tie.players.left?1:2);
 assert.equal(previous.body.archive.length,3);
 assert.deepEqual(previous.body.archive.map(x=>x.gain),[16,16,-16]);
 await db.query("UPDATE hm_arena.rating_log SET at_time=("+boundary+") WHERE match_id=$1",[first.matchId]);
 const current=await social(pool,a,{action:'leaders'});
 assert.ok(!current.body.archive.some(x=>x.me));
 assert.equal(current.body.season.length,Math.min(rated.length*2+2,50));
 if(n<25)assert.equal(current.body.season.find(x=>x.me)?.played,4);
 const rec=(await social(pool,a,{action:'overview'})).body.records;
 assert.ok(rec.peak>=1016&&rec.streak>=1&&rec.best>=16);
 assert.deepEqual((await scores()).map(x=>x.played),[4,4]);
 console.log('PASS Moscow rollover, champions, personal records, preserved ratings');
 console.log('PASS rated result, history, rollback, duplicate, concurrent pair limit and expiry');
 // Last scenario uses real wall time for the invitation, after the simulated timeout clock.
 if(n<256){
  now=Date.now();
  const actorIndex=clients.length;clients.push(x,y);
  const friend=(await contact(y,'list')).body.friends.find(f=>f.state==='friend');
  await contact(y,'remove',friend.code);
  await readWorld(x,saved(1,1));
  const other=(await readWorld(y,saved(2,2))).people.find(p=>p.profile.name==='Hero 1');
  assert.equal((await contact(y,'world-duel',other.token)).status,200);
  const challenge=(await contact(x,'list')).body.friends.find(f=>f.state==='guest');
  const denied=await workers[0].request({method:'POST',path:'/qa/hm/accept',
    headers:{origin:'https://wipgame.ru','content-type':'application/json',cookie:'__Host-wip='+'0'.repeat(64)},raw:JSON.stringify({code:challenge.invitation})});
  assert.equal(denied.status,409);
  const duel=await req(actorIndex,'accept',{code:challenge.invitation});
  assert.equal(duel.state,'matched');
  assert.equal(Number((await db.query('SELECT sum(accepted) AS n FROM hm_arena.challenge_totals')).rows[0].n),1);
  assert.equal((await req(actorIndex+1)).view.matchId,duel.view.matchId);
  const record=(await db.query('SELECT record FROM hm_arena.rooms WHERE id=$1',[duel.view.matchId])).rows[0].record;
  assert.equal(record.friendly,true);assert.ok(!record.rankedAt);
  const privateNo=(await db.query("INSERT INTO hm_arena.results(match_id,a,b,winner,friendly) VALUES($1,$2,$3,'left',true) RETURNING lpad(battle_no::text,12,'0') AS num",[duel.view.matchId,x,y])).rows[0].num;
  assert.equal((await contact(x,'replay',privateNo)).body.public,false);
  assert.equal((await act(0,'replay',privateNo)).status,404);
  console.log('PASS targeted guest acceptance, wrong recipient rejected, unrated duel');
 }
 console.log('PASS',n,'battles,',times.length,'reads, p95 ms',Math.round(times.sort((a,b)=>a-b)[Math.ceil(times.length*.95)-1]),'concurrent moves, finishes, logs, leaderboard and gift');
 await Promise.all([pool.end(),analytics.end(),db.end()]);
})().catch(e=>{console.error(e);process.exit(1)});
