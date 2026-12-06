/* Controlled support-spell study: ordinary versus wounded/prepared heroes.
   Worker-local rules only; no live game configuration is modified. */
const {fork}=require('child_process');
const factions=['human','dwarf','elf','lizard'];
const scenarios=[['wolf',8,1,4],['bandit',28,3,21],['goblin',58,6,51],['weaver',88,9,81]];
const variants={current:{},rainCheap:{heal:3},rainStrong:{rain:1.25},rainBoth:{heal:3,rain:1.25},temperCheap:{temper:3},tideCheap:{tide:3},tideLow:{tide:2},allCheap:{heal:3,temper:3,tide:3}};
variants.supportPair={heal:3,temper:3};
variants.supportPairSpam={...variants.supportPair,spam:true};
variants.heroPair={soloSupport:true};
variants.heroPairSpam={soloSupport:true,spam:true};
if(process.argv[2]==='--worker'){
  const sim=require('./sim'),B=global.Balance,C=global.Combat;
  process.on('message',job=>{
    const v=variants[job.variant],[monster,level,tier,mlvl]=job.scenario;
    for(const k of ['heal','temper','tide'])if(v[k]!=null)B.magic.costs[k]=v[k];
    if(v.rain){C.rainHeal=(f,sum)=>Math.min(f.max-f.hp,Math.round(sum*(f.dmg||1)*v.rain));}
    const opportunities={heal:0,tide:0,temper:0},selected={heal:0,tide:0,temper:0};
    const player=()=>{const p=sim.humanPlayer(),choose=p.choose;p.choose=(S,h,A,locked)=>{
      const sum=S.typ.reduce((a,t,i)=>a+(t===2?S.val[i]:0),0);
      if(A.heal&&h.hp<h.max*.55&&C.rainHeal(h,sum)>=h.max*.15)opportunities.heal++;
      if(A.tide)opportunities.tide++;
      if(A.temper)opportunities.temper++;
      let act;
      if(v.spam&&!h.magic){if(A.heal&&h.hp<h.max*.8&&C.rainHeal(h,sum)>0)act={kind:'heal'};else if(A.temper){const idx=S.typ.findIndex((t,i)=>t>=0&&S.val[i]<5);if(idx>=0)act={kind:'temper',idx};}}
      act??=choose(S,h,A,locked);if(act&&Object.hasOwn(selected,act.kind))selected[act.kind]++;return act;
    };return p;};
    const r=sim.simulate({monster,level,tier,mlvl,faction:job.faction,n:job.n,seedBase:job.seed,gear:()=>global.Gear.randomLoadout(Infinity,sim.rand,tier),player,
      tune:{fullSpells:true,economic:true,utility:true,soloPreparation:true,soloSupportCosts:!!v.soloSupport},startHpFraction:job.wounded ? .55 : undefined,startMagic:job.wounded ? 6 : undefined});
    process.send({job,r,opportunities,selected},()=>process.disconnect());
  });
}else{
  const args=Object.fromEntries(process.argv.slice(2).map(s=>s.replace(/^--/,'').split('=')));
  const n=Number(args.n||24),seed=Number(args.seed||4171),workers=Number(args.workers||4);
  if(!Number.isInteger(n)||n<1||!Number.isInteger(seed)||!Number.isInteger(workers)||workers<1||workers>8)throw Error('invalid study arguments');
  const names=args.variants?args.variants.split(','):['current','rainCheap','rainStrong','rainBoth','temperCheap','tideCheap','tideLow','allCheap'];if(names.some(k=>!variants[k]))throw Error('unknown variant');
  const jobs=names.flatMap(variant=>scenarios.flatMap(scenario=>factions.flatMap(faction=>[false,true].map(wounded=>({variant,scenario,faction,wounded,n,seed})))));
  const rows=[];
  async function worker(){while(jobs.length){const job=jobs.shift();const r=await new Promise((resolve,reject)=>{const p=fork(__filename,['--worker']);p.once('message',resolve);p.once('error',reject);p.once('exit',code=>{if(code!==0)reject(Error('worker exit '+code));});p.send(job);});rows.push(r);if(rows.length%32===0)console.error(`${rows.length} cases complete`);}}
  Promise.all(Array.from({length:workers},worker)).then(()=>{for(const variant of names){for(const wounded of [false,true]){
    const a=rows.filter(x=>x.job.variant===variant&&x.job.wounded===wounded),battles=a.length*n;let wins=0,actions=0,fullHits=0;const bySpell={},opportunities={},selected={};
    for(const x of a){wins+=x.r.win*n;actions+=x.r.actions*n;fullHits+=x.r.burst.fullHits;for(const [k,v]of Object.entries(x.r.bySpell))bySpell[k]=(bySpell[k]||0)+v;for(const k of Object.keys(x.selected)){selected[k]=(selected[k]||0)+x.selected[k];opportunities[k]=(opportunities[k]||0)+x.opportunities[k];}}
    console.log(JSON.stringify({variant,wounded,battles,wins,actions:actions/battles,fullHits,bySpell,opportunities,selected}));
  }}}).catch(e=>{console.error(e);process.exitCode=1;});
}
