'use strict';
const assert=require('node:assert/strict');
const {createMatchmakingQA}=require('./hm-authoritative-matchmaking.cjs');
const adapter=require('../js/authoritative-live-qa.js');
const {createHTTP}=require('../server/accounts/hm-network-http.cjs');
require('../js/hm-network-lobby.js');
const origin='http://127.0.0.1:18144';
let now=100000;
const mm=createMatchmakingQA({origin,clock:()=>now,tacticalProfile:'progress',
 identify:async token=>token[0],loadTrustedProfile:async id=>({level:10,gear:{},faction:id==='a'?'human':'elf'})});
const server=createHTTP(mm,{origin});
const clients={};
function api(id,action,body){
 return clients[id][action](action==='accept'?body.code:action==='rematch'?body.matchId:body);
}
(async()=>{
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
 for(const id of ['a','b']){
  clients[id]=HMNetworkLobby.create((path,opts)=>new Promise((resolve,reject)=>{
   const req=require('node:http').request({host:'127.0.0.1',port:server.address().port,path,method:opts.method,
    headers:{...opts.headers,host:new URL(origin).host,origin,cookie:'__Host-wip='+id.repeat(64)}},res=>{
    let raw='';res.on('data',chunk=>raw+=chunk);
    res.on('end',()=>resolve({status:res.statusCode,ok:res.statusCode===200,json:async()=>JSON.parse(raw)}));
   });
   req.on('error',reject);req.end(opts.body);
  }));
 }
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
 const offer=await api('a','rematch',{matchId:a.view.matchId});
 assert(offer.rematch.mine);
 const next=await api('b','rematch',{matchId:a.view.matchId});
 assert.equal(next.state,'matched');assert.notEqual(next.view.matchId,a.view.matchId);
 for(let i=0;i<20;i++){
  now+=60000;await mm.tick();
  if((await api('a','status')).state==='finished')break;
 }
 for(const x of ['a','b'])await api(x,'leave',{});
 assert.equal((await api('a','queue',{})).state,'queued');
 assert.equal((await api('b','queue',{})).state,'matched');
 assert.notEqual((await api('a','status')).view.matchId,a.view.matchId);
 console.log('timeout, finish, leave, new queue match OK');
})().finally(()=>server.close());
