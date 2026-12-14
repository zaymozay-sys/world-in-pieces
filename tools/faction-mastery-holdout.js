// Independent holdout: calibrate using legacy only, then freeze the scenario for all profiles.
const assert = require('node:assert/strict');
const sim = require('./sim');
const tier=Number(process.argv[2]||1),n=Number(process.argv[3]||120);
assert(Number.isInteger(tier)&&tier>=1&&tier<=10&&Number.isInteger(n)&&n>0);
Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>0}});
const level=(tier-1)*10+1, factions=['human','dwarf','elf','lizard'];
const modes=['legacy','hybrid-5-region','hybrid-8-region','hybrid-8-global'];
const pilotSeed=81723, holdoutSeed=92731, target=.6;
const levels=[...new Set([level,Math.max(1,Math.round(level*.8)),Math.max(1,Math.round(level*.6)),Math.max(1,Math.round(level*.4)),Math.max(1,Math.round(level*.2)),1])];
const results=[], calibration=[];
let pilotBattles=0, battles=0;
for(const player of ['avg','good'])for(const monster of ['rat','golem']){
 const shared={level,tier,monster,player,pairedFactions:true,aiLevel:Math.min(65,20+tier*5),gear:()=>sim.typicalGear(level)};
 const pilot=levels.map(mlvl=>{
  const win=factions.map(faction=>sim.simulate({...shared,mlvl,faction,n:20,seedBase:pilotSeed,factionMastery:'legacy'}).win);
  pilotBattles+=80;
  return {mlvl,win:win.reduce((a,b)=>a+b,0)/win.length};
 });
 const picked=pilot.slice().sort((a,b)=>Math.abs(a.win-target)-Math.abs(b.win-target)||b.mlvl-a.mlvl)[0];
 calibration.push({player,monster,pilot,picked,target,withinTarget:picked.win>=.4&&picked.win<=.8});
 // Include original-level controls and a less saturated difficulty when available.
 for(const scenario of [{name:'original',mlvl:level},...(picked.mlvl===level?[]:[{name:'calibrated',mlvl:picked.mlvl}])]){
  for(const faction of factions){
   const profiles={};
   for(const mode of modes){
    const r=sim.simulate({...shared,mlvl:scenario.mlvl,faction,n,seedBase:holdoutSeed+(scenario.name==='calibrated'?1:0),factionMastery:mode});
    for(const key of ['win','draws','abilities','actions','rounds','heroDmgPerAct','hpLeft'])assert(Number.isFinite(r[key]),key);
    assert(r.win>=0&&r.win<=1&&r.draws>=0&&r.draws<=1);
    profiles[mode]={win:r.win,draws:r.draws,abilities:r.abilities,actions:r.actions,rounds:r.rounds,heroDmgPerAct:r.heroDmgPerAct,hpLeft:r.hpLeft};
    battles+=n;
   }
   results.push({tier,level,player,monster,scenario:scenario.name,mlvl:scenario.mlvl,faction,n,profiles});
  }
 }
}
console.log(JSON.stringify({tier,level,pilotSeed,holdoutSeed,pilotBattles,battles,calibration,results},null,2));
