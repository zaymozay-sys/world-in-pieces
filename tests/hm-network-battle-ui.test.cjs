'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../js/hm-network-battle.js'),'utf8');
// Exercise the actual controller with a minimal DOM and controllable network, not a browser rendering test.
function harness(){
 const nodes=new Map(), listeners={}, intervals=[], commands=[]; let writes=0, text='';
 function node(){return {dataset:{},style:{},classList:{add(){},remove(){},toggle(){}},querySelector(){return node()},querySelectorAll(){return []},replaceChildren(){},append(){},setAttribute(){},remove(){},contains(){return true},setPointerCapture(){}}}
 const cells=Array.from({length:36},node);
 let focused=0;
 cells.forEach((cell,i)=>{cell.focus=()=>{focused=i}});
 const el=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)};
 const grid=node();grid.querySelectorAll=()=>cells;
 el('board').querySelector=()=>grid;
 Object.defineProperty(el('status'),'textContent',{get:()=>text,set:v=>{writes++;text=v}});
 const f={faction:'human',level:1,hp:10,max:10,counts:{},spells:[]};
 const view=(revision=1)=>({revision,matchId:'m',you:'left',turn:'left',deadlineMs:Date.now()+60000,board:{typ:Array(36).fill(-1),val:[]},fighters:{left:f,right:f}});
 let pending=[];const api={status:known=>new Promise((resolve,reject)=>pending.push({resolve,reject,known})),command:c=>{commands.push(c);return new Promise((resolve,reject)=>pending.push({resolve,reject}))}};
 const b={fighters:{left:{},right:{}},paintHealth(){},paintCounters(){},buildSpellbar(){},buildBoard(){},buildFighter(){},renderTurnTimer(){},fitBattleHeight(){},enterBattle(){},stopTurnTimer(){},spellIconHtml(){return ''},cellFromEvent:e=>({r:0,c:e.cell})};
 const ctx={navigator:{connection:{addEventListener:(k,v)=>listeners[k]=v}},HMNetworkLobby:{create:()=>api},MAIN_BATTLE:b,document:{getElementById:el,body:node(),querySelectorAll:()=>[],createElement:node,addEventListener(){}},window:{addEventListener:(k,v)=>listeners[k]=v,dispatchEvent(){}},location:{replace(){},reload(){}},performance:{now:()=>1},crypto:{randomUUID:()=> 'id'},AuthoritativeLiveQA:{create:()=>({retry:()=>null,receive:()=>({ok:true}),receipt:()=>true,command:(kind,payload)=>({kind,payload})})},Factions:{LIST:{human:{}},heroKind(){},abilityFor:()=>({name:'ability',id:'human'})},Gear:{emptyLoadout:()=>({})},Figures:{avatar:()=>''},Art:{has:()=>false},Event:class{},setInterval:f=>intervals.push(f),console};
 vm.runInNewContext(source+'\nstartHMArena();',ctx);
 const flush=()=>new Promise(r=>setImmediate(r));
 const reply=async(revision=1,extra={})=>{pending.shift().resolve({view:view(revision),...extra});await flush()};
 const click=cell=>{for(const k of ['pointerdown','pointerup'])listeners[k]({target:el('board'),cell,pointerId:1,stopImmediatePropagation(){}})};
 const key=(key,extra={})=>listeners.keydown({key,target:cells[focused],preventDefault(){},stopImmediatePropagation(){},...extra});
 return {known:()=>pending[0]?.known,key,focused:()=>focused,cells,fire:key=>listeners[key](),pending:()=>pending.length,reply,view,moves:()=>el('moves').textContent,flush,click,commands,poll:()=>intervals[0](),reject:async()=>{pending.shift().reject(Error('offline'));await flush()},text:()=>text,writes:()=>writes};
}
test('unchanged poll does not rewrite status; queued swap is sent once',async()=>{const h=harness();await h.reply();const n=h.writes();h.poll();await h.reply();assert.equal(h.writes(),n);h.poll();h.click(0);h.click(1);assert.equal(h.commands.length,0);await h.reply();assert.equal(h.commands.length,1);assert.equal(h.commands[0].kind,'swap');await h.reply(2)});
test('changed revision discards stale swap with explicit notice',async()=>{const h=harness();await h.reply();h.poll();h.click(0);h.click(1);await h.reply(2);assert.equal(h.commands.length,0);assert.match(h.text(),/изменилось/);h.poll();await h.reply(2);assert.match(h.text(),/изменилось/)});
test('network failure blocks input until reconnection',async()=>{const h=harness();await h.reply();h.poll();await h.reject();assert.match(h.text(),/подключение/);h.click(0);h.click(1);assert.equal(h.commands.length,0);h.poll();await h.reply();assert.equal(h.text(),'Ваш ход');h.click(0);h.click(1);assert.equal(h.commands.length,1);await h.reply(2)});
test('only adjacent revisions animate, never initial, duplicate, gap or reload',()=>{
 const client=require('../js/authoritative-live-qa.js');
 const f={hp:2,max:2};
 const v={v:2,matchId:'m',ruleId:'hm-authoritative-qa-1',you:'left',turn:'left',
  fighters:{left:f,right:f},board:{typ:Array(36).fill(0),val:Array(36).fill(1)}};
 const start=()=>client.create({...v,newRequestId:()=> 'id'});
 const session=start();
 assert.deepEqual([2,3,3,6,7].map(revision=>session.receive({...v,revision}).animate),[false,true,false,false,true]);
 assert.equal(start().receive({...v,revision:7}).animate,false);
});
test('visual plan requires complete server moves, including compaction and final values',()=>{
 const frames=vm.runInNewContext(source+'\narenaFrames');
 const tiles=()=>Array.from({length:36},(_,i)=>({ti:i%4,value:1}));
 const wave={kind:'wave',cells:[6],down:[{from:0,to:6,type:0,value:1}],right:[]};
 const v={revision:2,effects:{revision:2,events:[wave]},board:{typ:tiles().map(t=>t.ti),val:Array(36).fill(1)}};
 v.board.typ[0]=-1;v.board.val[0]=0;v.board.typ[6]=0;
 assert.equal(frames(tiles(),v).length,2);
 v.board.val[6]=3;
 assert.equal(frames(tiles(),v).length,0);
 v.board.val[6]=1;delete wave.down;
 assert.equal(frames(tiles(),v).length,0);
});
test('actual server spell deltas replay through cascades and hide concealed cells',()=>{
 const {assembleCard}=require('../tools/hm-authoritative-card.cjs');
 const {publicEffects}=require('../tools/hm-authoritative-effects.cjs');
 const rules=require('../tools/hm-tactical-offline.cjs').createTacticalHM('progress');
 const frames=vm.runInNewContext(source+'\narenaFrames');
 for(const spell of ['fire','square','chaos','pierce','temper','tide','transmute']){
  const left=assembleCard({level:65,faction:'human',gear:{},spells:[spell]});
  const state=rules.createBattle({left,right:left,seed:123,first:'left',nowMs:1});
  Object.assign(state.fighters.left.counts,{ruby:100,sapphire:100,emerald:100});
  const cell=spell==='chaos'?14:state.board.typ.findIndex(t=>t>=0&&t<3);
  const r=rules.cast(state,{side:'left',revision:0,spell,cell},2);
  assert.ok(r.ok,spell+' '+r.reason);
  const effects=publicEffects(state,r.state,r.events);
  const tiles=state.board.typ.map((ti,i)=>({ti,value:state.board.val[i]}));
  assert.ok(frames(tiles,{...r.state,effects}).length,spell);
  const hidden=publicEffects({...state,veiled:[1]},r.state,r.events);
  assert.ok(hidden.events.every(e=>!e.changes&&!e.cells));
 }
});
test('HM core emits the original spell identifier for every faction and cast',()=>{
 const {assembleCard}=require('../tools/hm-authoritative-card.cjs');
 const {rules}=require('../tools/hm-authoritative-core.cjs').createHMCoreCandidate(()=>{});
 const {publicEffects}=require('../tools/hm-authoritative-effects.cjs');
 for(const faction of ['human','dwarf','elf','lizard']){
  for(const spell of 'strike fire lightning heal tide square transmute pierce mirror sacrifice temper fury chaos'.split(' ')){
   const left=assembleCard({level:65,faction,gear:{},spells:[spell]});
   const state=rules.createBattle({left,right:left,seed:123,first:'left',nowMs:1});
   const f=state.fighters.left;
   f.hp-=1;
   if(spell==='fury')state.board.val=state.board.typ.map(t=>t===({human:0,dwarf:3,elf:2,lizard:1})[faction]?5:1);
   Object.assign(f.counts,{ruby:100,sapphire:100,emerald:100});
   const cell=spell==='chaos'?14:state.board.typ.findIndex(t=>t>=0&&t<3);
   const r=rules.cast(state,{side:'left',revision:0,spell,cell},2);
   assert.ok(r.ok,[faction,spell,r.reason].join(' '));
   assert.ok(publicEffects(state,r.state,r.events).events.some(e=>e.kind==='spell'&&e.spell===spell),spell);
  }
 }
});

