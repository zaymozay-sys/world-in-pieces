// Stage 5: independent joint faction screen, frozen stage 3 difficulty.
const assert=require('node:assert/strict');
const sim=require('./sim');
const calibration=require('./faction-mastery-calibration.json');
const tier=Number(process.argv[2]||1),n=Number(process.argv[3]||160);
assert(Number.isInteger(tier)&&tier>=1&&tier<=10&&Number.isInteger(n)&&n>0);
Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>0}});
const level=(tier-1)*10+1,seedBase=162612;
const factions=['human','dwarf','elf','lizard'];
const modes=['legacy','hybrid-8-global','hybrid-12-region','hybrid-gate-region','hybrid-gate-global'];
const results=[];let battles=0;
for(const {player,monster,mlvl} of calibration.find(c=>c.tier===tier).scenarios){
 for(const scenario of [{name:'original',mlvl:level},...(mlvl===level?[]:[{name:'calibrated',mlvl}])]){
  for(const faction of factions){
   const profiles={};
   for(const mode of modes){
    const r=sim.simulate({faction,level,tier,monster,player,mlvl:scenario.mlvl,n,seedBase:seedBase+(scenario.name==='calibrated'?1:0),pairedFactions:true,aiLevel:Math.min(65,20+tier*5),gear:()=>sim.typicalGear(level),factionMastery:mode});
    for(const key of ['win','draws','abilities','actions','rounds','heroDmgPerAct','hpLeft'])assert(Number.isFinite(r[key]),key);
    assert(r.win>=0&&r.win<=1&&r.draws>=0&&r.draws<=1);
    profiles[mode]={win:r.win,draws:r.draws,abilities:r.abilities,actions:r.actions,rounds:r.rounds,heroDmgPerAct:r.heroDmgPerAct,hpLeft:r.hpLeft};battles+=n;
   }
   results.push({tier,level,player,monster,scenario:scenario.name,mlvl:scenario.mlvl,faction,n,profiles});
  }
 }
}
console.log(JSON.stringify({tier,level,seedBase,battles,results},null,2));
