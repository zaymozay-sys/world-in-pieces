'use strict';
const assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{Pool}=require('../server/node_modules/pg'),{startStageQA}=require('../tools/hm-authoritative-stage.cjs'),E=require('../tools/vendor/hm-core/engine.cjs');
(async()=>{
 const pool=new Pool({connectionString:process.env.HM_QA_DATABASE_URL}),origin='https://tactical.qa.example.test',tokens={stageA:'a'.repeat(64),stageB:'b'.repeat(64),stageC:'c'.repeat(64)};
 const accounts=Object.entries(tokens).map(([id,t])=>({id,tokenHash:createHash('sha256').update(t).digest('hex'),profile:{level:51,faction:id==='stageA'?'dwarf':id==='stageB'?'elf':'human',gear:{},spells:[]}}));
 let qa,now=1000;
 const start=()=>startStageQA({pool,origin,accounts,clock:()=>now,tickMs:50,tacticalProfile:'progress'});
 const raw=(route,headers={},input)=>new Promise((resolve,reject)=>{
  const q=require('node:http').request(qa.url+route,{method:input===undefined?'GET':'POST',headers:{Host:'tactical.qa.example.test',...headers},timeout:5000},res=>{let body='';res.setEncoding('utf8');res.on('data',s=>body+=s);res.on('end',()=>resolve({status:res.statusCode,body}));res.on('error',reject);});q.on('error',reject);q.on('timeout',()=>q.destroy(Error('timeout')));q.end(input===undefined?undefined:JSON.stringify(input));
 });
 const req=async(id,route,input,extra={})=>{const x=await raw('/qa/hm/'+route,{Authorization:'Bearer '+tokens[id],...(input===undefined?{}:{Origin:origin,'Content-Type':'application/json'}),...extra},input);return {status:x.status,...JSON.parse(x.body)};};
 try{
  await assert.rejects(startStageQA({pool,origin,accounts,tacticalProfile:'wind8'}));
  qa=await start();
  assert.equal((await raw('/qa/health')).status,200);assert.equal(JSON.parse((await raw('/qa/health')).body).ruleId,'hm-tactical-offline-progress-1');
  assert.equal((await req('stageA','status',undefined,{Host:'bad.test'})).status,403);
  assert.equal((await req('stageA','queue',{}, {Origin:'https://bad.test'})).status,403);
  assert.equal((await req('stageA','status',undefined,{Authorization:'Bearer '+'0'.repeat(64)})).status,401);
  assert.equal((await raw('/qa/lobby')).status,200);
  const invite=await req('stageA','invite',{});assert.equal(invite.state,'invited');
  assert.equal((await req('stageB','accept',{code:invite.code})).state,'matched');
  const {view:v}=await req('stageA','status');assert.equal(v.ruleId,'hm-tactical-offline-progress-1');assert.ok(v.board.runes.every(x=>x===null));
  const actor=v.turn===v.you?'stageA':'stageB',m=E.legalMoves(v.board.typ)[0];assert.ok(m);
  const cmd={v:2,matchId:v.matchId,revision:v.revision,requestId:'stage-tactical-1',kind:'swap',a:m.a,b:m.b};
  assert.equal((await req('stageC','command',cmd)).status,409);
  const applied=await req(actor,'command',cmd);assert.equal(applied.status,200);
  await qa.stop();qa=null;qa=await start();
  assert.deepEqual(await req(actor,'command',cmd),applied);
  assert.deepEqual((await req(actor,'status')).view,applied.view);
  now=applied.view.deadlineMs;
  let updated=false;for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,50));const {rows:[row]}=await pool.query('SELECT record FROM hm_tactical_progress_qa.rooms WHERE id=$1',[v.matchId]);if(row.record.state.revision===applied.view.revision+1){updated=true;break;}}
  assert.ok(updated,'autonomous tactical timer');
  console.log('HM_TACTICAL_STAGE_QA '+JSON.stringify({httpsProxyContract:true,hostGuard:true,originGuard:true,tokenGuard:true,invite:true,isolatedThird:true,restart:true,autonomousTimer:true,ruleId:v.ruleId,public:false}));
 }finally{if(qa)await qa.stop();await pool.end();}
})().catch(e=>{console.error(e);process.exitCode=1;});