test('arena counter uses the authoritative moves after gaps and a reload',async()=>{
 const h=harness();
 await h.reply(1,{view:{...h.view(1),moves:0}});assert.equal(h.moves(),'0');
 h.poll();await h.reply(6,{view:{...h.view(6),moves:2}});assert.equal(h.moves(),'2');
 h.poll();await h.reply(7,{view:{...h.view(7),moves:2}});assert.equal(h.moves(),'2');
 const reopened=harness();await reopened.reply(7,{view:{...reopened.view(7),moves:2}});
 assert.equal(reopened.moves(),'2');
 const legacy=harness();await legacy.reply();assert.equal(legacy.moves(),'–');
});
test('offline locks input, repeated failures slow polling and online forces resync',async()=>{
 const h=harness();await h.reply();
 h.fire('offline');h.click(0);h.click(1);
 assert.equal(h.commands.length,0);
 h.fire('online');await h.reply();
 h.poll();await h.reject();h.poll();await h.reject();
 h.poll();assert.equal(h.pending(),0);
 h.fire('online');await h.reply(2);
 h.click(0);h.click(1);assert.equal(h.commands.length,1);
});
test('a late poll cannot unlock controls after disconnect',async()=>{
 const h=harness();await h.reply();h.poll();h.fire('offline');await h.reply(2);
 h.poll();h.click(0);h.click(1);
 assert.equal(h.pending(),0);assert.equal(h.commands.length,0);assert.match(h.text(),/Нет сети/);
 h.fire('online');await h.reply(2);
 h.click(0);h.click(1);assert.equal(h.commands.length,1);
});
test('online during an old poll schedules exactly one fresh sync',async()=>{
 const h=harness();await h.reply();h.poll();h.fire('offline');h.fire('online');
 await h.reject();assert.equal(h.pending(),1);
 await h.reply(2);assert.equal(h.pending(),0);
 h.click(0);h.click(1);assert.equal(h.commands.length,1);
});

