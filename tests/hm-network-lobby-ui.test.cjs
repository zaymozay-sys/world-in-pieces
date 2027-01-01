'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../ops/hm005/hm-network-lobby-ui.js'),'utf8');
function harness(heroFailure=false){
 const nodes=new Map(),polls=[],pending=[],calls=[],redirects=[];
 const el=id=>{if(!nodes.has(id))nodes.set(id,{hidden:true,textContent:'',value:'',replaceChildren(){},before(node){this.previous=node},after(node){this.sibling=node}});return nodes.get(id)};
 const api={hero:async()=>{if(heroFailure)throw Error('offline');return {character:{profile:{name:'Hero',level:1,faction:'human'}}}},status:()=>new Promise(resolve=>pending.push(resolve)),invite:async()=>{calls.push('invite');return {state:'invited',code:'a'.repeat(32)}},invitationURL:()=>'/invite'};
 const ctx={HMNetworkLobby:{create:()=>api},HMAccountClient:{create:()=>({status:async()=>({})})},document:{getElementById:el,createElement:()=>({style:{},dataset:{},append(...nodes){this.children=nodes}}),addEventListener(){},hidden:false},window:{addEventListener(){}},location:{pathname:'/online/arena.html',hash:'#return',replace:v=>redirects.push(v)},sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}},URLSearchParams,setInterval:(f,ms)=>{polls[ms]=f},console};
 vm.runInNewContext(source,ctx);
 const flush=()=>new Promise(r=>setImmediate(r));
 return {el,api,calls,redirects,flush,poll:()=>polls[2000](),reply:async data=>{await flush();assert.ok(pending.length);pending.shift()(data);await flush()}};
}
test('invite during background status runs once after unchanged response',async()=>{const h=harness();await h.reply({state:'idle'});h.poll();h.poll();h.poll();h.el('invite').onclick();assert.equal(h.calls.length,0);await h.reply({state:'idle'});assert.deepEqual(h.calls,['invite']);assert.equal(h.el('linkbox').hidden,false)});
test('stale invite is discarded when active match arrives',async()=>{const h=harness();await h.reply({state:'idle'});h.poll();h.poll();h.poll();h.el('invite').onclick();await h.reply({state:'matched',view:{matchId:'m'}});assert.equal(h.calls.length,0);assert.equal(h.el('resume').hidden,false);assert.match(h.el('status').textContent,/изменилось/)});
test('temporary hero read failure does not hide existing match',async()=>{const h=harness(true);await h.reply({state:'matched',view:{matchId:'m'}});assert.equal(h.el('resume').hidden,false)});
test('queue time appears only while waiting',async()=>{
 const h=harness();
 await h.reply({state:'queued'});
 const timer=h.el('status').sibling;
 assert.match(timer.textContent,/0:00$/);
 assert.equal(timer.hidden,false);
 h.poll();
 await h.reply({state:'idle',maintenance:true});
 assert.equal(timer.hidden,true);
});
test('Arena league thresholds and display limits',()=>{
 const league=vm.runInNewContext('('+source.match(/function league\(elo\)\{[^}]+\}/)[0]+')');
 const names=['Странник','Ратник','Воин','Ветеран','Мастер','Магистр','Чемпион','Властитель','Легенда','Бессмертный'];
 assert.equal(league(-10),names[0]);assert.equal(league(3000),names[9]);
 for(let i=1;i<names.length;i++){
  const threshold=600+i*200;
  assert.equal(league(threshold-1),names[i-1]);
  assert.equal(league(threshold),names[i]);
 }
});
test('spectator checkbox starts clear and resets for a different opponent',async()=>{
 const h=harness();
 await h.reply({state:'queued',offer:'first',expiresAt:Date.now()+15000});
 const label=h.el('ready').previous,watch=label.children[0];
 assert.equal(watch.checked,false);
 watch.checked=true;
 h.el('ready-panel').syncWatch('first');
 assert.equal(watch.checked,true);
 h.el('ready-panel').syncWatch('second');
 assert.equal(watch.checked,false);
 h.el('ready-panel').syncWatch('');
 assert.equal(label.hidden,true);
});
