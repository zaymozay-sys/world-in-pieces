'use strict';
const assert=require('node:assert/strict');
const {createMatchmakingQA}=require('./hm-authoritative-matchmaking.cjs');
const adapter=require('../js/authoritative-live-qa.js');
const origin='http://127.0.0.1:18144';
let now=100000;
const mm=createMatchmakingQA({origin,clock:()=>now,tacticalProfile:'progress',
 identify:async token=>token[0],loadTrustedProfile:async id=>({level:10,gear:{},faction:id==='a'?'human':'elf'})});
async function api(id,action,body){
 const r=await mm.request({method:body?'POST':'GET',path:'/qa/hm/'+action,headers:{origin,cookie:'__Host-wip='+id.repeat(64),'content-type':'application/json'},raw:JSON.stringify(body)});
 assert.equal(r.status,200,JSON.stringify(r.body.reason));return r.body;
}
(async()=>{
 const {code}=await api('a','invite',{});
 const b=await api('b','accept',{code});
 const a=await api('a','status');
 assert.equal(a.state,'matched');assert.equal(a.view.matchId,b.view.matchId);
 const id=a.view.you===a.view.turn?'a':'b';
 const view=id==='a'?a.view:b.view;
 const client=adapter.create({...view,newRequestId:()=> 'swap1'});
 assert.equal(client.receive(view).ok,true);
 const move=require('./vendor/hm-core/engine.cjs').legalMoves(view.board.typ.slice())[0];
 const cmd=client.command('swap',{a:move.a,b:move.b});
 const first=await api(id,'command',cmd);
 assert(client.receipt(first.receipt));assert(client.receive(first.view).ok);
 const retry=await api(id,'command',cmd);
 assert.equal(retry.view.revision,first.view.revision);
 const other=await api(id==='a'?'b':'a','status');
 assert.equal(other.view.revision,first.view.revision);
 assert.equal(other.view.deadlineMs,first.view.deadlineMs);
 assert.deepEqual(other.view.board,first.view.board);
 console.log('invite, command, retry, status OK');
 for(let i=0;i<20;i++){
  now+=60000;await mm.tick();
  if((await api('a','status')).state==='finished')break;
 }
 assert.equal((await api('b','status')).state,'finished');
 for(const x of ['a','b'])await api(x,'leave',{});
 assert.equal((await api('a','queue',{})).state,'queued');
 assert.equal((await api('b','queue',{})).state,'matched');
 assert.notEqual((await api('a','status')).view.matchId,a.view.matchId);
 console.log('timeout, finish, leave, new queue match OK');
})();
