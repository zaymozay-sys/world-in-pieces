'use strict';
const assert=require('node:assert/strict'),{publicEffects}=require('../tools/hm-authoritative-effects.cjs'),{createHMCoreCandidate}=require('../tools/hm-authoritative-core.cjs');
const previous={revision:0},next={revision:1};
const motion={kind:'wave',side:'left',step:1,cells:[],down:[{from:0,to:6,type:2,value:3,private:true},{from:1,to:9,type:0,value:1}],right:[{from:6,to:8,type:2,value:3}]};
const motionOut=publicEffects(previous,next,[motion]).events[0];assert.deepEqual(motionOut.down,[{from:0,to:6,type:2,value:3}]);assert.deepEqual(motionOut.right,[{from:6,to:8,type:2,value:3}]);assert.ok(!Object.hasOwn(publicEffects({...previous,veiled:[0]},next,[motion]).events[0],'down'));
const raw=[{kind:'wave',side:'left',step:1,cells:[{index:3,type:'ruby',value:5,private:'secret'},{index:4,type:'onyx'},{index:99}],rng:[1,2]},{kind:'spell',side:'right',spell:'tide',cost:500},{kind:'faction',side:'left',ability:'venom',poison:{dmg:999}},{kind:'hit',side:'left',hit:{secret:123}},{kind:'monster-ability',side:'right',effect:{secret:true}}];
assert.deepEqual(publicEffects(previous,next,raw),{revision:1,events:[{kind:'wave',side:'left',step:1,cells:[3,4]},{kind:'spell',side:'right',spell:'tide'},{kind:'faction',side:'left',ability:'venom'},{kind:'hit',side:'left'}]});
assert.ok(!Object.hasOwn(publicEffects({...previous,veiled:[3]},next,raw).events[0],'cells'));
assert.ok(!Object.hasOwn(publicEffects(previous,{...next,veiled:[3]},raw).events[0],'cells'));
assert.equal(publicEffects(previous,next,Array(100).fill(raw[0])).events.length,32);
const national=[{kind:'faction',side:'left',ability:'resonance',cells:[1,9],secret:1},{kind:'faction',side:'right',ability:'wind',cells:[0,1,7,6],dir:-1},{kind:'hit',side:'left',hit:{qaEffects:[{kind:'vow-counter',amount:7,secret:1},{kind:'vow-guard',amount:3},{kind:'invalid',amount:1}]}},{kind:'rune-wave',side:'left',triggered:2,resonated:true,bonus:30}];
assert.deepEqual(publicEffects(previous,next,national).events,[{kind:'faction',side:'left',ability:'resonance',cells:[1,9]},{kind:'faction',side:'right',ability:'wind',cells:[0,1,7,6],dir:-1},{kind:'hit',side:'left',vow:[{kind:'vow-counter',amount:7},{kind:'vow-guard',amount:3}]},{kind:'rune-wave',side:'left',triggered:2,resonated:true}]);
assert.ok(publicEffects({...previous,veiled:[1]},next,national).events.every(e=>!e.cells&&!e.vow));
(async()=>{
 const {rules,server}=createHMCoreCandidate(async()=>({level:31,faction:'human',gear:{},spells:['fire']}));
 const r=await server.create({matchId:'fx',leftId:'a',rightId:'b',seed:56381,nowMs:1000}),actor=r.players[r.state.turn],m=rules.legalMoves(r.state)[0];
 const cmd={v:2,matchId:'fx',requestId:'fx1',revision:0,kind:'swap',...m};
 const out=server.apply(r,actor,JSON.stringify(cmd),1001);assert.ok(out.ok);assert.ok(out.view.effects.events.some(e=>e.kind==='wave'));
 assert.deepEqual(server.view(out.record,'a').effects,server.view(out.record,'b').effects);
 const effects=out.view.effects.events,swap=effects.find(e=>e.kind==='swap');assert.ok(swap.moves.length>0);
 // Reconstruct the exact swap and each gravity/shift operation using the public tracks.
 const typ=r.state.board.typ.slice(),val=r.state.board.val.slice();
 [typ[m.a],typ[m.b]]=[typ[m.b],typ[m.a]];[val[m.a],val[m.b]]=[val[m.b],val[m.a]];
 const E=require('../tools/vendor/hm-core/engine.cjs');
 for(const w of effects.filter(e=>e.kind==='wave')){
  const bonus=E.matchWave(typ,val,3);assert.ok(bonus);assert.deepEqual(w.cells,Array.from(bonus,(v,i)=>v?i:-1).filter(i=>i>=0));
  for(const i of w.cells){typ[i]=-1;val[i]=0;}
  for(const axis of ['down','right']){
   const expected=E.compactMoves(typ,axis);assert.deepEqual(w[axis].map(m=>[m.from,m.to]),expected);
   for(const move of w[axis]){assert.equal(move.type,typ[move.from]);assert.equal(move.value,val[move.from]);typ[move.to]=typ[move.from];val[move.to]=val[move.from];typ[move.from]=-1;val[move.from]=0;}
  }
 }
 const dup=server.apply(out.record,actor,JSON.stringify(cmd),1002);assert.deepEqual(dup.view.effects,out.view.effects);
 const expired=server.expire(out.record,out.record.state.clock.deadlineMs);assert.ok(expired.ok);assert.ok(server.view(expired.record,'a').effects.events.some(e=>e.kind==='timeout'));
 console.log('HM_PUBLIC_EFFECTS_QA '+JSON.stringify({sanitized:true,hiddenCells:true,bounded:true,shared:true,replay:true,timeout:true,exactMotion:true}));
})().catch(e=>{console.error(e);process.exitCode=1;});
