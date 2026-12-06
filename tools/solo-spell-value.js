/* Compare tactical spell availability and marginal value with normal map AI.
   The full-spell baseline matches the current unlockAll test setting. */
const {fork}=require('child_process');
const spells=['lightning','fire','square','transmute','heal','chaos','strike','mirror','sacrifice','fury','tide','temper','pierce'];
const audit=['lightning','transmute','heal','chaos','strike','mirror','sacrifice','fury','tide','temper','pierce'];
const scenarios=[['wolf',8,1,4],['bandit',28,3,21],['goblin',58,6,51],['weaver',88,9,81]];
const factions=['human','dwarf','elf','lizard'];
if(process.argv[2]==='--worker'){
  const sim=require('./sim');
  process.on('message',job=>{
    const [monster,level,tier,mlvl]=job.scenario,eligible={},battlesEligible={};
    const allowed=job.mode==='none'?[]:spells.filter(k=>job.mode!==`without:${k}`);
    const player=()=>{const p=sim.humanPlayer({onlySpells:allowed}),choose=p.choose,seen=new Set();p.choose=(S,h,A,locked)=>{
      for(const k of allowed)if(A[k]){eligible[k]=(eligible[k]||0)+1;if(!seen.has(k)){seen.add(k);battlesEligible[k]=(battlesEligible[k]||0)+1;}}
      return choose(S,h,A,locked);
    };return p;};
    const r=sim.simulate({monster,level,tier,mlvl,faction:job.faction,n:job.n,seedBase:job.seed,gear:()=>global.Gear.randomLoadout(Infinity,sim.rand,tier),player,tune:{fullSpells:true,economic:true,utility:true}});
    process.send({job,r,eligible,battlesEligible},()=>process.disconnect());
  });
}else{
  const args=Object.fromEntries(process.argv.slice(2).map(s=>s.replace(/^--/,'').split('=')));
  const n=Number(args.n||24),seed=Number(args.seed||512),workers=Number(args.workers||4);
  if(!Number.isInteger(n)||n<1||!Number.isInteger(seed)||!Number.isInteger(workers)||workers<1||workers>8)throw Error('invalid audit arguments');
  const modes=['all','none',...audit.map(k=>`without:${k}`)];
  const jobs=modes.flatMap(mode=>scenarios.flatMap(scenario=>factions.map(faction=>({mode,scenario,faction,n,seed}))));
  const rows=[];
  async function worker(){while(jobs.length){const job=jobs.shift();const r=await new Promise((resolve,reject)=>{const p=fork(__filename,['--worker']);p.once('message',resolve);p.once('error',reject);p.once('exit',code=>{if(code!==0)reject(Error('worker exit '+code));});p.send(job);});rows.push(r);if(rows.length%16===0)console.error(`${rows.length} cases complete`);}}
  Promise.all(Array.from({length:workers},worker)).then(()=>{
    for(const mode of modes){const a=rows.filter(x=>x.job.mode===mode),battles=a.reduce((s,x)=>s+x.job.n,0),bySpell={},eligible={},battlesEligible={};let wins=0,actions=0,fullHits=0;
      for(const x of a){wins+=x.r.win*x.job.n;actions+=x.r.actions*x.job.n;fullHits+=x.r.burst.fullHits;for(const key of Object.keys(x.r.bySpell))bySpell[key]=(bySpell[key]||0)+x.r.bySpell[key];for(const key of Object.keys(x.eligible))eligible[key]=(eligible[key]||0)+x.eligible[key];for(const key of Object.keys(x.battlesEligible))battlesEligible[key]=(battlesEligible[key]||0)+x.battlesEligible[key];}
      console.log(JSON.stringify({mode,battles,wins,actions:actions/battles,fullHits,bySpell,eligible,battlesEligible,levels:scenarios.map(s=>({level:s[1],win:a.filter(x=>x.job.scenario[1]===s[1]).reduce((sum,x)=>sum+x.r.win,0)/factions.length}))}));
    }
  }).catch(e=>{console.error(e);process.exitCode=1;});
}
