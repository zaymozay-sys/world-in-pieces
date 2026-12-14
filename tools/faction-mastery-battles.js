// First-stage PvE balance screen using the existing simulator and actual battle rules.
const assert=require('node:assert/strict');
const sim=require('./sim');
const tier=Number(process.argv[2]||1),n=Number(process.argv[3]||30);
assert(Number.isInteger(tier)&&tier>=1&&tier<=10&&Number.isInteger(n)&&n>=1);
const level=(tier-1)*10+1;
// AI uses the actual depth/beam policy, without wall-clock-dependent timeout.
// This is a deterministic balance screen, NOT a latency benchmark.
Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>0}});
const results=[];
for(const faction of ['human','dwarf','elf','lizard']){
  for(const monster of ['rat','golem']){
    const shared={faction,level,tier,mlvl:level,monster,n,player:'avg',seedBase:294,pairedFactions:true,
      aiLevel:Math.min(65,20+tier*5),gear:()=>sim.typicalGear(level)};
    const modes={};
    for(const mode of ['legacy','numeric','hybrid','hybrid-5-global','hybrid-8-global','hybrid-5-region','hybrid-8-region']){
      const r=sim.simulate({...shared,factionMastery:mode});
      for(const key of ['win','draws','actions','rounds','abilities','heroDmgPerAct','hpLeft'])assert(Number.isFinite(r[key]),key);
      assert(r.win>=0&&r.win<=1&&r.draws>=0&&r.draws<=1);
      modes[mode]={win:r.win,draws:r.draws,actions:r.actions,rounds:r.rounds,abilities:r.abilities,heroDmgPerAct:r.heroDmgPerAct,hpLeft:r.hpLeft};
    }
    results.push({level,tier,faction,monster,n,modes,deltaHybrid:modes.hybrid.win-modes.legacy.win,deltaNumeric:modes.numeric.win-modes.legacy.win});
  }
}
console.log(JSON.stringify({tier,level,n,seed:294,battles:n*results.length*7,scope:'PvE simulator, fixed AI search depth, paired starting RNG; not browser/PvP parity',results},null,2));
