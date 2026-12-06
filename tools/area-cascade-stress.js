// Controlled rare-line scenarios; simulator only. No game balance modifications.
const assert = require('node:assert/strict');
const sim = require('./sim.js'), Combat = require('../js/combat.js'), Engine = require('../js/engine.js');
const {VARIANTS,multiplier} = require('./area-cascade-experiment.js');
const results = {};
for (const [name, rules] of Object.entries(VARIANTS)) {
  const out = results[name] = {cases:0, killedDirect:0, killedCascade:0, maxCascadePct:0, maxTotalPct:0, lengths:{}};
  for (const faction of ['human','dwarf','elf','lizard']) for (const [monster,level,tier] of [['wolf',1,1],['bandit',21,3],['troll',61,7],['troll',81,9],['dragon',91,10]]) {
    sim.seed(20261206+level);
    const hero = sim.makeHero({faction,level,gear:level===1?sim.STARTER:sim.typicalGear(level)}), foe = sim.makeMonster(monster,tier,{level});
    for (const kind of ['fire','square']) for (const length of [3,4,5,6]) for (const value of [1,3,5]) for (const buff of ['none','sacrifice','fury','both']) for (const critical of [false,true]) {
      const h=structuredClone(hero), f=structuredClone(foe);
      h.stats.fury=critical?100:0; f.stats.block=0; f.stats.ricochet=0; f.buffs=[]; f.shield=0;
      if(buff==='sacrifice'||buff==='both')Combat.applySacrifice(h);
      if(buff==='fury'||buff==='both')Combat.applyFury(h);
      const typ=Array(36).fill(-1), val=Array(36).fill(0);
      for(let i=0;i<length;i++){typ[30+i]=3;val[30+i]=value;}
      const bon=Engine.matchWave(typ,val,3), raw=bon.reduce((s,b,i)=>s+(typ[i]===3?b*val[i]:0),0);
      // Direct spell hits FIRST: single-hit flags are spent even if another wave follows.
      const direct=Combat.hit(h,f,6,false,()=>.99,rules[kind].direct).amount;
      assert.ok(!h.tripleNext&&!h.doubleNext,'preparation must be consumed on direct spell');
      const cascade=f.hp>0?Combat.hit(h,f,raw,false,()=>.99,multiplier(rules[kind],typ)).amount:0;
      const row=out.lengths[length]||(out.lengths[length]={cases:0,killedCascade:0,maxCascadePct:0});
      out.cases++;row.cases++;if(!cascade&&f.hp<=0)out.killedDirect++;
      if(cascade&&f.hp<=0){out.killedCascade++;row.killedCascade++;}
      out.maxCascadePct=Math.max(out.maxCascadePct,100*cascade/f.max);row.maxCascadePct=Math.max(row.maxCascadePct,100*cascade/f.max);
      out.maxTotalPct=Math.max(out.maxTotalPct,100*(direct+cascade)/f.max);
    }
  }
}
console.log(JSON.stringify(results,null,2));
