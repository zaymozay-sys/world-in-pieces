'use strict';
const assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{Pool}=require('../server/node_modules/pg');
const {startStageQA}=require('../tools/hm-authoritative-stage.cjs'),{openMatchPGQA}=require('../tools/hm-authoritative-pg-store.cjs'),E=require('../tools/vendor/hm-core/engine.cjs');
(async()=>{
 const pool=new Pool({connectionString:process.env.HM_QA_DATABASE_URL});let qa,now=1000;
 const origin='https://qa.example.test',tokens={a:'a'.repeat(64),b:'b'.repeat(64)};
 const accounts=Object.entries(tokens).map(([id,t])=>({id,tokenHash:createHash('sha256').update(t).digest('hex'),profile:{level:31,faction:id==='a'?'human':'dwarf',gear:{}}}));
 const start=()=>startStageQA({pool,origin,accounts,clock:()=>now,tickMs:50});
 // Node fetch normalizes Host to URL authority; use raw HTTP to model proxy forwarding.
 function raw(route,headers={},input){
  return new Promise((resolve,reject)=>{
   const request=require('node:http').request(qa.url+route,{method:input===undefined?'GET':'POST',headers:{Host:'qa.example.test',...headers},timeout:5000},res=>{
    let body='';res.setEncoding('utf8');res.on('data',chunk=>body+=chunk);res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,body}));
   });
   request.on('error',reject);request.on('timeout',()=>request.destroy(Error('timeout')));
   request.end(input===undefined?undefined:JSON.stringify(input));
  });
 }
 async function req(id,route,input,extra={}){
  const res=await raw('/qa/hm/'+route,{Authorization:'Bearer '+tokens[id],...(input===undefined?{}:{Origin:origin,'Content-Type':'application/json'}),...extra},input);
  return {status:res.status,...JSON.parse(res.body)};
 }
 try{
  await openMatchPGQA(pool);await pool.query('UPDATE hm_match_qa.state SET revision=0,snapshot=$1::jsonb WHERE id=1',[JSON.stringify({version:1,queue:[],invites:[],rooms:[],byAccount:[]})]);
  qa=await start();
  assert.deepEqual(await req('a','status',undefined,{Host:'bad.test'}),{status:403,reason:'host'});
  assert.deepEqual(await req('a','status',undefined,{Authorization:'Bearer '+'0'.repeat(64)}),{status:401,reason:'unauthorized'});
  assert.deepEqual(await req('a','queue',{}, {Origin:'https://bad.test'}),{status:403,reason:'origin'});
  const html=await raw('/qa/lobby');assert.equal(html.status,200);assert.match(html.body,/Найти соперника/);
  assert.equal((await req('a','queue',{})).state,'queued');assert.equal((await req('b','queue',{})).state,'matched');
  const {view:v}=await req('a','status'),id=v.turn===v.you?'a':'b',m=E.legalMoves(v.board.typ)[0];assert.ok(m);
  const cmd={v:2,matchId:v.matchId,revision:v.revision,requestId:'stage-1',kind:'swap',a:m.a,b:m.b};
  const applied=await req(id,'command',cmd);assert.equal(applied.status,200);
  const rev=async()=>Number((await pool.query('SELECT revision FROM hm_match_qa.state WHERE id=1')).rows[0].revision);
  const before=await rev();for(let i=0;i<5;i++)assert.equal((await req('a','status')).status,200);assert.equal(await rev(),before,'read-only polls must not rewrite state');
  // Rate limits are per known account; no accepted request mutates a battle here.
  let limited=0;for(let i=0;i<32;i++){const x=await req('a','status');assert.ok([200,429].includes(x.status));if(x.status===429){limited++;assert.equal(x.reason,'rate-limit');}}
  assert.ok(limited>0);assert.equal((await req('b','status')).status,200);
  now+=1000;assert.equal((await req('a','status')).status,200);assert.equal(await rev(),before);
  now=1000; // keep deterministic original test clock for exact restart comparison
  await qa.stop();qa=null;qa=await start();
  assert.deepEqual(await req(id,'command',cmd),applied);
  now=applied.view.deadlineMs;
  let updated=false;for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,50));const {rows:[row]}=await pool.query('SELECT snapshot FROM hm_match_qa.state WHERE id=1');if(row.snapshot.rooms[0][1].state.revision===applied.view.revision+1){updated=true;break;}}
  assert.ok(updated,'timer without browser request');
  console.log('HM_STAGE_QA '+JSON.stringify({hostGuard:true,originGuard:true,hashedKeys:true,html:true,match:true,restart:true,autonomousTimer:true,perAccountRateLimit:true,rateRecovery:true}));
 }finally{if(qa)await qa.stop();await pool.end();}
})().catch(e=>{console.error(e);process.exitCode=1;});
