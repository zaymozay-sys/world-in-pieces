import {sync,autosave} from './sync.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
function fixture(game){
 const db=new Map(),storage={getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)};
 const state={remote:null,offline:false,drop:false};
 const account='test';
 const request=async(_,opts)=>{
   if(state.offline)throw Error('offline');
   if(!opts.body)return Response.json({account,save:state.remote});
   const {expected,profile}=JSON.parse(opts.body);
   if(expected!==(state.remote?.revision??0))return Response.json({},{status:409});
   state.remote={revision:expected+1,profile};
   if(state.drop){state.drop=false;throw Error('lost response')}
   return Response.json({account,revision:state.remote.revision});
 };
 return {state,opts:{account,game,storage,request,events:new EventTarget(),revision:0}};
}
for(const game of ['hm','psr']){
 test(game+' offline restart, reconnect and lost reply',async()=>{
   const {opts,state}=fixture(game);
   let a=autosave(opts);
   state.offline=true;
   for(let xp=0;xp<100;xp++)assert(a.capture({xp}));
   assert(!a.capture({battle:true}));
   assert.equal((await a.send()).state,'retry');a.stop();
   state.offline=false;state.drop=true;
   a=autosave(opts);assert.equal((await a.send()).state,'retry');a.stop();
   await new Promise((resolve,reject)=>{
     const t=setTimeout(()=>reject(Error('timeout')),2000);
     a=autosave({...opts,onState:r=>{clearTimeout(t);resolve(r)}});
     opts.events.dispatchEvent(new Event('online'));
   });
   assert.deepEqual(state.remote,{revision:2,profile:{xp:99}});
   assert.equal(a.pending(),null);a.stop();
 });
 test(game+' edit during upload and conflict',async()=>{
   const {opts,state}=fixture(game);
   const a=autosave(opts);
   a.capture({xp:1});const sent=a.send();a.capture({xp:2});
   assert.equal((await sent).revision,2);
   state.remote={revision:3,profile:{xp:50}};
   a.capture({xp:3});a.capture({xp:4});
   assert.equal((await a.send()).state,'conflict');
   assert.equal(a.pending().tail.xp,4);assert.equal(state.remote.profile.xp,50);
   a.stop();
   assert.equal(sync({...opts,account:'other'}).pending(),null);
 });
}
