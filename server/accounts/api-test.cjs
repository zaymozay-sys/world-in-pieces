'use strict';
const http=require('node:http'),assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto');
const createAPI=require('./api.cjs');
const game=process.argv[2];
if(process.env.WIP_TEST_DATABASE!=='disposable'||!['hm','psr'].includes(game))throw Error('CI only');
const pool=new (require('pg').Pool)({user:'wip_'+game,database:'wip_'+game,host:'/var/run/postgresql'});
async function test(){
 const {sync}=await import('./sync.mjs');
 const uid=randomUUID(),other=randomUUID();
 const tokens=Array.from({length:3},()=>randomBytes(32).toString('hex'));
 const sessions=new Map([[tokens[0],uid],[tokens[1],uid],[tokens[2],other]]);
 const server=http.createServer(await createAPI(pool,game,async(t,g)=>g===game?sessions.get(t):null));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
 const host='http://127.0.0.1:'+server.address().port;
 const origin=game==='hm'?'https://wipgame.ru':'https://wiparena.ru';
 const client=i=>(url,opt={})=>fetch(host+url,{...opt,headers:{origin,cookie:'__Host-wip='+tokens[i],...opt.headers}});
 const save='/api/v1/save',desktop=client(0),phone=client(1);
 const p=game==='hm'?{coins:10,items:[],loadout:{},xp:10}:{version:1,id:'demo',name:'Тест',faction:'elf',gender:'m',wins:0,xp:10};
 const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const queue=request=>sync({account:uid,game,storage,request});
 const offline=queue(async()=>{throw Error('offline')});
 offline.stage(0,p);
 assert.equal((await offline.flush()).state,'retry');
 assert.throws(()=>offline.stage(0,p),/pending_conflict/);
 assert.equal((await queue(client(2)).flush()).error,'account_changed');
 assert.equal((await queue(desktop).flush()).revision,1);
 assert.equal(data.size,0);
 assert.equal((await (await phone(save)).json()).save.profile.xp,10);
 assert.equal((await (await client(2)(save)).json()).save,null);
 assert.equal((await desktop(save,{method:'PUT',headers:{origin:'https://example.invalid'}})).status,403);
 assert.equal((await desktop(save,{method:'PUT',headers:{'Content-Type':'application/json'},body:'{'})).status,400);
 const q=queue(phone);q.stage(1,{...p,xp:21});
 const write=(expected,profile)=>desktop(save,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({account:uid,expected,profile})});
 assert.equal((await write(1,{...p,xp:20})).status,200);
 assert.equal((await q.flush()).state,'conflict');
 assert.equal(q.pending().profile.xp,21);
 assert.equal((await (await phone(save)).json()).save.profile.xp,20);
 const restore=await desktop('/api/v1/restore',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({account:uid,expected:2,source:1})});
 assert.equal((await restore.json()).revision,3);
 assert.equal((await (await phone('/api/v1/history')).json()).history.length,3);
 sessions.delete(tokens[1]);
 assert.equal((await q.flush()).state,'login');
 assert.equal(q.pending().profile.xp,21);
 assert.equal((await desktop(save)).status,200);
 console.log(game,'API and offline queue OK');
 }finally{server.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>pool.end());
