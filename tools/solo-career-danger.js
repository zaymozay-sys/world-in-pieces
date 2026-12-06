/* Compare forecasting and target-choice policies in sequential careers. */
const { fork } = require('child_process');
const calibrate = p => 1/(1+Math.exp(-(-.12994+.84962*Math.log(Math.max(.0001,p)/Math.max(.0001,1-p)))));
const blank=()=>({n:0,wins:0,raw:0,adjusted:0,brierRaw:0,brierAdjusted:0,xp:0});
function add(a,r){const y=Number(r.won),q=calibrate(r.raw);a.n++;a.wins+=y;a.raw+=r.raw;a.adjusted+=q;a.brierRaw+=(r.raw-y)**2;a.brierAdjusted+=(q-y)**2;a.xp+=y*r.xp;}
if(process.argv[2]==='--worker'){
  const {career}=require('./career');
  process.on('message',job=>{
    const a=blank(), tiers={};
    const r=career({faction:job.faction,battles:job.battles,seed:job.seed,dangerPredict:job.mode==='adjusted'?calibrate:p=>p,onBattle:r=>{add(a,r);const t=Math.ceil(r.level/10);add(tiers[t]??=blank(),r);}});
    process.send({job,a,tiers,level:r.P.level,xp:r.P.xp,coins:r.P.coins},()=>process.disconnect());
  });
}else{
  const args=Object.fromEntries(process.argv.slice(2).map(s=>s.replace(/^--/,'').split('=')));
  const battles=Number(args.battles||1000),seed=Number(args.seed||97),workers=Number(args.workers||4);
  if(!Number.isInteger(battles)||battles<1||!Number.isInteger(seed)||!Number.isInteger(workers)||workers<1||workers>8)throw Error('invalid career audit arguments');
  const jobs=['original','adjusted'].flatMap(mode=>['human','dwarf','elf','lizard'].map(faction=>({mode,faction,battles,seed})));
  const results=[];
  async function worker(){while(jobs.length){const job=jobs.shift();const r=await new Promise((resolve,reject)=>{const p=fork(__filename,['--worker']);p.once('message',resolve);p.once('error',reject);p.once('exit',code=>{if(code!==0)reject(Error('worker exit '+code));});p.send(job);});results.push(r);console.log(JSON.stringify(r));}}
  Promise.all(Array.from({length:workers},worker)).then(()=>{for(const mode of ['original','adjusted']){const rs=results.filter(r=>r.job.mode===mode),a=blank();for(const r of rs)for(const k of Object.keys(a))a[k]+=r.a[k];console.log(JSON.stringify({mode,a,levels:rs.map(r=>[r.job.faction,r.level]),xp:rs.reduce((s,r)=>s+r.xp,0)}));}}).catch(e=>{console.error(e);process.exitCode=1;});
}
