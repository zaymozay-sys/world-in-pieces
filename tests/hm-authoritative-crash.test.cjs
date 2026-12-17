'use strict';
// Real subprocess termination around the SQLite commit; no graceful cleanup.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {fork}=require('node:child_process'),{once}=require('node:events');
const {startLocalQA}=require('../tools/hm-authoritative-local-http.cjs'),E=require('../tools/vendor/hm-core/engine.cjs');
const profiles={'qa-left':{level:31,faction:'human',gear:{}},'qa-right':{level:31,faction:'dwarf',gear:{}}};
async function child(){
 const qa=await startLocalQA({database:process.argv[3],seed:56381,clock:()=>1000,profiles,
  testCommitHook:stage=>{if(stage===process.argv[4])process.kill(process.pid,'SIGKILL');}});
 process.send({url:qa.url,tokens:qa.tokens});
}
async function main(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hm-crash-')),db=path.join(dir,'match.sqlite');
 let proc=null,info=null,tokens=null,ref=null;
 async function launch(stage){
  proc=fork(__filename,['child',db,stage],{stdio:['ignore','ignore','inherit','ipc']});
  const current=proc;
  info=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('child startup timeout')),10000);
   current.once('message',m=>{clearTimeout(timer);resolve(m);});
   current.once('exit',(code,signal)=>{clearTimeout(timer);reject(Error('child exited '+code+' '+signal));});
   current.once('error',e=>{clearTimeout(timer);reject(e);});
  });
  if(!tokens)tokens=info.tokens;else assert.equal(info.tokens,null);
 }
 async function stop(){
  if(!proc)return;
  if(proc.exitCode===null&&proc.signalCode===null){const exit=once(proc,'exit');proc.kill('SIGKILL');await exit;}
  proc=null;
 }
 async function request(url,id,keys,cmd){
  const res=await fetch(url+'/qa/'+(cmd?'command':'view'),{signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+keys[id],...(cmd?{'Content-Type':'application/json'}:{})},...(cmd?{method:'POST',body:JSON.stringify(cmd)}:{})});
  return {status:res.status,...await res.json()};
 }
 const req=(id,cmd)=>request(info.url,id,tokens,cmd);
 try{
  ref=await startLocalQA({seed:56381,clock:()=>1000,profiles});
  await launch('before');
  const {view:initial}=await req('qa-left'),id='qa-'+initial.turn;
  const move=E.legalMoves(initial.board.typ)[0];assert.ok(move);
  const cmd={v:2,matchId:initial.matchId,revision:initial.revision,requestId:'crash-1',kind:'swap',a:move.a,b:move.b};
  const control=await request(ref.url,id,ref.tokens,cmd);assert.equal(control.status,200);
  let exit=once(proc,'exit');await assert.rejects(req(id,cmd));assert.deepEqual(await exit,[null,'SIGKILL']);proc=null;
  await launch('after');assert.deepEqual((await req('qa-left')).view,initial);
  exit=once(proc,'exit');await assert.rejects(req(id,cmd));assert.deepEqual(await exit,[null,'SIGKILL']);proc=null;
  await launch('none');
  for(const actor of ['qa-left','qa-right']){
   const observed=await req(actor),expected=await request(ref.url,actor,ref.tokens);
   assert.deepEqual(observed.view,expected.view);
  }
  const retry=await req(id,cmd);assert.equal(retry.status,200);assert.deepEqual(retry.receipt,control.receipt);assert.deepEqual(retry.view,control.view);
  const {view:v}=await req('qa-left'),id2='qa-'+v.turn,m2=E.legalMoves(v.board.typ)[0];assert.ok(m2);
  const cmd2={...cmd,revision:v.revision,requestId:'crash-2',a:m2.a,b:m2.b};
  const next=await req(id2,cmd2),nextControl=await request(ref.url,id2,ref.tokens,cmd2);assert.equal(next.status,200);assert.deepEqual(next.view,nextControl.view);
  console.log('HM_CRASH_QA '+JSON.stringify({sigkillBeforeCommit:true,sigkillAfterCommit:true,noDoubleDamage:true,exactReferenceState:true,continuedBattle:true}));
 }finally{await stop();if(ref)await ref.stop();fs.rmSync(dir,{recursive:true,force:true});}
}
(process.argv[2]==='child'?child():main()).catch(e=>{console.error(e);process.exit(1);});
