'use strict';
// Synthetic multi-room workload: no live accounts, no live database, no network flooding.
const assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const {createMatchmakingQA}=require('../tools/hm-authoritative-matchmaking.cjs'),E=require('../tools/vendor/hm-core/engine.cjs');
const empty={version:1,queue:[],invites:[],rooms:[],byAccount:[]};
async function parallel(items,fn,width=8){
 let next=0;const out=new Array(items.length);
 await Promise.all(Array.from({length:Math.min(width,items.length)},async()=>{while(next<items.length){const i=next++;out[i]=await fn(items[i],i);}}));return out;
}
async function trial(n,stores=[],label='postgres'){
 const ids=Array.from({length:n*2},(_,i)=>'load-'+i),tokens=new Map(ids.map((id,i)=>[(i+1).toString(16).padStart(64,'0'),id]));
 const byId=new Map([...tokens].map(([t,id])=>[id,t]));
 const profile=id=>({level:31,faction:Number(id.slice(5))%2?'dwarf':'human',gear:{},spells:['fire']});
 const services=(stores.length?stores:[null]).map(storage=>createMatchmakingQA({storage,clock:()=>1000,identify:async t=>tokens.get(t),loadTrustedProfile:async id=>profile(id)}));
 const timings=[];let calls=0;
 async function req(id,route,input={},worker=0){
  const start=performance.now();const res=await services[worker%services.length].request({method:route==='status'?'GET':'POST',path:'/qa/hm/'+route,headers:{cookie:'__Host-wip='+byId.get(id),origin:'https://wipgame.ru','content-type':'application/json'},raw:JSON.stringify(input)});
  timings.push(performance.now()-start);calls++;return res;
 }
 const start=performance.now();
 const q=await parallel(ids,(id,i)=>req(id,'queue',{},i));
 assert.ok(q.every(x=>x.status===200));assert.equal(q.filter(x=>x.body.state==='matched').length,n);
 const views=await parallel(ids,async(id,i)=>{const x=await req(id,'status',{},i);assert.equal(x.status,200);assert.equal(x.body.state,'matched');return {id,v:x.body.view};});
 const rooms=new Map();
 for(const x of views){const list=rooms.get(x.v.matchId)||[];list.push(x);rooms.set(x.v.matchId,list);}
 assert.equal(rooms.size,n);assert.ok([...rooms.values()].every(p=>p.length===2&&p[0].v.you!==p[1].v.you));
 const pairs=[...rooms.values()];
 // Each room gets a valid move and a concurrent exact retry; foreign match IDs and wrong side must not change it.
 await parallel(pairs,async(pair,i)=>{
  const active=pair.find(p=>p.v.turn===p.v.you),passive=pair.find(p=>p!==active),v=active.v;
  const m=E.legalMoves(v.board.typ)[0];assert.ok(m);
  const cmd={v:2,matchId:v.matchId,revision:v.revision,requestId:'load-move-'+i,kind:'swap',a:m.a,b:m.b};
  const bad=await req(passive.id,'command',cmd,i);assert.equal(bad.status,409);
  const foreign=pairs[(i+1)%n][0].v.matchId;
  const rejected=await req(active.id,'command',{...cmd,matchId:foreign},i);assert.equal(rejected.status,409);
  const results=await Promise.all([req(active.id,'command',cmd,i),req(active.id,'command',cmd,i+1)]);
  assert.ok(results.every(x=>x.status===200),JSON.stringify(results.map(x=>({status:x.status,reason:x.body.reason}))));
  assert.deepEqual(results[0].body.receipt,results[1].body.receipt);
  assert.equal(results[1].body.view.revision,v.revision+1);
 });
 await parallel(pairs,async(pair,i)=>{
  const [a,b]=await Promise.all(pair.map((p,j)=>req(p.id,'status',{},i+j)));
  assert.equal(a.body.view.matchId,pair[0].v.matchId);assert.equal(b.body.view.matchId,pair[0].v.matchId);
  assert.equal(a.body.view.revision,1);assert.equal(b.body.view.revision,1);assert.deepEqual(a.body.view.board,b.body.view.board);
 });
 timings.sort((a,b)=>a-b);const pct=p=>Math.round(timings[Math.ceil(p*timings.length)-1]*10)/10;
 console.log('HM_LOAD_QA '+JSON.stringify({storage:stores.length?label:'memory',rooms:n,accounts:ids.length,requests:calls,elapsedMs:Math.round(performance.now()-start),p50Ms:pct(.5),p95Ms:pct(.95),p99Ms:pct(.99),crossRoomRejected:true,wrongTurnRejected:true,duplicateSafe:true,synchronized:true}));
}
(async()=>{
 if(process.argv.includes('--postgres')||process.argv.includes('--rows')){
  const rows=process.argv.includes('--rows');
  const {Pool}=require('../server/node_modules/pg'),{openMatchPGQA}=require('../tools/hm-authoritative-pg-store.cjs');
  if(!process.env.HM_QA_DATABASE_URL)throw Error('QA DB required');
  const pools=[new Pool({connectionString:process.env.HM_QA_DATABASE_URL,max:2}),new Pool({connectionString:process.env.HM_QA_DATABASE_URL,max:2})];
  try{
   const stores=[];for(const p of pools)stores.push(await (rows?require('../tools/hm-authoritative-pg-rows.cjs').openMatchRowsQA:openMatchPGQA)(p));
   for(const n of [10,50,100]){if(rows){await pools[0].query('DELETE FROM hm_match_rows_qa.members; DELETE FROM hm_match_rows_qa.rooms');await pools[0].query('UPDATE hm_match_rows_qa.lobby SET waiting=$1::jsonb WHERE id=1',[JSON.stringify({queue:[],invites:[]})]);}else await pools[0].query('UPDATE hm_match_qa.state SET revision=0,snapshot=$1::jsonb WHERE id=1',[JSON.stringify(empty)]);await trial(n,stores,rows?'postgres-rows':'postgres');}
  }finally{await Promise.all(pools.map(p=>p.end()));}
 }else for(const n of [10,50,100])await trial(n);
})().catch(e=>{console.error(e);process.exitCode=1;});
