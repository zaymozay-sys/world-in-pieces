'use strict';
const assert=require('node:assert/strict'),{fork}=require('node:child_process'),{once}=require('node:events'),{Pool}=require('../server/node_modules/pg'),{openMatchRowsQA}=require('../tools/hm-authoritative-pg-rows.cjs'),{createMatchmakingQA}=require('../tools/hm-authoritative-matchmaking.cjs'),{createTacticalServer}=require('../tools/hm-tactical-server.cjs');
const origin='http://127.0.0.1:18143',ids=['a','b'],tokens={a:'1'.repeat(64),b:'2'.repeat(64)},load=async id=>({level:51,faction:id==='a'?'dwarf':'human',gear:{},spells:[]});
const deps={origin,clock:()=>1001,identify:async t=>ids.find(id=>tokens[id]===t),loadTrustedProfile:load,tacticalProfile:'flat'};
const req=(s,id,route,input={})=>s.request({method:route==='status'?'GET':'POST',path:'/qa/hm/'+route,headers:{cookie:'__Host-wip='+tokens[id],origin,'content-type':'application/json'},raw:JSON.stringify(input)});
const pool=()=>new Pool({connectionString:process.env.HM_QA_DATABASE_URL});
async function child(){
 const p=pool(),phase=process.argv[3];
 const storage=await openMatchRowsQA(p,{tacticalProfile:'flat',testCommitHook:async at=>{if(at===phase){process.send({at});await new Promise(()=>{});}}});
 const service=createMatchmakingQA({...deps,storage});
 process.once('message',async cmd=>{try{const out=await req(service,'a','command',cmd);process.send({unexpected:out.status});}catch(e){process.send({error:e.message});}});
 process.send({ready:true});
}
async function main(){
 if(!process.env.HM_QA_DATABASE_URL)throw Error('QA DB required');
 const p=pool(),children=new Set();
 try{
  const storage=await openMatchRowsQA(p,{tacticalProfile:'flat'}),service=createMatchmakingQA({...deps,storage});
  assert.equal((await p.query('SELECT count(*)::int AS n FROM hm_tactical_flat_qa.rooms')).rows[0].n,0);
  assert.equal((await req(service,'a','queue')).body.state,'queued');assert.equal((await req(service,'b','queue')).body.state,'matched');
  const read=async()=>(await p.query('SELECT record FROM hm_tactical_flat_qa.rooms')).rows[0].record;
  const initial=await read();initial.state.turn='left';initial.state.fighters.left.charge=15;
  // Controlled trusted fixture, never via client API.
  await p.query('UPDATE hm_tactical_flat_qa.rooms SET record=$1::jsonb WHERE id=$2',[JSON.stringify(initial),initial.matchId]);
  const before=await read(),cells=before.state.board.typ.flatMap((t,i)=>t===3?[i]:[]).slice(0,2);assert.ok(cells.length);
  const cmd={v:2,matchId:before.matchId,requestId:'crash-runes',revision:0,kind:'faction',cells};
  const {server}=createTacticalServer(load,'flat'),expected=server.apply(before,'a',JSON.stringify(cmd),1001);assert.ok(expected.ok);
  function message(c){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('child timeout')),12000);c.once('message',m=>{clearTimeout(timer);resolve(m);});c.once('error',e=>{clearTimeout(timer);reject(e);});});}
  for(const phase of ['before','after']){
   const c=fork(__filename,['--child',phase],{stdio:['ignore','inherit','inherit','ipc']});children.add(c);
   assert.deepEqual(await message(c),{ready:true});const reached=message(c);c.send(cmd);assert.deepEqual(await reached,{at:phase});
   const exited=once(c,'exit');c.kill('SIGKILL');await exited;children.delete(c);
   const reopened=createMatchmakingQA({...deps,storage:await openMatchRowsQA(p,{tacticalProfile:'flat'})});
   const view=(await req(reopened,'a','status')).body.view;
   if(phase==='before'){assert.deepEqual(await read(),before);assert.equal(view.revision,0);}
   else{
    assert.deepEqual(await read(),expected.record);assert.deepEqual(view,expected.view);
    const retry=await req(reopened,'a','command',cmd);assert.equal(retry.status,200);assert.deepEqual(retry.body.receipt,expected.receipt);assert.deepEqual(await read(),expected.record);
    assert.deepEqual((await req(reopened,'b','status')).body.view.board,view.board);
   }
  }
  console.log('HM_TACTICAL_CRASH_QA '+JSON.stringify({sigkillBefore:true,sigkillAfter:true,exactRecord:true,replay:true,runeMarks:cells.length,isolated:true}));
 }finally{for(const c of children)c.kill('SIGKILL');await p.end();}
}
(process.argv[2]==='--child'?child():main()).catch(e=>{console.error(e);process.exitCode=1;});
