/* Compare resource preferences in ordinary solo encounters on actual map levels.
   node tools/solo-opponent-tactics.js [sample per species/faction] [weight] */
const sim = require('./sim');
const { targetsAt } = require('./career');
const { Balance, Gear, Factions } = global;
const n = Number(process.argv[2] || 40);
const weights = process.argv[3] === undefined ? [0, .6, 1.2] : [Number(process.argv[3])];
if (!Number.isInteger(n) || n < 1 || weights.some(w => !Number.isFinite(w) || w < 0)) throw Error('invalid arguments');
const targets = [[2, ['goblin','fox','viper']], [5, ['orc','bolotnik','boar']], [9, ['mushroom','wraith','treant']]]
  .flatMap(([tier, ids]) => ids.map(id => targetsAt(tier).find(x => x.id === id)));
const original = Balance.mobWantBonus;
try {
  for (const weight of weights) {
    Balance.mobWantBonus = weight;
    for (const [fi,faction] of Factions.ORDER.entries()) for (const [ti,target] of targets.entries()) {
      const {id,t:tier,mlvl:level} = target;
      let wins = 0, draws = 0, actions = 0, enemyTurns = 0, abilities = 0;
      const by = {};
      for (let k = 0; k < n; k++) {
        sim.seed((293 + Math.imul(1 + k + n * (ti + targets.length * fi), 2654435761)) >>> 0);
        const gear = Gear.randomLoadout(Infinity, sim.rand, tier);
        const h = sim.makeHero({ faction, level, gear });
        const foe = sim.makeMonster(id, tier, {level, mlvl:level});
        const S = sim.Battle(h, foe, sim.humanPlayer()).run();
        wins += Number(S.winner === 'left'); draws += Number(S.winner === 'draw');
        actions += S.stats.heroActions; enemyTurns += foe.turnNo;
        for (const [kind,count] of Object.entries(S.stats.enemyTurnAbilities)) { by[kind] = (by[kind] || 0) + count; abilities += count; }
      }
      console.log(JSON.stringify({weight,faction,id,level,n,wins,draws,actions,enemyTurns,abilities,by}));
    }
  }
} finally { Balance.mobWantBonus = original; }
