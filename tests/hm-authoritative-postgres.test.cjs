'use strict';
const assert=require('node:assert/strict'),{Pool}=require('../server/node_modules/pg');
const {openMatchPGQA}=require('../tools/hm-authoritative-pg-store.cjs'),{createMatchmakingQA}=require('../tools/hm-authoritative-matchmaking.cjs'),E=require('../tools/vendor/hm-core/engine.cjs');
(async()=>{
 const config={connectionString:process.env.HM_QA_DATABASE_URL,connectionTimeoutMillis:3000};
 if(!config.connectionString)throw Error('HM_QA_DATABASE_URL required');
 let p1=new Pool(config),p2=new Pool(config),p3;
 let now=1000;const ids=['a','b','c','d','e'],tokens=Object.fromEntries(ids.map((id,i)=>[id,(i+1).toString(16).repeat(64)]));
 const profiles={a:{level:31,faction:'human'},b:{level:32,faction:'dwarf'},c:{level:80,faction:'elf'},d:{level:81,faction:'lizard'},e:{level:81,faction:'human'}};
 const service=storage=>createMatchmakingQA({storage,clock:()=>now,identify:async t=>ids.find(id=>tokens[id]===t),loadTrustedProfile:async id=>({...profiles[id],gear:{}})});
 function req(s,id,route,input={}){return s.request({method:route==='status'?'GET':'POST',path:'/qa/hm/'+route,headers:{cookie:'__Host-wip='+tokens[id],origin:'https://wipgame.ru','content-type':'application/json'},raw:JSON.stringify(input)});}
 try{
  const store=await openMatchPGQA(p1);await p1.query("UPDATE hm_match_qa.state SET revision=0,snapshot=$1::jsonb WHERE id=1",[JSON.stringify({version:1,queue:[],invites:[],rooms:[],byAccount:[]})]);
  const s1=service(store),s2=service(await openMatchPGQA(p2));
  const q=await Promise.all([req(s1,'a','queue'),req(s2,'b','queue')]);assert.deepEqual(q.map(x=>x.body.state).sort(),['matched','queued']);
  const A=(await req(s2,'a','status')).body.view,B=(await req(s1,'b','status')).body.view;assert.equal(A.matchId,B.matchId);
  const inv=(await req(s1,'c','invite')).body;assert.equal(inv.state,'invited');
  const accept=await Promise.all([req(s1,'d','accept',{code:inv.code}),req(s2,'e','accept',{code:inv.code})]);assert.deepEqual(accept.map(x=>x.status).sort(),[200,409]);
  const C=(await req(s2,'c','status')).body.view;assert.notEqual(C.matchId,A.matchId);
  const id=A.turn===A.you?'a':'b',move=E.legalMoves(A.board.typ)[0];assert.ok(move);
  const cmd={v:2,matchId:A.matchId,revision:A.revision,requestId:'pg-move-1',kind:'swap',a:move.a,b:move.b};
  const results=await Promise.all([req(s1,id,'command',cmd),req(s2,id,'command',cmd)]);assert.ok(results.every(x=>x.status===200));assert.deepEqual(results[0].body.receipt,results[1].body.receipt);assert.equal(results[0].body.view.revision,A.revision+1);
  await assert.rejects(store.transact(async()=>{throw Error('rollback probe');}),/rollback probe/);
  await p1.end();p1=null;await p2.end();p2=null;
  p3=new Pool(config);const s3=service(await openMatchPGQA(p3));
  const retry=await req(s3,id,'command',cmd);assert.deepEqual(retry,results[0]);
  assert.deepEqual((await req(s3,'c','status')).body.view,C);
  const {view:v}=(await req(s3,'a','status')).body;now=v.deadlineMs;assert.equal((await req(s3,'a','status')).body.view.revision,v.revision+1);
  console.log('HM_POSTGRES_QA '+JSON.stringify({workers:2,matches:2,atomicQueue:true,inviteRace:true,duplicateCommand:true,reopen:true,rollback:true,expiry:true}));
 }finally{for(const p of [p1,p2,p3])if(p)await p.end();}
})().catch(e=>{console.error(e);process.exitCode=1;});
