'use strict';
const assert=require('node:assert/strict');
const {createMatchmakingQA}=require('./hm-authoritative-matchmaking.cjs');
const adapter=require('../js/authoritative-live-qa.js');
const {createHTTP}=require('../server/accounts/hm-network-http.cjs');
require('../js/hm-network-lobby.js');
const origin='http://127.0.0.1:18144';
let now=100000;
async function smoke(storage,store){
const identify=async token=>token[0];
const mm=createMatchmakingQA({origin,storage,clock:()=>now,tacticalProfile:'progress',
 identify,loadTrustedProfile:store?store.loadTrustedProfile:async id=>({level:10,gear:{},faction:id==='a'?'human':'elf'})});
const server=createHTTP(mm,{origin,heroHandler:store?require('../server/accounts/hm-hero-http.cjs').createHeroHandler({store,identify,origin}):null});
const clients={};
function api(id,action,body){
 return clients[id][action](action==='accept'?body.code:action==='rematch'?body.matchId:body);
}
await (async()=>{
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
 for(const id of ['a','b']){
  clients[id]=HMNetworkLobby.create((path,opts)=>new Promise((resolve,reject)=>{
   const req=require('node:http').request({host:'127.0.0.1',port:server.address().port,path,method:opts.method,
    headers:{...opts.headers,host:new URL(origin).host,origin,cookie:'__Host-wip='+id.repeat(64)}},res=>{
    let raw='';res.on('data',chunk=>raw+=chunk);
    res.on('end',()=>resolve({status:res.statusCode,ok:res.statusCode>=200&&res.statusCode<300,json:async()=>JSON.parse(raw)}));
   });
   req.on('error',reject);req.end(opts.body);
  }));
 }
 let action;
 if(store){
  for(const id of ['a','b']){
   assert.equal((await clients[id].hero()).character,null);
   const input={name:'Тест_'+id,faction:id==='a'?'human':'elf',gender:'f'};
   assert((await clients[id].createHero(input)).created);
   assert.equal((await clients[id].createHero(input)).created,false);
  }
  const session=async (id,body)=>new Promise((resolve,reject)=>{
   const req=require('node:http').request({host:'127.0.0.1',port:server.address().port,path:'/qa/hm/campaign',method:body?'POST':'GET',headers:{host:new URL(origin).host,origin,'content-type':'application/json',cookie:'__Host-wip='+id.repeat(64)}},res=>{
    let s='';res.on('data',c=>s+=c);res.on('end',()=>resolve([res.statusCode,JSON.parse(s)]));
   });req.on('error',reject);req.end(body?JSON.stringify(body):undefined);
  });
  const data=require('../server/accounts/hm-hero-model.cjs').createHero({name:'Travel',gender:'f',faction:'elf'});
  data.mapTest=Array.from({length:3000},(_,i)=>i);
  const cmd={version:null,request:crypto.randomUUID(),data};
  const first=await session('c',cmd);
  assert.equal(first[0],200);assert.deepEqual(await session('c',cmd),first);
  const pc=(await session('c'))[1].save,phone=(await session('c'))[1].save;
  pc.data.wins=9;
  assert.equal((await session('c',{...pc,request:crypto.randomUUID()}))[0],200);
  assert.equal((await session('c',{...phone,request:crypto.randomUUID()}))[0],409);
  assert.deepEqual((await session('c'))[1].save.data,pc.data);
  assert.equal((await session('b'))[1].save.data.mapTest,undefined);
  assert.equal((await store.loadTrustedProfile('c',true)).faction,'elf');
  console.log('HTTP CAMPAIGN OK');
  const change={revision:1,requestId:require('node:crypto').randomUUID(),kind:'unequip',value:'main'};
  assert.equal((await clients.a.action(change)).character.revision,2);
  assert((await clients.a.action(change)).duplicate);
  assert.equal((await clients.a.hero()).character.profile.loadout.main,null);
  assert.equal((await clients.b.hero()).character.revision,1);
  await assert.rejects(clients.a.action({...change,value:'head'}),/request-conflict/);
  action={...change,requestId:require('node:crypto').randomUUID()};
  await assert.rejects(clients.a.action(action),/stale-revision/);
  action.revision=2;action.value='head';
  console.log('server creation, reload, isolation, revision and retry OK');
 }
 const {code}=await api('a','invite',{});
 if(store)await assert.rejects(clients.a.action(action),/hero-busy/);
 const b=await api('b','accept',{code});
 if(store)await assert.rejects(clients.a.action(action),/hero-busy/);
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
}
async function postgres(){
 const {Client}=require('pg');
 const client=new Client({host:'/var/run/postgresql',user:'hm_qa_test',database:'hm_qa_test'});
 await client.connect();
 try{
  await client.query('BEGIN');
  // Exercise real SQL in one rollback-only transaction. No fixtures persist.
  const scoped={release(){},query:(sql,args)=>client.query(({BEGIN:'SAVEPOINT fixture',COMMIT:'RELEASE SAVEPOINT fixture',ROLLBACK:'ROLLBACK TO SAVEPOINT fixture'})[sql]||sql,args)};
  const heroes=process.argv.includes('--heroes');
  const pool={query:scoped.query,connect:async()=>scoped};
  const store=heroes?await require('../server/accounts/hm-hero-store.cjs').openHeroStore(pool):null;
  const schema=heroes?'hm_server_heroes_arena_qa':'hm_tactical_progress_qa';
  const storage=await require('./hm-authoritative-pg-rows.cjs').openMatchRowsQA({query:scoped.query,connect:async()=>scoped},{tacticalProfile:'progress',serverHeroes:heroes});
  const {rows:[row]}=await client.query('SELECT waiting FROM '+schema+'.lobby FOR UPDATE NOWAIT');
  assert(!row.waiting.queue.length&&!row.waiting.invites.length);
  assert.equal((await client.query('SELECT 1 FROM '+schema+'.rooms LIMIT 1')).rowCount,0);
  await smoke(storage,store);
 }finally{await client.query('ROLLBACK');await client.end();}
}
if(process.argv.includes('--postgres'))postgres();else smoke();
