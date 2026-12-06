// node tools/area-cascade-study.js [baseline|moderate|strong|tactical] [battles per group] [seed] [high]
const sim = require('./sim.js'), {VARIANTS} = require('./area-cascade-experiment.js');
const name = process.argv[2] || 'baseline', n = Number(process.argv[3] || 84), seedBase = Number(process.argv[4] || 20261206);
if (!VARIANTS[name] || !Number.isInteger(n) || n < 1) throw Error('Unknown variant or invalid count');
const rows = [], area = {}, burst = { maxShare: 0, halfHits: 0, fullHits: 0, totalHits: 0 };
const high = process.argv[5] === 'high';
const scenarios = high ? [['troll',81,9],['dragon',91,10]] : [['wolf',1,1],['bandit',21,3],['troll',61,7]];
for (const faction of ['human','dwarf','elf','lizard']) for (const [monster,level,tier] of scenarios) {
  const r = sim.simulate({faction,monster,level,tier,n,seedBase,aiLevel:high?undefined:35,gear:level===1?sim.STARTER:()=>sim.typicalGear(level),
    player:()=>sim.humanPlayer(), tune:{fullSpells:true,economic:true,utility:true,...(name==='baseline'?{}:{areaCascade:VARIANTS[name]})}});
  rows.push({faction,level,win:r.win,draw:r.draws,actions:r.actions,damage:r.heroDmgPerAct});
  for(const [kind,stats] of Object.entries(r.areaImpact))for(const [k,v] of Object.entries(stats)) {
    const a=area[kind]||(area[kind]={});a[k]=(a[k]||0)+v;
  }
  for(const k of ['halfHits','fullHits','totalHits'])burst[k]+=r.burst[k];
  burst.maxShare=Math.max(burst.maxShare,r.burst.maxShare);
}
console.log(JSON.stringify({name,high,n,battles:n*rows.length,win:rows.reduce((s,r)=>s+r.win,0)/rows.length,actions:rows.reduce((s,r)=>s+r.actions,0)/rows.length,area,burst,rows}));
