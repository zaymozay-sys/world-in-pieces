/* Paired solo audit: compare cost of Prank and Steal without changing live balance.
   node tools/solo-prank-steal.js [battles per faction/species/variant] */
const sim = require('./sim');
const { targetsAt } = require('./career');
const { Balance, Gear, Factions } = global;
const n = Number(process.argv[2] || 40);
if (!Number.isInteger(n) || n < 1) throw Error('invalid sample size');
const ids = ['goblin','fox'];
const keys = ['prank','steal'];
const originals = keys.map(k => ({ early: Balance.mobEarlyCost[k], spec: Balance.abilityStones[k] }));
const variants = [
  { name: 'baseline', early: null, any: null },
  { name: 'moderate', early: [4,5,6], any: 7 },
  { name: 'strong', early: [5,6,7], any: 9 },
];
const targets = ids.map(id => targetsAt(2).find(x => x.id === id));
if (targets.some(t => !t)) throw Error('Missing map target');
try {
  for (const v of variants) {
    keys.forEach((k,i) => {
      Balance.mobEarlyCost[k] = v.early || originals[i].early;
      Balance.abilityStones[k] = v.any ? {any:v.any} : originals[i].spec;
    });
    for (const [fi,faction] of Factions.ORDER.entries()) for (const [ti,target] of targets.entries()) {
      const {id,t:tier,mlvl:level} = target;
      let wins=0, draws=0, actions=0, turns=0, abilities=0;
      for (let k=0;k<n;k++) {
        sim.seed((293 + Math.imul(1+k+n*(ti+targets.length*fi),2654435761))>>>0);
        const gear=Gear.randomLoadout(Infinity,sim.rand,tier);
        const hero=sim.makeHero({faction,level,gear});
        const foe=sim.makeMonster(id,tier,{level,mlvl:level});
        const S=sim.Battle(hero,foe,sim.humanPlayer()).run();
        wins+=Number(S.winner==='left'); draws+=Number(S.winner==='draw');
        actions+=S.stats.heroActions; turns+=foe.turnNo;
        abilities+=Object.values(S.stats.enemyTurnAbilities).reduce((a,b)=>a+b,0);
      }
      console.log(JSON.stringify({variant:v.name,faction,id,tier,level,n,wins,draws,actions,turns,abilities,abilitiesPer100:turns?100*abilities/turns:null}));
    }
  }
} finally {
  keys.forEach((k,i)=>{Balance.mobEarlyCost[k]=originals[i].early;Balance.abilityStones[k]=originals[i].spec;});
}
