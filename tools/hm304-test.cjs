'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const E=require('../js/engine'),C=require('../js/combat'),B=require('../js/bestiary'),G=require('../js/items'),H=require('../js/hero'),R=require('../js/records');
global.Tiers=require('../js/tiers');
const F=require('../js/factions');
for(const type of [0,1,2,3,9]){
 const board=Array(36).fill(-1);board[0]=board[1]=board[3]=type;
 assert.equal(E.legalMoves(board).length,1);
 const fix=E.restrictionRepair(board,[3],[0,1,3,10]);
 assert.ok(fix.clearLock);assert.deepEqual(fix.reveal.sort(),[0,1,3]);
 assert.deepEqual(E.restrictionRepair(board,[4],[]),{clearLock:false,reveal:[]});
}
const data={},info={result:'win',hit:10,damage:125,turns:6,xp:24,blocks:2,level:5};
assert.equal(R.record(data,info).length,7);
const before=R.clean(data.records).best;
assert.deepEqual(R.record(data,{...info,damage:168,turns:4}),['damage','streak','fastest']);
assert.equal(before.damage.value,125);assert.equal(data.records.best.fastest.value,4);
const source=fs.readFileSync('js/hm-campaign.js','utf8');
const profile={name:'Elfi',pid:'p-aaaaaaaa-bbbbbbbb-cccccccc',gender:'f',faction:'elf',xp:157,wins:12,items:[{uid:'a'}],coins:53,loadout:{head:'a'},records:data.records};
const key='gem-match-profile-v2';
let remote={profile,revision:39},owner='a',lost=false,offline=false;
const storage=()=>{const map=new Map();return {map,get length(){return map.size},key:i=>[...map.keys()][i],getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}};
async function boot(local=storage(),choice=false,locks){
 const events={},window={addEventListener:(k,f)=>events[k]=f,removeEventListener(k,f){if(events[k]===f)delete events[k]}},tag=()=>({style:{},setAttribute(){},append(){},showModal(){window.blocked=true}});
 const document={addEventListener:window.addEventListener,body:tag(),createElement:tag,getElementById:()=>null};
 const fetch=async(_,opts)=>{
 if(offline)throw Error();
 if(!opts.method)return {ok:true,status:200,json:async()=>({save:structuredClone(remote),account:owner})};
 const j=JSON.parse(opts.body);
 if(j.account!==owner)return {status:403};
 if(j.expected!==remote.revision)return {status:409};
 remote={profile:j.profile,revision:j.expected+1};
 if(lost){lost=false;throw Error()}
 return {ok:true,json:async()=>({revision:remote.revision,account:owner})}
 };
 await vm.runInNewContext(source,{window,document,localStorage:local,sessionStorage:storage(),navigator:{locks},crypto,fetch,AbortSignal,Blob,confirm:()=>choice,setInterval(){},clearTimeout,setTimeout:f=>setTimeout(f,5),location:{reload(){window.reload=true}}});
 return {events,window,local,read:()=>JSON.parse(window.HMCampaignStorage.getItem(key)),write:v=>window.HMCampaignStorage.setItem(key,JSON.stringify(v))};
}
const tick=()=>new Promise(r=>setTimeout(r,35));
(async()=>{
 const a=await boot(),b=await boot();
 a.write({...profile,wins:17,xp:208});await tick();assert.equal(remote.revision,40);
 await b.events.focus();assert.ok(b.window.reload);
 const c=await boot(b.local);assert.equal(c.read().xp,208);
 lost=true;c.write({...c.read(),xp:230});await tick();assert.equal(remote.revision,41);
 await a.events.visibilitychange();assert.ok(a.window.reload);
 const d=await boot(a.local);assert.deepEqual(d.read(),remote.profile);
 offline=true;d.write({...d.read(),coins:72});await tick();assert.match(d.window.hmProgressStatus,/Нет соединения/);
 offline=false;await tick();assert.equal(remote.profile.coins,72);
 c.write({...c.read(),xp:239});await tick();assert.ok(c.window.blocked);assert.equal(remote.profile.xp,230);
 assert.ok([...c.local.map.keys()].some(k=>k.startsWith('hm-conflict:')));
 const l=storage();l.setItem(key,JSON.stringify({...profile,xp:250}));const e=await boot(l,true);
 assert.equal(remote.profile.xp,230);assert.ok([...l.map.keys()].some(k=>k.endsWith(':backup')));
 const rev=remote.revision;await boot(l,true);assert.equal(remote.revision,rev);
 const foreign=storage();foreign.setItem(key,JSON.stringify({...profile,xp:999}));
 foreign.setItem('wip-link-1:hm',JSON.stringify({account:'b',hero:profile.pid,revision:2}));
 await boot(foreign,true);assert.equal(remote.profile.xp,230);
 const queue=storage();queue.setItem('wip-pending-v1:hm:a',JSON.stringify({account:'a',expected:39,profile,tail:{...profile,xp:265}}));
 await boot(queue,true);assert.equal(remote.profile.xp,230);
 const f=await boot(storage(),false,{request:async(_,o,fn)=>fn(null)});assert.ok(f.window.blocked);
 const g=await boot(),frame={v:1,cells:[[1,3,true,false]],phase:"left"};g.write({...g.read(),battle:{moved:true},hm304:frame});await tick();assert.deepEqual(remote.profile.hm304,frame);assert.equal(remote.profile.battle,null);
 const h=await boot();assert.deepEqual(structuredClone(h.window.hmResume304),frame);delete h.window.hmResume304;h.write({...h.read(),battle:null,xp:270});await tick();assert.equal(remote.profile.xp,270);assert.ok(!remote.profile.hm304);
 g.write({...g.read(),battle:null,xp:275});await tick();assert.equal(remote.profile.xp,270);assert.ok(g.window.blocked);
 owner='b';await e.events.focus();assert.ok(e.window.blocked);
 console.log('PASS cloud, fog, locks, checkpoint, records')
})().catch(e=>{console.error(e);process.exitCode=1})

