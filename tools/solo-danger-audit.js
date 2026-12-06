/* Predict ordinary fights on the actual map, then evaluate on disjoint seeds.
   node tools/solo-danger-audit.js [--n=16] */
const sim = require('./sim');
const { targetsAt } = require('./career');
const { Hero, Gear, Bestiary, Combat } = global;
const args = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, '').split('=')));
const n = Number(args.n || 16);
if (!Number.isInteger(n) || n < 1 || n > 1000) throw Error('invalid sample size');
const factions = ['human', 'dwarf', 'elf', 'lizard'];
const levels = [1, 10, 21, 30, 41, 50, 61, 70, 81, 90, 100];
const logistic = z => 1 / (1 + Math.exp(-z));
const logit = p => Math.log(Math.max(.0001, p) / Math.max(.0001, 1 - p));
const features = r => [1, logit(r.p), (r.level - 1) / 99];
function collect(seed) {
  const rows = [];
  let serial = 0;
  for (const level of levels) {
    const tier = Hero.tierFor(level);
    const targets = [tier - 1, tier, tier + 1].flatMap(t => targetsAt(t)).sort((a,b) => a.mlvl - b.mlvl || a.id.localeCompare(b.id));
    if (!targets.length) continue;
    for (const faction of factions) for (const equipment of ['previous', 'current']) for (let k = 0; k < n; k++) {
      sim.seed((seed + Math.imul(++serial, 2654435761)) >>> 0);
      const target = targets[Math.floor(sim.rand() * targets.length)];
      const gt = equipment === 'current' ? tier : Math.max(1, tier - 1);
      const gear = Gear.randomLoadout(Infinity, sim.rand, gt);
      const h = sim.makeHero({ faction, level, gear });
      const sc = Bestiary.scaledAt(target.id, target.mlvl, 1, level);
      const p = Combat.winChance(h, {max:sc.hp,dmg:sc.dmg,stats:sc.stats,ai:sc.ai}, target.id);
      const m = sim.makeMonster(target.id, target.t, {level,mlvl:target.mlvl});
      const y = Number(sim.Battle(h,m,sim.humanPlayer()).run().winner === 'left');
      rows.push({p,y,level,faction,equipment});
    }
  }
  return rows;
}
function fit(rows, dim) {
  const w = Array.from({length:dim}, (_,i)=>i===1?1:0);
  for (let step=0;step<800;step++) {
    const g = w.map(()=>0);
    for(const r of rows) {const x=features(r), e=logistic(w.reduce((s,v,i)=>s+v*x[i],0))-r.y;for(let i=0;i<dim;i++)g[i]+=e*x[i];}
    for(let i=0;i<dim;i++)w[i]-=.15*g[i]/rows.length;
  }
  return w;
}
const predictor = w => r => logistic(w.reduce((s,v,i)=>s+v*features(r)[i],0));
function metrics(rows, pred) {
  const bins=Array.from({length:5},()=>({n:0,p:0,y:0}));let brier=0,loss=0,pSum=0,wins=0;
  for(const r of rows){const p=pred(r),b=bins[Math.min(4,Math.floor(p*5))];b.n++;b.p+=p;b.y+=r.y;brier+=(p-r.y)**2;loss-=r.y*Math.log(Math.max(p,1e-9))+(1-r.y)*Math.log(Math.max(1-p,1e-9));pSum+=p;wins+=r.y;}
  return {n:rows.length,forecast:pSum/rows.length,actual:wins/rows.length,brier:brier/rows.length,logloss:loss/rows.length,bins:bins.map(b=>({n:b.n,p:b.n?b.p/b.n:null,y:b.n?b.y/b.n:null}))};
}
const train=collect(610001);
console.error(`Calibration sample: ${train.length} battles`);
const test=collect(970001);
console.error(`Holdout sample: ${test.length} battles`);
const models=[{name:'original',predict:r=>r.p},...[2,3].map(dim=>{const w=fit(train,dim);return {name:dim===2?'global':'level',w,predict:predictor(w)};})];
for(const m of models) console.log(JSON.stringify({name:m.name,w:m.w,train:metrics(train,m.predict),test:metrics(test,m.predict),levels:[1,21,41,61,81].map(lo=>({lo,...metrics(test.filter(r=>r.level>=lo&&r.level<lo+20),m.predict)}))}));
