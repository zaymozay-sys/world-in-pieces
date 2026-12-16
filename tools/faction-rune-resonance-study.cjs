'use strict';
const assert=require('node:assert/strict');
const sim=require('./sim');
const calibration=require('./faction-tactical-calibration.json');
const tier=Number(process.argv[2]||1),n=Number(process.argv[3]||100);
assert.ok(Number.isInteger(tier)&&tier>=1&&tier<=10&&Number.isInteger(n)&&n>0);
Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>0}});
const base={runePower:1,runeCap:.35,runePair:true};
const modes=[['current',null],['rune100-previous',{runePower:1,runeCap:.30}],['rune100-pair',base],...([2.5,3,4].map(x=>['resonance'+x,{...base,runeResonance:x}]))];
const level=(tier-1)*10+1,seedBase=291216,results=[];let battles=0;
for(const {player,monster,mlvl} of calibration.find(x=>x.tier===tier).scenarios){
 for(const scenario of [{name:'original',mlvl:level},...(mlvl===level?[]:[{name:'calibrated',mlvl}])]){
  const profiles={};
  for(const [name,tactical] of modes){
   const r=sim.simulate({faction:'dwarf',level,tier,monster,player,mlvl:scenario.mlvl,n,seedBase:seedBase+(scenario.name==='calibrated'?1:0),pairedFactions:true,aiLevel:Math.min(65,20+tier*5),gear:()=>sim.typicalGear(level),tactical});
   for(const key of ['win','draws','abilities','actions','rounds','heroDmgPerAct','hpLeft'])assert.ok(Number.isFinite(r[key]),key);
   assert.ok(r.win>=0&&r.win<=1&&r.draws>=0&&r.draws<=1);
   const e=r.tacticalEffects;
   assert.ok(e.qaResonanceDamage<=e.qaRuneDamage);
   if(!tactical?.runeResonance){assert.equal(e.qaResonanceDamage,0);assert.equal(e.qaResonanceWaves,0);}
   profiles[name]={win:r.win,draws:r.draws,abilities:r.abilities,actions:r.actions,rounds:r.rounds,heroDmgPerAct:r.heroDmgPerAct,hpLeft:r.hpLeft,burst:r.burst,effects:e};battles+=n;
  }
  results.push({tier,level,player,monster,scenario:scenario.name,mlvl:scenario.mlvl,n,profiles});
 }
}
console.log(JSON.stringify({tier,level,seedBase,battles,results},null,2));