const readJS=n=>fs.readFileSync('js/'+n+'.js','utf8');
const art=vm.runInNewContext(readJS('art-files')+'\n'+readJS('art')+'\nArt',{location:{pathname:'/online/'}});
for(const k of ['bg-battle','bg-castle']){
 const url=art.url('ui/'+k);assert.equal(url,'/art/ui/'+k+'.webp');
 assert.ok(fs.statSync('.'+url).size>1000);
}
const game=readJS('game'),rand=require('../js/battlerand');
const cell={ti:0,value:3},fighter={hp:56,max:98,counts:{red:5},buffs:[{kind:'shield'}],poison:4};
const noop=()=>false;
let saved;
const env={host:{main:true},window:{HMCampaignStorage:{}},PET:false,LIVE:null,over:false,
 Profile:{data:{battle:{moved:true}},save(){saved=JSON.parse(JSON.stringify(this.data.hm304));return true}},
 N:6,grid:Array.from({length:6},()=>Array(6).fill(cell)),veiled:new Set([cell]),foeVeiled:new Set(),
 selNow:()=>({id:'wolf'}),MapView:{spawn304:()=>({id:'test'})},fighters:{left:fighter,right:fighter},
 moves:4,rec:{turns:4},battleStartXp:15,battleStyle:{kinds:new Set(['spell'])},locks:{cols:new Set([2]),forSide:'left'},
 battleNo:1,battleLog:[{side:'left',text:'x'}],BattleRand:rand,turnTimerHandle:1,turnTimerLeft:13,
 Bestiary:{MONSTERS:{wolf:{}}},GEM_TYPES:['red'],createTile:t=>({...t,el:{classList:{add:noop}}}),movesEl:{},
 logEvent:(side,text)=>env.battleLog.push({side,text})};
for(const k of 'turnDamage turnEvents turnStats skipStreak invalidStreak invalidStreakR pet petFell petPrank huntBonus specialDone shotKilledMonster strikeKilledMonster'.split(' '))env[k]=0;
for(const k of 'TUT isTraining isArena isChallenge cardFight hideOverlay buildBoard stopTurnTimer applyBattleBg renderLocks $ buildFighter renderCounters renderFighters renderBag renderPetPanel renderEnemyColumn renderMagic setTurn startTurnTimer requestAnimationFrame fitBattleHeight'.split(' '))env[k]=noop;
vm.runInNewContext(game.slice(game.indexOf('let restoring304'),game.indexOf('function startGame()',game.indexOf('let restoring304'))),env);
rand.seed(99);rand.next();env.checkpoint304();const next=rand.next();
env.grid=[];env.fighters={};env.restore304(saved);
assert.equal(rand.next(),next);assert.equal(env.grid[5][5].value,3);assert.equal(env.veiled.size,36);
assert.equal(env.fighters.left.poison,4);assert.ok(env.locks.cols.has(2));assert.equal(env.battleLog[0].text,'x');
console.log('PASS checkpoint roundtrip with simulated UI and original art paths');
const notes=require('../js/whatsnew'),user={seenVersion:'3.0.2'};
assert.ok(notes.check(user,'3.0.4'));assert.ok(!notes.check(user,'3.0.4'));
assert.ok(notes.NOTES['3.0.3']().length&&notes.NOTES['3.0.4']().length);
(async()=>{
 let rev=0,payload;
 const pool={async query(sql,args){
  if(sql.includes('current_user'))return {rows:[{role:'wip_hm',db:'wip_hm'}]};
  if(sql.includes('cloud_v1.save(')){
   if(args[1]!==rev)throw Object.assign(Error('revision_conflict'),{code:'P0001'});
   payload=JSON.parse(args[2]);return {rows:[{rev:++rev}]};
  }
  return {rows:[{payload,revision:rev}]};
 }};
 const connect=()=>require('../server/accounts/cloud.cjs')(pool,'hm',async()=>1);
 const phone=await connect();await phone.save('phone',0,{...profile,hm304:saved});
 const pc=await connect();assert.deepEqual((await pc.latest('pc')).profile.hm304,saved);
 await pc.save('pc',1,{...profile,coins:60});
 await assert.rejects(phone.save('phone',1,{...profile,coins:67}),/revision_conflict/);
 assert.equal((await phone.latest('phone')).profile.coins,60);
 console.log('PASS cloud API with simulated PostgreSQL and update notice');
})().catch(e=>{console.error(e);process.exitCode=1});
