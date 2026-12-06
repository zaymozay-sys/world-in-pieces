/* Test paid versus retained-turn preparations, with lower multipliers and
   exclusivity controls. Local simulator only; no gameplay rule files changed. */
const {fork}=require('child_process');
const factions=['human','dwarf','elf','lizard'];
const scenarios=[['wolf',8,1,4],['bandit',28,3,21],['goblin',58,6,51],['weaver',88,9,81],['troll',81,9,81]];
const advanced=[['golem',60,6,58],['troll',81,9,81],['weaver',88,9,81],['dragon',100,10,100]];
const variants={current:{},paidPlanner:{retention:.75},paidCheap:{retention:.75,cost:2,hp:10},furyFree:{fury:1.5,free:['fury']},sacFree:{sac:2,free:['sacrifice']},bothExclusive:{sac:2,fury:1.5,free:['fury','sacrifice'],exclusive:true},bothCheap:{sac:2,fury:1.5,free:['fury','sacrifice'],exclusive:true,cost:3}};
variants.bothExclusiveSpam={...variants.bothExclusive,spam:true};
variants.bothExclusiveOnly={...variants.bothExclusive,spam:true,only:true};
variants.mild={...variants.bothExclusive,sac:1.65,fury:1.35};
variants.mildSpam={...variants.mild,spam:true};
variants.mildOnly={...variants.mild,spam:true,only:true};
variants.low={...variants.bothExclusive,sac:1.5,fury:1.25};
variants.lowSpam={...variants.low,spam:true};
variants.capped={...variants.bothExclusive,ceiling:.9};
variants.cappedSpam={...variants.capped,spam:true};
variants.cappedOnly={...variants.capped,spam:true,only:true};
variants.implemented={solo:true};
if(process.argv[2]==='--worker'){
  const sim=require('./sim'),B=global.Balance;
  process.on('message',job=>{
    const v=variants[job.variant], [monster,level,tier,mlvl]=job.scenario;
    if(v.cost!=null)B.magic.costs.sacrifice=B.magic.costs.fury=v.cost;
    if(v.hp!=null)B.magic.sacrifice.hpPct=v.hp;
    if(v.sac!=null)B.magic.sacrifice.mult=v.sac;
    if(v.fury!=null)B.magic.fury.mult=v.fury;
    if(v.exclusive)B.magic.exclusiveBuffs=true;
    const tune={fullSpells:true,economic:true,utility:true,soloPreparation:!!v.solo,prepRetention:v.retention,prepCeiling:v.ceiling,freeSpells:v.solo?undefined:[...B.magic.freePrep,...(v.free||[])],exclusiveBuffs:v.solo?undefined:!!v.exclusive};
    const player=()=>{const p=sim.humanPlayer({onlySpells:v.only?['sacrifice','fury']:null}),choose=p.choose;if(v.spam)p.choose=(S,h,A,locked)=>{if(!h.magic&&!h.tripleNext&&!h.doubleNext){if(A.fury)return{kind:'fury'};if(A.sacrifice&&h.hp>h.max*.35)return{kind:'sacrifice'};}return choose(S,h,A,locked);};return p;};
    let extra,elixirs,boost;
    if(job.equipment!=='normal'){
      const {Tiers,Gear,Medals,Bestiary}=global,g=Tiers.HERO_DMG[tier-1],cut=Math.max(1,Math.round(tier*.045*g));
      extra={power:12+7*cut+Math.round(7*.045*g),defense:15,fury:22,ricochet:3,health:10};
      if(job.equipment==='full'){
        extra=Gear.combine(extra,Medals.bonusStats(Object.keys(Bestiary.MONSTERS).map(s=>({id:Medals.killMedalId(s)})),Bestiary));
        for(const k of Medals.GROUP_ORDER)extra=Gear.combine(extra,Medals.GROUPS[k].bonus);
        elixirs=Object.fromEntries(['power','defense','block','ricochet','fury','health','cunning','stones','swap'].map(k=>[k,tier]));
        boost={strike:1,style:1,daily:1,streak:1,familyPct:5};
      }
    }
    const r=sim.simulate({monster,level,tier,mlvl,faction:job.faction,n:job.n,seedBase:job.seed,gear:()=>global.Gear.randomLoadout(Infinity,sim.rand,tier),player,tune,extra,elixirs,boost});
    process.send({job,r},()=>process.disconnect());
  });
}else{
  const args=Object.fromEntries(process.argv.slice(2).map(s=>s.replace(/^--/,'').split('=')));
  const n=Number(args.n||32),seed=Number(args.seed||1211),workers=Number(args.workers||4);
  if(!Number.isInteger(n)||n<1||!Number.isInteger(seed)||!Number.isInteger(workers)||workers<1||workers>8)throw Error('invalid study arguments');
  const names=args.variants?args.variants.split(','):Object.keys(variants).filter(k=>!variants[k].spam);
  if(names.some(k=>!variants[k]))throw Error('unknown variant');
  const equipment=args.equipment||'normal';if(!['normal','strong','full'].includes(equipment))throw Error('unknown equipment');
  const jobs=names.flatMap(variant=>(equipment==='normal'?scenarios:advanced).flatMap(scenario=>factions.map(faction=>({variant,scenario,faction,n,seed,equipment}))));
  const rows=[];
  async function worker(){while(jobs.length){const job=jobs.shift();const r=await new Promise((resolve,reject)=>{const p=fork(__filename,['--worker']);p.once('message',resolve);p.once('error',reject);p.once('exit',code=>{if(code!==0)reject(Error('worker exit '+code));});p.send(job);});rows.push(r);if(rows.length%20===0)console.error(`${rows.length} cases complete`);}}
  Promise.all(Array.from({length:workers},worker)).then(()=>{for(const variant of names){
    const a=rows.filter(x=>x.job.variant===variant),battles=a.length*n;let wins=0,actions=0,halfHits=0,fullHits=0,totalHits=0,peak=0;const bySpell={};for(const x of a){wins+=x.r.win*n;actions+=x.r.actions*n;halfHits+=x.r.burst.halfHits;fullHits+=x.r.burst.fullHits;totalHits+=x.r.burst.totalHits;peak=Math.max(peak,x.r.burst.maxShare);for(const [k,v]of Object.entries(x.r.bySpell))bySpell[k]=(bySpell[k]||0)+v;}
    const prep=Object.fromEntries(['prepHits','prepHalf','prepFull'].map(k=>[k,a.reduce((s,x)=>s+x.r.burst[k],0)]));prep.prepMax=Math.max(...a.map(x=>x.r.burst.prepMax));
    console.log(JSON.stringify({variant,equipment,battles,wins,actions:actions/battles,halfHits,fullHits,totalHits,peak,prep,bySpell,high:a.filter(x=>x.job.scenario[1]>=81).reduce((s,x)=>s+x.r.win*n,0)}));
  }}).catch(e=>{console.error(e);process.exitCode=1;});
}
