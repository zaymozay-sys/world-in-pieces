'use strict';
// Independent seed. Existing difficulty strata frozen; no gameplay deployment.
const assert=require('node:assert/strict');
const sim=require('./sim');
const calibration=require('./faction-tactical-calibration.json');
const tier=Number(process.argv[2]||1),n=Number(process.argv[3]||80);
assert.ok(Number.isInteger(tier)&&tier>=1&&tier<=10&&Number.isInteger(n)&&n>0);
Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>0}});
const modes={
 human:[['current',null],['prototype',{}],['vow45',{vowReduce:.45,vowCap:.15}],['vow60',{vowReduce:.60,vowCap:.20}]],
 dwarf:[['current',null],['prototype',{}],['rune70',{runePower:.70,runeCap:.25}],['rune100',{runePower:1,runeCap:.30}],['rune70-pair',{runePower:.70,runeCap:.25,runePair:true}]],
 elf:[['current',null],['prototype',{}],['wind-first-wave',{windFirstWave:true}]],
 lizard:[['current',null],['prototype',{}]]
};
const level=(tier-1)*10+1,seedBase=271216,results=[];let battles=0;
for(const {player,monster,mlvl} of calibration.find(x=>x.tier===tier).scenarios){
 for(const scenario of [{name:'original',mlvl:level},...(mlvl===level?[]:[{name:'calibrated',mlvl}])]){
  for(const [faction,variants] of Object.entries(modes)){
   const profiles={};
   for(const [name,tactical] of variants){
    const r=sim.simulate({faction,level,tier,monster,player,mlvl:scenario.mlvl,n,seedBase:seedBase+(scenario.name==='calibrated'?1:0),pairedFactions:true,aiLevel:Math.min(65,20+tier*5),gear:()=>sim.typicalGear(level),tactical});
    for(const key of ['win','draws','abilities','actions','rounds','heroDmgPerAct','hpLeft'])assert.ok(Number.isFinite(r[key]),key);
    assert.ok(r.win>=0&&r.win<=1&&r.draws>=0&&r.draws<=1);
    assert.ok(r.tacticalEffects.qaCounter<=r.tacticalEffects.qaPrevented);
    if(!tactical||faction!=='human'){assert.equal(r.tacticalEffects.qaCounter,0);assert.equal(r.tacticalEffects.qaPrevented,0);}
    if(!tactical||faction!=='dwarf')assert.equal(r.tacticalEffects.qaRuneDamage,0);
    profiles[name]={win:r.win,draws:r.draws,abilities:r.abilities,actions:r.actions,rounds:r.rounds,heroDmgPerAct:r.heroDmgPerAct,hpLeft:r.hpLeft,burst:r.burst,effects:r.tacticalEffects};battles+=n;
   }
   if(faction==='lizard')assert.deepEqual(profiles.current,profiles.prototype);
   results.push({tier,level,player,monster,scenario:scenario.name,mlvl:scenario.mlvl,faction,n,profiles});
  }
 }
}
console.log(JSON.stringify({tier,level,seedBase,battles,results},null,2));
