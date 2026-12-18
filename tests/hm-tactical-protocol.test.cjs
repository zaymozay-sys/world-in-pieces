'use strict';
const assert=require('node:assert/strict'),{createTacticalServer}=require('../tools/hm-tactical-server.cjs'),{createHMCoreCandidate}=require('../tools/hm-authoritative-core.cjs'),Client=require('../js/authoritative-live-qa.js'),T=require('../tools/hm-tactical-rules.cjs');
const clone=x=>JSON.parse(JSON.stringify(x));
(async()=>{
 let cases=0,retries=0,rejected=0;
 for(const profile of ['flat','progress'])for(const faction of ['human','dwarf','elf','lizard'])for(const level of [1,51,100]){
  const load=async id=>({level,faction:id==='a'?faction:'human',gear:{},spells:[]});
  const {rules,server}=createTacticalServer(load,profile);
  const r=await server.create({matchId:'tactical-'+cases,leftId:'a',rightId:'b',seed:73200+level,nowMs:1000});r.state.turn='left';r.state.fighters.left.charge=15;
  const initial=server.view(r,'a'),op=server.view(r,'b');assert.deepEqual(initial.board,op.board);assert.equal(server.view(r,'c'),null);assert.equal(createHMCoreCandidate(load).server.view(r,'a'),null);
  let n=0;const c=Client.create({matchId:r.matchId,ruleId:rules.ruleId,you:'left',newRequestId:()=> 'req-'+(++n)});assert.ok(c.receive(initial).ok);
  let payload={};
  if(faction==='dwarf')payload={cells:r.state.board.typ.flatMap((t,i)=>t===3?[i]:[]).slice(0,2).reverse()};
  if(faction==='elf'){const tiles=r.state.board.typ.map((type,i)=>({id:i,type,value:r.state.board.val[i]}));for(let i=0;i<30;i++){if(i%6!==5&&T.wind(tiles,i,1)){payload={cell:i,dir:1};break;}}}
  const command=c.command('faction',payload);assert.ok(command);
  for(const extra of [{side:'left'},{damage:999},{cells:[1,1]},{cell:35,dir:1},{winner:'left'}]){
   assert.equal(server.apply(r,'a',JSON.stringify({...command,...extra}),1001).ok,false);rejected++;
  }
  assert.equal(server.apply(r,'b',JSON.stringify(command),1001).ok,false);rejected++;
  const before=JSON.stringify(r),out=server.apply(r,'a',JSON.stringify(command),1001);assert.ok(out.ok,out.reason);assert.equal(JSON.stringify(r),before);assert.equal(out.view.revision,1);assert.equal(out.view.deadlineMs,initial.deadlineMs);
  const restored=clone(out.record),duplicate=server.apply(restored,'a',JSON.stringify(command),1002);assert.ok(duplicate.ok&&duplicate.duplicate);assert.deepEqual(duplicate.view,out.view);retries++;
  if(faction==='dwarf'){const reversed={...command,cells:[...command.cells].reverse()};assert.ok(server.apply(restored,'a',JSON.stringify(reversed),1002).duplicate);retries++;}
  assert.ok(c.receipt(out.receipt));assert.ok(c.receive(out.view).ok);
  const other=server.view(restored,'b');assert.deepEqual(other.board,out.view.board);assert.deepEqual(other.effects,out.view.effects);assert.ok(!('bag' in other.fighters.left)&&!('rng' in other));
  if(faction==='dwarf')assert.equal(out.view.board.runes.filter(Boolean).length,payload.cells.length);
  if(faction==='human')assert.ok(out.view.fighters.left.vow);
  if(faction==='lizard')assert.equal(out.view.fighters.right.poison.layers.length,1);
  const bad=clone(out.view);bad.board.runes[0]={owner:'outsider',amount:1,turns:2};assert.equal(c.receive(bad).ok,false);
  if(!restored.state.result){const tick=server.expire(restored,restored.state.clock.deadlineMs);assert.ok(tick.ok);assert.equal(tick.record.state.revision,2);}
  cases++;
 }
 console.log('HM_TACTICAL_PROTOCOL_QA '+JSON.stringify({cases,retries,rejected,canonicalRuneTargets:true,sharedViews:true,privateFields:true,legacyIsolation:true,timer:true,public:false}));
})().catch(e=>{console.error(e);process.exitCode=1;});