test('keyboard grid has one tab stop, respects edges and uses the same command path as touch',async()=>{
 const h=harness();await h.reply();
 assert.equal(h.cells.filter(c=>c.tabIndex===0).length,1);
 h.key('ArrowLeft');h.key('ArrowUp');assert.equal(h.focused(),0);
 for(let i=0;i<6;i++){h.key('ArrowRight');h.key('ArrowDown')}
 assert.equal(h.focused(),35);
 h.key('Enter');h.key('Escape');h.key('ArrowLeft');h.key(' ');
 h.key('ArrowUp');h.key('Enter',{repeat:true});assert.equal(h.commands.length,0);
 h.key('Enter');
 assert.equal(JSON.stringify(h.commands),JSON.stringify([{kind:'swap',payload:{a:34,b:28}}]));
 await h.reply(2);assert.equal(h.cells[28].tabIndex,0);
});
test('keyboard cannot issue a move offline, out of turn or after a newer revision',async()=>{
 const h=harness();await h.reply();h.poll();
 const swap=()=>{h.key(' ');h.key('ArrowRight');h.key('Enter')};
 swap();await h.reply(2);assert.match(h.text(),/изменилось/);
 h.poll();await h.reject();swap();
 h.poll();await h.reply(3,{view:{...h.view(3),turn:'right'}});swap();
 assert.deepEqual(h.commands,[]);
});
test('opponent wait skips alternate polls, network change refreshes immediately',async()=>{
 const h=harness();
 const waiting={...h.view(),turn:'right'};
 await h.reply(1,{view:waiting});
 h.poll();assert.equal(h.pending(),0);
 h.poll();assert.equal(h.pending(),1);
 await h.reply(1,{view:waiting});
 h.fire('change');assert.equal(h.pending(),1);
 await h.reply(2);h.poll();assert.equal(h.pending(),1);
});

test('compact replies preserve a pending move and reconnect requests full state',async()=>{
 const h=harness();
 await h.reply();
 h.poll();
 assert.equal(h.known(),'m:1:left');
 h.click(0);h.click(1);
 await h.reply(1,{unchanged:true,view:undefined});
 assert.equal(h.commands.length,1);
 await h.reply(2);
 h.fire('offline');h.fire('online');
 assert.equal(h.known(),undefined);
 await h.reply(2);
});
