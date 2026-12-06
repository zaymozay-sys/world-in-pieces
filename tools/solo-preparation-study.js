/* Test paid versus retained-turn preparations, with lower multipliers and
   exclusivity controls. Local simulator only; no gameplay rule files changed. */
const {fork}=require('child_process');
const factions=['human','dwarf','elf','lizard'];
const scenarios=[['wolf',8,1,4],['bandit',28,3,21],['goblin',58,6,51],['weaver',88,9,81],['troll',81,9,81]];
const variants={current:{},paidPlanner:{retention:.75},paidCheap:{retention:.75,cost:2,hp:10},furyFree:{fury:1.5,free:['fury']},sacFree:{sac:2,free:['sacrifice']},bothExclusive:{sac:2,fury:1.5,free:['fury','sacrifice'],exclusive:true},bothCheap:{sac:2,fury:1.5,free:['fury','sacrifice'],exclusive:true,cost:3}};
variants.bothExclusiveSpam={...variants.bothExclusive,spam:true};
variants.bothExclusiveOnly={...variants.bothExclusive,spam:true,only:true};
if(process.argv[2]==='--worker'){
  const sim=require('./sim'),B=global.Balance;
  process.on('message',job=>{
    const v=variants[job.variant], [monster,level,tier,mlvl]=job.scenario;
    if(v.cost!=null)B.magic.costs.sacrifice=B.magic.costs.fury=v.cost;
    if(v.hp!=null)B.magic.sacrifice.hpPct=v.hp;
    if(v.sac!=null)B.magic.sacrifice.mult=v.sac;
    if(v.fury!=null)B.magic.fury.mult=v.fury;
    if(v.exclusive)B.magic.exclusiveBuffs=true;
    const tune={fullSpells:true,economic:true,utility:true,prepRetention:v.retention,freeSpells:[...B.magic.freePrep,...(v.free||[])],exclusiveBuffs:!!v.exclusive};
    const player=()=>{const p=sim.humanPlayer({onlySpells:v.only?['sacrifice','fury']:null}),choose=p.choose;if(v.spam)p.choose=(S,h,A,locked)=>{if(!h.magic&&!h.tripleNext&&!h.doubleNext){if(A.fury)return{kind:'fury'};if(A.sacrifice&&h.hp>h.max*.35)return{kind:'sacrifice'};}return choose(S,h,A,locked);};return p;};
    const r=sim.simulate({monster,level,tier,mlvl,faction:job.faction,n:job.n,seedBase:job.seed,gear:()=>global.Gear.randomLoadout(Infinity,sim.rand,tier),player,tune});
    process.send({job,r},()=>process.disconnect());
  });
}else{
  const args=Object.fromEntries(process.argv.slice(2).map(s=>s.replace(/^--/,'').split('=')));
  const n=Number(args.n||32),seed=Number(args.seed||1211),workers=Number(args.workers||4);
  if(!Number.isInteger(n)||n<1||!Number.isInteger(seed)||!Number.isInteger(workers)||workers<1||workers>8)throw Error('invalid study arguments');
  const names=args.variants?args.variants.split(','):Object.keys(variants).filter(k=>!variants[k].spam);
  if(names.some(k=>!variants[k]))throw Error('unknown variant');
  const jobs=names.flatMap(variant=>scenarios.flatMap(scenario=>factions.map(faction=>({variant,scenario,faction,n,seed}))));
  const rows=[];
  async function worker(){while(jobs.length){const job=jobs.shift();const r=await new Promise((resolve,reject)=>{const p=fork(__filename,['--worker']);p.once('message',resolve);p.once('error',reject);p.once('exit',code=>{if(code!==0)reject(Error('worker exit '+code));});p.send(job);});rows.push(r);if(rows.length%20===0)console.error(`${rows.length} cases complete`);}}
  Promise.all(Array.from({length:workers},worker)).then(()=>{for(const variant of names){
    const a=rows.filter(x=>x.job.variant===variant),battles=a.length*n;let wins=0,actions=0,halfHits=0,fullHits=0,totalHits=0,peak=0;const bySpell={};for(const x of a){wins+=x.r.win*n;actions+=x.r.actions*n;halfHits+=x.r.burst.halfHits;fullHits+=x.r.burst.fullHits;totalHits+=x.r.burst.totalHits;peak=Math.max(peak,x.r.burst.maxShare);for(const [k,v]of Object.entries(x.r.bySpell))bySpell[k]=(bySpell[k]||0)+v;}
    console.log(JSON.stringify({variant,battles,wins,actions:actions/battles,halfHits,fullHits,totalHits,peak,bySpell,high:a.filter(x=>x.job.scenario[1]>=81).reduce((s,x)=>s+x.r.win*n,0)}));
  }}).catch(e=>{console.error(e);process.exitCode=1;});
}
