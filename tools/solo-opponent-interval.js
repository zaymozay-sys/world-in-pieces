/* Simulation-only trial of intervals between paid Prank/Evasion activations.
   No change to browser or server mechanics. */
const assert = require('node:assert/strict');
const sim = require('./sim');
const { targetsAt } = require('./career');
const { Gear, Factions, Combat, Bestiary } = global;
const n = Number(process.argv[2] || 80);
if (!Number.isInteger(n) || n < 1) throw Error('invalid sample size');
const expected = { goblin: 'prank', fox: 'evasion' };
const targets = Object.keys(expected).map(id => targetsAt(2).find(x => x.id === id));
assert(targets.every(Boolean), 'missing target');
for (const {id} of targets) assert.equal(Bestiary.MONSTERS[id].ability, expected[id]);
const original = Combat.monsterTurnStart;
let current = null, interval = 1, last = -Infinity, activations = 0, blocked = 0;
Combat.monsterTurnStart = function(f, hero, types, rand) {
  if (f !== current || f.ability !== current.primary || !Combat.paidMode(f))
    return original(f, hero, types, rand);
  if (f.turnNo - last < interval) { blocked++; return null; }
  const result = original(f, hero, types, rand);
  if (result && result.kind === current.primary) {
    assert(f.turnNo-last >= interval, 'interval violated');
    last=f.turnNo; activations++;
  }
  return result;
};
try {
  for (const gap of [1,2,3]) {
    interval=gap;
    for (const [fi,faction] of Factions.ORDER.entries()) for (const [ti,target] of targets.entries()) {
      const {id,t:tier,mlvl:level}=target;
      let wins=0,draws=0,actions=0,turns=0,abilities=0,skipped=0,enemyDamage=0,enemyActions=0;
      const enemySpells={};
      for (let k=0;k<n;k++) {
        sim.seed((293 + Math.imul(1+k+n*(ti+targets.length*fi),2654435761))>>>0);
        const gear=Gear.randomLoadout(Infinity,sim.rand,tier);
        const h=sim.makeHero({faction,level,gear});
        const foe=sim.makeMonster(id,tier,{level,mlvl:level});
        assert.equal(foe.ability,expected[id]); assert(Combat.paidMode(foe));
        current=foe; current.primary=expected[id]; last=-Infinity; activations=0; blocked=0;
        const S=sim.Battle(h,foe,sim.humanPlayer()).run();
        assert.equal(activations,S.stats.enemyTurnAbilities[expected[id]]||0);
        wins+=Number(S.winner==='left'); draws+=Number(S.winner==='draw');
        actions+=S.stats.heroActions; turns+=foe.turnNo; abilities+=activations; skipped+=blocked;
        enemyDamage+=S.stats.monDmg; enemyActions+=S.stats.monActions;
        for(const [kind,count] of Object.entries(S.stats.enemyBySpell||{})) enemySpells[kind]=(enemySpells[kind]||0)+count;
        current=null;
      }
      console.log(JSON.stringify({interval:gap,faction,id,ability:expected[id],tier,level,n,wins,draws,actions,turns,abilities,skipped,enemyDamage,enemyActions,enemySpells,abilitiesPer100:turns?100*abilities/turns:null}));
    }
  }
} finally { Combat.monsterTurnStart=original; }
