'use strict';
const assert=require('node:assert/strict'),{createMatchmakingQA}=require('../tools/hm-authoritative-matchmaking.cjs');
async function trial(stores,label){
 let now=1000;
 const ids=['a','b','c'],tokens=Object.fromEntries(ids.map((id,i)=>[id,(i+1).toString(16).repeat(64)]));
 const make=storage=>createMatchmakingQA({storage,clock:()=>now,identify:async t=>ids.find(id=>tokens[id]===t),loadTrustedProfile:async id=>({level:31,faction:id==='a'?'human':'dwarf',gear:{},spells:['fire']})});
 const s1=make(stores[0]),s2=stores.length>1?make(stores[1]):s1;
 const req=(s,id,route,input={})=>s.request({method:['status','history'].includes(route)?'GET':'POST',path:'/qa/hm/'+route,headers:{cookie:'__Host-wip='+tokens[id],origin:'https://wipgame.ru','content-type':'application/json'},raw:JSON.stringify(input)});
 await req(s1,'a','queue');await req(s2,'b','queue');
 const initial=(await req(s1,'a','status')).body.view,matchId=initial.matchId;
 assert.equal((await req(s1,'a','rematch',{matchId})).status,409);
 async function finish(){
  for(let i=0;i<12;i++){const x=(await req(s1,'a','status')).body;if(x.view.result)return x;now=x.view.deadlineMs;await s1.tick();}
  throw Error('Battle did not finish');
 }
 const ended=await finish();assert.ok(ended.view.result);
 const h1=(await req(s1,'a','history')).body,h2=(await req(s2,'b','history')).body;
 assert.equal(h1.totals.battles,1);assert.equal(h2.totals.battles,1);assert.equal(h1.items[0].matchId,matchId);
 assert.equal(h1.totals.wins+h2.totals.wins,ended.view.result.winner==='draw'?0:1);
 assert.equal((await req(s2,'c','history')).body.totals.battles,0);
 for(const item of h1.items){assert.deepEqual(Object.keys(item).sort(),['endedAt','hero','matchId','opponent','reason','result'].sort());assert.deepEqual(Object.keys(item.opponent).sort(),['faction','level']);}

 assert.equal((await req(s1,'c','rematch',{matchId})).status,409);
 const first=await req(s1,'a','rematch',{matchId});assert.equal(first.body.rematch.mine,true);assert.equal(first.body.view.matchId,matchId);
 assert.equal((await req(s2,'b','status')).body.rematch.opponent,true);
 const same=await req(s1,'a','rematch',{matchId});assert.deepEqual(same.body,first.body);
 now+=60001;assert.equal((await req(s2,'b','status')).body.rematch,null);
 const second=await req(s2,'b','rematch',{matchId});assert.equal(second.body.rematch.mine,true);assert.equal(second.body.view.matchId,matchId);
 const results=await Promise.all([req(s1,'a','rematch',{matchId}),req(s2,'a','rematch',{matchId})]);assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
 const A=(await req(s1,'a','status')).body.view,B=(await req(s2,'b','status')).body.view;
 assert.notEqual(A.matchId,matchId);assert.equal(A.matchId,B.matchId);assert.notEqual(A.you,initial.you);assert.equal(A.revision,0);assert.equal(A.result,null);
 for(const f of Object.values(A.fighters)){assert.equal(f.hp,f.max);assert.equal(f.charge,0);assert.ok(Object.values(f.counts).every(n=>n===0));}
 assert.equal((await req(s2,'b','rematch',{matchId})).status,409);
 assert.deepEqual((await req(s1,'a','history')).body,h1);
 await finish();assert.equal((await req(s1,'a','leave')).status,200);
 assert.equal((await req(s2,'b','status')).body.rematchAvailable,false);
 assert.equal((await req(s2,'b','rematch',{matchId:A.matchId})).status,409);
 assert.equal((await req(s2,'b','history')).body.totals.battles,2);
 assert.equal((await req(s1,'a','history')).body.totals.battles,2);
 assert.equal((await req(s2,'b','leave')).status,200);
 const finalHistory=(await req(s1,'a','history')).body;
 assert.equal(finalHistory.totals.battles,2);assert.equal(new Set(finalHistory.items.map(x=>x.matchId)).size,2);
 assert.equal(finalHistory.totals.wins+finalHistory.totals.losses+finalHistory.totals.draws,2);
 if(stores.length)assert.deepEqual((await req(make(stores[0]),'a','history')).body,finalHistory);
 console.log('HM_HISTORY_QA '+JSON.stringify({storage:label,completed:2,archiveAfterRematch:true,archiveAfterLeave:true,noDuplicates:true,private:true,totals:true,reopen:!!stores.length}));
 console.log('HM_REMATCH_QA '+JSON.stringify({storage:label,mutualConsent:true,expiry:true,duplicateSafe:true,outsiderRejected:true,freshState:true,reversedSides:true,leaveInvalidates:true}));
}
(async()=>{
 if(process.argv.includes('--postgres')){
  if(!process.env.HM_QA_DATABASE_URL)throw Error('QA DB required');
  const {Pool}=require('../server/node_modules/pg'),{openMatchPGQA}=require('../tools/hm-authoritative-pg-store.cjs'),{openMatchRowsQA}=require('../tools/hm-authoritative-pg-rows.cjs');
  const pools=[new Pool({connectionString:process.env.HM_QA_DATABASE_URL}),new Pool({connectionString:process.env.HM_QA_DATABASE_URL})];
  try{
   for(const [label,open] of [['postgres',openMatchPGQA],['postgres-rows',openMatchRowsQA]]){
    const stores=[];for(const p of pools)stores.push(await open(p));
    if(label==='postgres'){await pools[0].query('UPDATE hm_match_qa.state SET revision=0,snapshot=$1::jsonb WHERE id=1',[JSON.stringify({version:1,queue:[],invites:[],rooms:[],byAccount:[]})]);}
    else{await pools[0].query('DELETE FROM hm_match_rows_qa.members; DELETE FROM hm_match_rows_qa.rooms');await pools[0].query('UPDATE hm_match_rows_qa.lobby SET waiting=$1::jsonb WHERE id=1',[JSON.stringify({queue:[],invites:[]})]);}
    await trial(stores,label);
   }
  }finally{await Promise.all(pools.map(p=>p.end()));}
 }else await trial([],'memory');
})().catch(e=>{console.error(e);process.exitCode=1;});
