// node tools/area-cascade-study.js [variant] [battles per group] [seed] [high|normal] [planned|greedy|square-first|direct-only]
const sim = require('./sim.js'), {VARIANTS} = require('./area-cascade-experiment.js');
const name = process.argv[2] || 'baseline', n = Number(process.argv[3] || 84), seedBase = Number(process.argv[4] || 20261206);
if (!VARIANTS[name] || !Number.isInteger(n) || n < 1) throw Error('Unknown variant or invalid count');
const rows = [], area = {}, burst = { maxShare: 0, halfHits: 0, fullHits: 0, totalHits: 0 };
const high = process.argv[5] === 'high';
const strategy = process.argv[6] || 'planned';
if (!['planned','greedy','square-first','direct-only'].includes(strategy)) throw Error('Unknown strategy');
// Greedy player uses an available area spell immediately, choosing only by visible direct damage.
// All other decisions use exactly the same tactical player as the planned strategy.
function player() {
  const p=sim.humanPlayer(); if(strategy==='planned'||strategy==='direct-only')return p;
  const choose=p.choose;
  p.choose=(S,h,A,locked)=>{
    if(!h.magic){
      let best=null;
      const kinds=strategy==='square-first'&&A.square?['square']:['fire','square'];
      for(const kind of kinds) if(A[kind]) for(let idx=0;idx<36;idx++){
        if(S.typ[idx]<0)continue;
        const r=Math.floor(idx/6),c=idx%6;let obs=0;
        for(let i=0;i<36;i++) if(S.typ[i]===3){const dr=Math.abs(Math.floor(i/6)-r),dc=Math.abs(i%6-c);
          if(kind==='fire'?(dr<=2&&dc<=2&&(!dr||!dc)):(dr<=1&&dc<=1))obs+=S.val[i];}
        const score=(1+obs+global.Combat.power(h))*VARIANTS[name][kind].direct;
        if(!best||score>best.score)best={kind,idx,score};
      }
      if(best)return best;
    }
    return choose(S,h,A,locked);
  };return p;
}
const scenarios = high ? [['troll',81,9],['dragon',91,10]] : [['wolf',1,1],['bandit',21,3],['troll',61,7]];
for (const faction of ['human','dwarf','elf','lizard']) for (const [monster,level,tier] of scenarios) {
  const r = sim.simulate({faction,monster,level,tier,n,seedBase,aiLevel:high?undefined:35,gear:level===1?sim.STARTER:()=>sim.typicalGear(level),
    player, tune:{fullSpells:true,economic:true,utility:true,areaDirectOnly:strategy==='direct-only',...(name==='baseline'?{}:{areaCascade:VARIANTS[name]})}});
  rows.push({faction,level,win:r.win,draw:r.draws,actions:r.actions,damage:r.heroDmgPerAct});
  for(const [kind,stats] of Object.entries(r.areaImpact))for(const [k,v] of Object.entries(stats)) {
    const a=area[kind]||(area[kind]={});a[k]=(a[k]||0)+v;
  }
  for(const k of ['halfHits','fullHits','totalHits'])burst[k]+=r.burst[k];
  burst.maxShare=Math.max(burst.maxShare,r.burst.maxShare);
}
console.log(JSON.stringify({name,high,strategy,n,battles:n*rows.length,win:rows.reduce((s,r)=>s+r.win,0)/rows.length,actions:rows.reduce((s,r)=>s+r.actions,0)/rows.length,area,burst,rows}));
