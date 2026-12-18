'use strict';
const assert=require('node:assert/strict'),{startLocalQA}=require('../tools/hm-authoritative-local-http.cjs'),Client=require('../js/authoritative-live-qa.js'),E=require('../tools/vendor/hm-core/engine.cjs');
(async()=>{
 let now=1000,n=0;
 const qa=await startLocalQA({profiles:{'qa-left':{level:31,faction:'human',gear:{}},'qa-right':{level:31,faction:'dwarf',gear:{}}},seed:56381,clock:()=>now});
 try{
  const clients={},http=(id,path,body)=>fetch(qa.url+path,{headers:{authorization:'Bearer '+qa.tokens[id],'content-type':'application/json'},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  async function sync(id){const res=await http(id,'/qa/view');assert.equal(res.status,200);const {view}=await res.json();assert.ok(clients[id].receive(view).ok);return view;}
  for(const id of ['qa-left','qa-right']){clients[id]=Client.create({matchId:qa.matchId,ruleId:qa.ruleId,you:id.slice(3),newRequestId:()=> 'cmd-'+ ++n});await sync(id);}
  assert.equal((await fetch(qa.url+'/qa/view')).status,401);
  assert.equal((await http('qa-left','/qa/unknown')).status,404);
  let accepted=0;
  for(let i=0;i<20;i++){
   const current=clients['qa-left'].view();if(current.result)break;
   const id='qa-'+current.turn,opp=id==='qa-left'?'qa-right':'qa-left';
   const move=E.legalMoves(current.board.typ)[0];assert.ok(move);
   const cmd=clients[id].command('swap',move);assert.ok(cmd);now++;
   const res=await http(id,'/qa/command',cmd);assert.equal(res.status,200);
   // Intentionally drop response; retry exact pending ID.
   await res.text();
   const retry=clients[id].retry();assert.deepEqual(retry,cmd);
   const again=await http(id,'/qa/command',retry);assert.equal(again.status,200);
   const body=await again.json();assert.ok(clients[id].receipt(body.receipt));assert.ok(clients[id].receive(body.view).ok);
   assert.equal(body.view.revision,current.revision+1);
   const v=await sync(opp);assert.deepEqual(v.board,body.view.board);
   const wrong=await http(opp,'/qa/command',{...cmd,requestId:'stale-'+i});assert.equal(wrong.status,409);
   accepted++;
  }
  assert.ok(accepted>5);
  const v=clients['qa-left'].view();if(!v.result){now=v.deadlineMs;const next=await sync('qa-left');assert.equal(next.revision,v.revision+1);assert.equal((await sync('qa-right')).revision,next.revision);}
  console.log('HM_LOOPBACK '+JSON.stringify({accepted,replay:true,auth:true,stale:true,expiry:true,twoClients:true,persistence:false}));
 }finally{await qa.stop();}
})().catch(e=>{console.error(e);process.exitCode=1;});
