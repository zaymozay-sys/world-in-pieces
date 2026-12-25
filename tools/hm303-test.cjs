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
let seed=303;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
for(const l of Array.from({length:22},(_,i)=>i+1)){
 let old=0,next=0,n=0;
 for(const id of B.ORDER)for(const race of F.ORDER){
 const t=Tiers.tierOfLevel(l),m=B.scaledAt(id,l);
 const left={stats:G.combine(G.statsFor(G.randomLoadout(H.budget(l),random,t),l),F.statsAt(race,H.tierFloat(l)))};
 const right={stats:G.combine(m.stats,m.gearBudget?G.stats(G.randomLoadout(m.gearBudget,random,t)):{})};
 const p=C.firstMoveChance(left,right),q=C.firstMoveChance(left,right,l);
 assert.equal(p,Math.max(5,Math.min(95,50+left.stats.initiative-right.stats.initiative)));
 assert.ok(l<=20?q>=p:q===p);old+=p;next+=q;n++;
 }
 console.log(l,(old/n).toFixed(2),(next/n).toFixed(2))
}
const source=fs.readFileSync('js/hm-campaign.js','utf8');
const profile={name:'Elfi',pid:'p-aaaaaaaa-bbbbbbbb-cccccccc',gender:'f',faction:'elf',xp:157,wins:12,items:[{uid:'a'}],coins:53,loadout:{head:'a'},records:data.records};
const key='gem-match-profile-v2';
let remote={profile,revision:39},owner='a',lost=false,offline=false;
const storage=()=>{const map=new Map();return {map,get length(){return map.size},key:i=>[...map.keys()][i],getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}};
async function boot(local=storage(),choice=false,locks){
 const events={},window={addEventListener:(k,f)=>events[k]=f},tag=()=>({style:{},append(){},showModal(){window.blocked=true}});
 const document={addEventListener:window.addEventListener,body:tag(),createElement:tag,getElementById:()=>null};
 const fetch=async(_,opts)=>{
 if(offline)throw Error();
 if(!opts.method)return {ok:true,json:async()=>({save:structuredClone(remote),account:owner})};
 const j=JSON.parse(opts.body);
 if(j.account!==owner)return {status:403};
 if(j.expected!==remote.revision)return {status:409};
 remote={profile:j.profile,revision:j.expected+1};
 if(lost){lost=false;throw Error()}
 return {ok:true,json:async()=>({revision:remote.revision,account:owner})}
 };
 await vm.runInNewContext(source,{window,document,localStorage:local,sessionStorage:storage(),navigator:{locks},crypto,fetch,AbortSignal,Blob,confirm:()=>choice,setInterval(){},setTimeout:f=>setTimeout(f,5),location:{reload(){window.reload=true}}});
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
 assert.equal(remote.profile.xp,250);assert.ok([...l.map.keys()].some(k=>k.endsWith(':backup')));
 const rev=remote.revision;await boot(l,true);assert.equal(remote.revision,rev);
 const foreign=storage();foreign.setItem(key,JSON.stringify({...profile,xp:999}));
 foreign.setItem('wip-link-1:hm',JSON.stringify({account:'b',hero:profile.pid,revision:2}));
 await boot(foreign,true);assert.equal(remote.profile.xp,250);
 const queue=storage();queue.setItem('wip-pending-v1:hm:a',JSON.stringify({account:'a',expected:39,profile,tail:{...profile,xp:265}}));
 await boot(queue,true);assert.equal(remote.profile.xp,265);
 const f=await boot(storage(),false,{request:async(_,o,fn)=>fn(null)});assert.ok(f.window.blocked);
 owner='b';await e.events.focus();assert.ok(e.window.blocked);
 console.log('PASS cloud, fog, locks, initiative, records')
})().catch(e=>{console.error(e);process.exitCode=1})
