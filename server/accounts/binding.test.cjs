'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'game-binding.js'),'utf8');
function fixture(game,initial){
 const arena=game==='psr',key=arena?'first-among-equals:preview-original:hunt:v1':'gem-match-profile-v2';
 const heroKey=arena?'id':'pid';
 const memory=new Map([[key,JSON.stringify(initial)]]);
 const storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
 let remote=null,cabinet,captured=[],beforeReply=()=>{};
 const local=profile=>storage.setItem(key,JSON.stringify(profile));
 const win={localStorage:storage,fetch:async()=>{beforeReply();return {ok:true,json:async()=>({account:'test',save:remote})}},addEventListener(){},dispatchEvent(){}};
 win.top=win;
 const sandbox={window:win,location:{origin:arena?'https://wiparena.ru':'https://wipgame.ru',search:''},
   URLSearchParams,AbortSignal,structuredClone,CustomEvent:class{},document:{readyState:'complete'},
   Hero:{levelOf:()=>({level:1})},installCabinet:o=>{cabinet=o},sync:()=>({pending:()=>null}),
   equal:(a,b)=>JSON.stringify(a)===JSON.stringify(b),
   autosave:()=>({capture:p=>captured.push(p),stop(){}})};
 vm.runInNewContext(source+'\ninstallGameSync('+JSON.stringify(game)+')',sandbox);
 return {heroKey,local,cabinet,captured,storage,setRemote:v=>{remote=v},beforeReply:fn=>{beforeReply=fn}};
}
for(const game of ['hm','psr']){
 const id=game==='hm'?'pid':'id',hero={[id]:'hero-a',xp:10};
 test(game+' first binding includes progress made during confirmation and fetch',async()=>{
  const f=fixture(game,hero);
  f.local({...hero,xp:11});f.beforeReply(()=>f.local({...hero,xp:12}));
  await f.cabinet.activate('test',0,hero);
  assert.equal(f.captured.length,1);assert.equal(f.captured[0].xp,12);
  assert.equal(f.cabinet.linked('test'),true);
 });
 test(game+' first binding refuses different hero or active battle',async()=>{
  for(const changed of [{...hero,[id]:'hero-b'},{...hero,battle:true},{...hero,ticket:true},{...hero,activeBattle:true}]){
   const f=fixture(game,hero);f.beforeReply(()=>f.local(changed));
   await assert.rejects(f.cabinet.activate('test',0,hero),/busy|binding_changed/);
   assert.equal(f.captured.length,0);assert.equal(f.cabinet.linked('test'),false);
  }
 });
 test(game+' first binding refuses cloud created during confirmation',async()=>{
  const f=fixture(game,hero);f.beforeReply(()=>f.setRemote({revision:1,profile:hero}));
  await assert.rejects(f.cabinet.activate('test',0,hero),/binding_changed/);
  assert.equal(f.captured.length,0);
 });
 test(game+' existing cloud binding still requires confirmed local snapshot',async()=>{
  const f=fixture(game,hero);f.setRemote({revision:2,profile:{...hero,xp:5}});
  f.beforeReply(()=>f.local({...hero,xp:11}));
  await assert.rejects(f.cabinet.activate('test',2,hero),/binding_changed/);
  assert.equal(f.captured.length,0);assert.equal(f.cabinet.linked('test'),false);
 });
}
