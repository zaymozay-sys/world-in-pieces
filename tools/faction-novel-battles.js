// QA only: alternative timing of banner and venom, other mechanics remain legacy.
const assert=require('node:assert/strict');
const sim=require('./sim');
const rules=require('./faction-novel-rules.cjs');
const calibration=require('./faction-mastery-calibration.json');
const tier=Number(process.argv[2]||1),n=Number(process.argv[3]||120);
assert(Number.isInteger(tier)&&tier>=1&&tier<=10&&Number.isInteger(n)&&n>0);
Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>0}});
const profiles={human:['legacy','banner-one','banner-two'],lizard:['legacy','venom-fast','venom-slow']};
// Check real Combat poison tick and independent layers, exact budget and expiry.
for(let base=3;base<=500;base++)for(const mode of profiles.lizard.slice(1)){
 const target={};
 const expected=rules.venomSchedule(base,mode);
 assert.equal(expected.reduce((a,b)=>a+b,0),3*base);
 rules.applyVenom(Combat,target,base,mode);
 const ticks=[];
 while(target.poison.turns>0){ticks.push(Combat.tickPoison(target.poison));rules.advanceVenom(target.poison);}
 assert.deepEqual(ticks,expected);
}
for(const mode of profiles.lizard.slice(1)){
 const target={};
 rules.applyVenom(Combat,target,11,mode);
 const first=rules.venomSchedule(11,mode);
 assert.equal(Combat.tickPoison(target.poison),first[0]);rules.advanceVenom(target.poison);
 rules.applyVenom(Combat,target,7,mode);
 const second=rules.venomSchedule(7,mode);
 for(let i=0;i<second.length;i++){
  assert.equal(Combat.tickPoison(target.poison),(first[i+1]||0)+second[i]);
  rules.advanceVenom(target.poison);
 }
 assert.equal(target.poison.turns,0);
}
for(const mode of profiles.human.slice(1)){
 const f={buffs:[{kind:'other',pct:5}]};
 rules.applyBanner(f,mode,3);rules.applyBanner(f,mode,3);
 assert.equal(f.buffs.filter(b=>b.kind==='banner').length,1);
 const count=mode==='banner-one'?1:2;
 for(let i=0;i<count;i++)rules.consumeBanner(f);
 assert.deepEqual(f.buffs,[{kind:'other',pct:5}]);
}
const level=(tier-1)*10+1,seedBase=162716,results=[];let battles=0;
for(const {player,monster,mlvl} of calibration.find(c=>c.tier===tier).scenarios){
 for(const scenario of [{name:'original',mlvl:level},...(mlvl===level?[]:[{name:'calibrated',mlvl}])]){
  for(const [faction,modes] of Object.entries(profiles)){
   const variants={};
   for(const mode of modes){
    const r=sim.simulate({faction,level,tier,monster,player,mlvl:scenario.mlvl,n,seedBase:seedBase+(scenario.name==='calibrated'?1:0),pairedFactions:true,aiLevel:Math.min(65,20+tier*5),gear:()=>sim.typicalGear(level),factionMastery:mode});
    for(const key of ['win','draws','abilities','actions','rounds','heroDmgPerAct','hpLeft'])assert(Number.isFinite(r[key]),key);
    variants[mode]={win:r.win,draws:r.draws,abilities:r.abilities,actions:r.actions,rounds:r.rounds,heroDmgPerAct:r.heroDmgPerAct,hpLeft:r.hpLeft,burst:r.burst};battles+=n;
   }
   results.push({tier,level,player,monster,scenario:scenario.name,mlvl:scenario.mlvl,faction,n,variants});
  }
 }
}
console.log(JSON.stringify({tier,level,seedBase,battles,results},null,2));
