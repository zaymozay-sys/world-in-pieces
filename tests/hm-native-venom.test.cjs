'use strict';
const assert=require('node:assert/strict'),{createHMCoreCandidate}=require('../tools/hm-authoritative-core.cjs'),{nativeCombat:N,assembleCard}=require('../tools/hm-authoritative-card.cjs');
const clone=x=>JSON.parse(JSON.stringify(x));
(async()=>{
 let casts=0,ticks=0,firstBonuses=0;
 for(let level=1;level<=100;level++){
  const profiles={left:{level,faction:'lizard',gear:{}},right:{level,faction:'human',gear:{}}};
  const {rules,server}=createHMCoreCandidate(async id=>profiles[id]);
  let r=await server.create({matchId:'venom-'+level,leftId:'left',rightId:'right',seed:47000+level,nowMs:1000});
  // Private deterministic fixture only: first side and initial charge.
  r.state.turn='left';
  const a=r.state.fighters.left,b=r.state.fighters.right;
  for(const f of [a,b]){f.hp=f.max=100000;f.stats.venom=0;}
  a.charge=15;b.ward=10000;b.shield=1;b.mirrorReady=true;b.stats.defense=1000;
  const reference={};N.masteryVenom(reference,N.power(a),a.dmg,N.factionMastery(level));const expected=clone(reference.poison);
  if(expected.layers[0].firstBonus)firstBonuses++;
  const cmd={v:2,matchId:r.matchId,requestId:'venom',revision:0,kind:'faction'};
  const out=server.apply(r,'left',JSON.stringify(cmd),1001);
  assert.ok(out.ok,out.reason);assert.equal(out.record.state.revision,1);assert.equal(out.record.state.turn,'left');assert.equal(out.record.state.fighters.left.charge,0);assert.equal(out.record.state.clock.deadlineMs,r.state.clock.deadlineMs);
  assert.deepEqual(out.record.state.fighters.right.poison,expected);assert.equal(out.record.state.fighters.right.hp,b.hp);
  const replay=server.apply(out.record,'left',JSON.stringify(cmd),1002);assert.ok(replay.ok&&replay.duplicate);assert.deepEqual(replay.record,out.record);
  r=JSON.parse(JSON.stringify(out.record));casts++;
  for(let i=0;i<3;i++){
   if(r.state.turn==='right'){
    for(const k of ['ruby','sapphire','emerald'])r.state.fighters.right.counts[k]=100;
    const x=rules.cast(r.state,{side:'right',revision:r.state.revision,spell:'strike'},r.state.clock.lastMs+1);assert.ok(x.ok,x.reason);r={...r,state:x.state};assert.equal(r.state.turn,'left');
   }
   const damage=N.tickPoison(expected),hp=r.state.fighters.right.hp,ward=r.state.fighters.right.ward,shield=r.state.fighters.right.shield,mirror=r.state.fighters.right.mirrorReady;
   // Timeouts are an authoritative full-turn pass, not a raw client action.
   // Reset skip streak as an isolated fixture to test three independent ticks.
   r.state.streaks.left.skips=0;
   const pass=rules.expireTurn(r.state,{side:'left',revision:r.state.revision},r.state.clock.deadlineMs);assert.ok(pass.ok,pass.reason);r={...r,state:pass.state};
   assert.equal(r.state.fighters.right.hp,hp-damage);assert.deepEqual(clone(r.state.fighters.right.poison),clone(expected));assert.equal(r.state.fighters.right.ward,ward);assert.equal(r.state.fighters.right.shield,shield);assert.equal(r.state.fighters.right.mirrorReady,mirror);ticks++;
  }
  assert.equal(r.state.fighters.right.poison.turns,0);
 }
 assert.equal(firstBonuses,50);assert.equal(ticks,300);
 console.log('HM_NATIVE_VENOM '+JSON.stringify({casts,ticks,firstBonuses,levels:100,rawBypass:true,freeAction:true,replay:true}));
})().catch(e=>{console.error(e);process.exitCode=1;});
