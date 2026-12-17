'use strict';
const assert=require('node:assert/strict'),{publicEffects}=require('../tools/hm-authoritative-effects.cjs'),{createHMCoreCandidate}=require('../tools/hm-authoritative-core.cjs');
const previous={revision:0},next={revision:1};
const raw=[{kind:'wave',side:'left',step:1,cells:[{index:3,type:'ruby',value:5,private:'secret'},{index:4,type:'onyx'},{index:99}],rng:[1,2]},{kind:'spell',side:'right',spell:'tide',cost:500},{kind:'faction',side:'left',ability:'venom',poison:{dmg:999}},{kind:'hit',side:'left',hit:{secret:123}},{kind:'monster-ability',side:'right',effect:{secret:true}}];
assert.deepEqual(publicEffects(previous,next,raw),{revision:1,events:[{kind:'wave',side:'left',step:1,cells:[3,4]},{kind:'spell',side:'right',spell:'tide'},{kind:'faction',side:'left',ability:'venom'},{kind:'hit',side:'left'}]});
assert.ok(!Object.hasOwn(publicEffects({...previous,veiled:[3]},next,raw).events[0],'cells'));
assert.ok(!Object.hasOwn(publicEffects(previous,{...next,veiled:[3]},raw).events[0],'cells'));
assert.equal(publicEffects(previous,next,Array(100).fill(raw[0])).events.length,32);
(async()=>{
 const {rules,server}=createHMCoreCandidate(async()=>({level:31,faction:'human',gear:{},spells:['fire']}));
 const r=await server.create({matchId:'fx',leftId:'a',rightId:'b',seed:56381,nowMs:1000}),actor=r.players[r.state.turn],m=rules.legalMoves(r.state)[0];
 const cmd={v:2,matchId:'fx',requestId:'fx1',revision:0,kind:'swap',...m};
 const out=server.apply(r,actor,JSON.stringify(cmd),1001);assert.ok(out.ok);assert.ok(out.view.effects.events.some(e=>e.kind==='wave'));
 assert.deepEqual(server.view(out.record,'a').effects,server.view(out.record,'b').effects);
 const dup=server.apply(out.record,actor,JSON.stringify(cmd),1002);assert.deepEqual(dup.view.effects,out.view.effects);
 const expired=server.expire(out.record,out.record.state.clock.deadlineMs);assert.ok(expired.ok);assert.ok(server.view(expired.record,'a').effects.events.some(e=>e.kind==='timeout'));
 console.log('HM_PUBLIC_EFFECTS_QA '+JSON.stringify({sanitized:true,hiddenCells:true,bounded:true,shared:true,replay:true,timeout:true}));
})().catch(e=>{console.error(e);process.exitCode=1;});
