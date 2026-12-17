'use strict';
const assert=require('node:assert/strict'),{createTacticalHM}=require('../tools/hm-tactical-offline.cjs'),{assembleCard,coreConfig}=require('../tools/hm-authoritative-card.cjs'),T=require('../tools/hm-tactical-rules.cjs'),E=require('../tools/vendor/hm-core/engine.cjs'),{createCombat}=require('../tools/vendor/hm-core/combat.cjs');
const {balance,caps}=coreConfig(),cfg={...T.config,vowReduce:.6,vowCap:.2,vowMulti:true,vowCounterMult:2,vowCounterCap:.3,runePower:1,runeCap:.35,runeResonance:4};
const clone=x=>JSON.parse(JSON.stringify(x));
const card=(f,level=51)=>assembleCard({level,faction:f,gear:{},spells:['fire','heal','tide']});
let guards=0,raw=0,blocked=0,warded=0,runeCases=0,windCases=0;
const adjust=(a,t,n)=>{if(a.qaVow){const x=T.strikeVow(a.qaVow,n);a.qaVow=x.vow;n=x.damage;}if(t.qaVow){const x=T.guardVow(t.qaVow,n,cfg);t.qaVow=x.vow;n=x.damage;}return n;};
for(const level of [51,61,71,81,91,100]){
 const a=card('dwarf',level),t=card('human',level);
 for(const f of [a,t]){for(const k of Object.keys(f.stats))f.stats[k]=0;f.hp=f.max=1000;}
 const c=createCombat({balance,caps,random:()=>.99,qaAdjustDamage:adjust});
 const control=createCombat({balance,caps,random:()=>.99});
 t.qaVow=T.armVow(null,t.max,cfg);
 const expected=control.hit(clone(a),clone(t),100);
 const result=c.hit(a,t,100);
 assert.equal(t.qaVow.bank,Math.min(200,Math.floor(expected.amount*.6)));
 assert.equal(result.amount,expected.amount-t.qaVow.bank);guards++;
 const bank=t.qaVow.bank;
 const t2=clone(t),a2=clone(a);
 c.hit(a2,t2,10,true);assert.equal(t2.qaVow.bank,bank);raw++;
 t2.mirrorReady=true;c.hit(a2,t2,10);assert.equal(t2.qaVow.bank,bank);blocked++;
 t2.ward=100000;c.hit(a2,t2,10);assert.equal(t2.qaVow.bank,bank);warded++;
 const base=control.hit(clone(t),clone(a),100).amount;
 const counter=c.hit(t,a,100);assert.equal(counter.amount,base+Math.min(300,bank*2));assert.equal(t.qaVow,null);
}
for(const profile of ['flat','progress']){
 const r=createTacticalHM(profile);
 for(let seed=1;seed<=50;seed++){
  const s=r.createBattle({left:card('dwarf'),right:card('elf'),first:'left',seed:62000+seed,nowMs:1000});
  s.fighters.left.charge=15;
  const cells=s.board.typ.flatMap((t,i)=>t===3?[i]:[]).slice(0,2);if(!cells.length)continue;
  const o=r.factionAbility(s,{side:'left',revision:0,cells},1001);assert.ok(o.ok,o.reason);
  let n=o.state;
  for(const spell of ['fire','tide','heal']){
   const x=clone(n);for(const k of ['ruby','sapphire','emerald'])x.fighters.left.counts[k]=100;x.fighters.left.hp=Math.floor(x.fighters.left.max/2);
   const q=r.cast(x,{side:'left',revision:1,spell,...(spell==='fire'?{cell:cells[0]}:{})},1002);
   assert.ok(q.ok,q.reason);assert.ok(q.state.board.runes.every((m,i)=>!m||q.state.board.typ[i]===3));
   assert.ok(q.state.board.runes.filter(Boolean).length<=cells.length);
   if(spell==='tide')assert.equal(q.state.board.runes.filter(Boolean).length<=cells.length,true);
   runeCases++;
  }
 }
 for(const level of [50,51,100]){
  for(let seed=1;seed<=40;seed++){
   const s=r.createBattle({left:card('elf',level===50?51:level),right:card('human',level===50?51:level),first:'left',seed:40000+seed,nowMs:1000});
   // Level 50 only uses this fixture's stats; threshold tests isolate level switch.
   s.fighters.left.level=level;s.fighters.left.charge=15;
   const board=s.board.typ.map((type,i)=>type<0?null:{id:i,type,value:s.board.val[i]});
   let chosen=null,score=-1;
   for(let i=0;i<30;i++)if(i%6!==5)for(const dir of [-1,1]){
    const w=T.wind(board,i,dir);if(!w)continue;
    const len=Math.max(...[0,1,2,3].map(k=>E.longestLine(w.map(t=>t?.type??-1),k)));
    if(len>score){chosen={cell:i,dir};score=len;}
   }
   assert.ok(chosen);const q=r.factionAbility(s,{side:'left',revision:0,...chosen},1001);assert.ok(q.ok,q.reason);
   const waves=q.events.filter(e=>e.kind==='wave');if(waves.length)assert.equal(waves[0].longest,score);
   const expected=!q.state.result&&waves.some(e=>e.longest>=(profile==='progress'&&level<51?5:4));
   assert.equal(!!q.state.fighters.left.haste,expected);assert.equal(q.state.fighters.left.charge,0);
   assert.equal(q.state.clock.deadlineMs,s.clock.deadlineMs);windCases++;
  }
 }
}
console.log('HM_TACTICAL_INTERACTION_QA '+JSON.stringify({guards,raw,blocked,warded,runeCases,windCases,actualLine:true}));
