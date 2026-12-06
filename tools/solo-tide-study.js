/* Evaluate control over Tide recolouring; never convert obsidian. */
const {fork}=require('child_process');
const factions=['human','dwarf','elf','lizard'];
const scenarios=[['wolf',8,1,4],['bandit',28,3,21],['goblin',58,6,51],['weaver',88,9,81],['troll',81,9,81]];
const variants={random:{},source:{choice:'source'},target:{choice:'target'},both:{choice:'both'},both5:{choice:'both',cost:5},both6:{choice:'both',cost:6}};
variants.bothSpam={...variants.both,spam:true};variants.both5Spam={...variants.both5,spam:true};variants.both6Spam={...variants.both6,spam:true};
variants.bothOptimalSpam={...variants.both,spam:true,optimal:true};
if(process.argv[2]==='--worker'){
  const sim=require('./sim'),B=global.Balance;
  process.on('message',job=>{
    const v=variants[job.variant],[monster,level,tier,mlvl]=job.scenario;if(v.cost)B.magic.costs.tide=v.cost;
    const player=()=>{const p=sim.humanPlayer(),choose=p.choose;if(v.spam)p.choose=(S,h,A,locked)=>{if(A.tide&&!h.magic&&S.typ.some(t=>t>=0&&t<3)){const restricted=Object.fromEntries(Object.keys(A).map(k=>[k,k==='tide'&&A[k]]));const a=choose(S,h,restricted,locked);if(a?.kind==='tide')return a;const present=[0,1,2].filter(t=>S.typ.includes(t));return{kind:'tide',from:present[0],to:[0,1,2].find(t=>t!==present[0])};}return choose(S,h,A,locked);};return p;};
    const r=sim.simulate({monster,level,tier,mlvl,faction:job.faction,n:job.n,seedBase:job.seed,gear:()=>global.Gear.randomLoadout(Infinity,sim.rand,tier),player,tune:{fullSpells:true,economic:true,utility:true,soloPreparation:true,soloSupportCosts:true,tideChoice:v.choice,forceTide:!!v.optimal}});
    process.send({job,r},()=>process.disconnect());
  });
}else{
  const args=Object.fromEntries(process.argv.slice(2).map(s=>s.replace(/^--/,'').split('=')));
  const n=Number(args.n||24),seed=Number(args.seed||6121),workers=Number(args.workers||4);
  if(!Number.isInteger(n)||n<1||!Number.isInteger(seed)||!Number.isInteger(workers)||workers<1||workers>8)throw Error('invalid study arguments');
  const names=args.variants?args.variants.split(','):Object.keys(variants).filter(k=>!variants[k].spam);if(names.some(k=>!variants[k]))throw Error('unknown variant');
  const jobs=names.flatMap(variant=>scenarios.flatMap(scenario=>factions.map(faction=>({variant,scenario,faction,n,seed}))));const rows=[];
  async function worker(){while(jobs.length){const job=jobs.shift();const r=await new Promise((resolve,reject)=>{const p=fork(__filename,['--worker']);p.once('message',resolve);p.once('error',reject);p.once('exit',code=>{if(code!==0)reject(Error('worker exit '+code));});p.send(job);});rows.push(r);if(rows.length%20===0)console.error(`${rows.length} cases complete`);}}
  Promise.all(Array.from({length:workers},worker)).then(()=>{for(const variant of names){const a=rows.filter(x=>x.job.variant===variant),battles=a.length*n;let wins=0,actions=0,halfHits=0,fullHits=0;const bySpell={};for(const x of a){wins+=x.r.win*n;actions+=x.r.actions*n;halfHits+=x.r.burst.halfHits;fullHits+=x.r.burst.fullHits;for(const [k,v]of Object.entries(x.r.bySpell))bySpell[k]=(bySpell[k]||0)+v;}
    console.log(JSON.stringify({variant,battles,wins,actions:actions/battles,halfHits,fullHits,bySpell,high:a.filter(x=>x.job.scenario[1]>=81).reduce((s,x)=>s+x.r.win*n,0)}));}}).catch(e=>{console.error(e);process.exitCode=1;});
}
