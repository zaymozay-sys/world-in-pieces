'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startLocalQA}=require('../tools/hm-authoritative-local-http.cjs'),{openQAStore}=require('../tools/hm-authoritative-qa-store.cjs'),E=require('../tools/vendor/hm-core/engine.cjs');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hm-persist-')),database=path.join(dir,'match.sqlite');
 let now=1000,qa,tokens,n=0;
 const options={database,clock:()=>now,seed:56381,profiles:{'qa-left':{level:31,faction:'human',gear:{}},'qa-right':{level:31,faction:'dwarf',gear:{}}}};
 async function http(id,cmd){const res=await fetch(qa.url+'/qa/'+(cmd?'command':'view'),{headers:{Authorization:'Bearer '+tokens[id],...(cmd?{'Content-Type':'application/json'}:{})},...(cmd?{method:'POST',body:JSON.stringify(cmd)}:{})});return {status:res.status,...await res.json()};}
 async function restart(){await qa.stop();qa=null;qa=await startLocalQA({...options,profiles:{}});assert.equal(qa.tokens,null);}
 try{
  qa=await startLocalQA(options);tokens=qa.tokens;
  for(let i=0;i<10;i++){
   const {view:v}=await http('qa-left'),id='qa-'+v.turn,opp=id==='qa-left'?'qa-right':'qa-left';
   const move=E.legalMoves(v.board.typ)[0];assert.ok(move);
   const cmd={v:2,matchId:v.matchId,requestId:'persist-'+ ++n,revision:v.revision,kind:'swap',a:move.a,b:move.b};
   now++;
   const applied=await http(id,cmd);assert.equal(applied.status,200);assert.equal(applied.view.revision,v.revision+1);
   await restart();
   const resumed=await http(id);assert.deepEqual(resumed.view,applied.view);
   const replay=await http(id,cmd);assert.equal(replay.status,200);assert.deepEqual(replay.receipt,applied.receipt);assert.deepEqual(replay.view,applied.view);
   assert.equal((await http(opp)).view.revision,v.revision+1);
   const conflict=await http(id,{...cmd,a:cmd.b,b:cmd.a});assert.equal(conflict.status,409);assert.equal(conflict.reason,'request-id-conflict');
  }
  const {view:v}=await http('qa-left');assert.equal(v.result,null);now=v.deadlineMs;
  await restart();const expired=await http('qa-left');assert.equal(expired.view.revision,v.revision+1);
  await restart();assert.deepEqual((await http('qa-left')).view,expired.view);
  const wrong=await fetch(qa.url+'/qa/view',{headers:{Authorization:'Bearer '+'0'.repeat(64)}});assert.equal(wrong.status,401);
  await qa.stop();qa=null;
  const store=openQAStore(database);try{
   const saved=store.load();assert.equal(saved.record.state.revision,expired.view.revision);
   assert.notEqual(saved.hashes['qa-left'],tokens['qa-left']);
   assert.throws(()=>store.commit(saved.record.state.revision-1,saved.record),/Concurrent update/);
  }finally{store.close();}
  console.log('HM_PERSISTENCE_QA '+JSON.stringify({commands:10,restarts:12,replays:10,conflicts:10,expiry:true,hashedTokens:true,cas:true}));
 }finally{if(qa)await qa.stop();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
