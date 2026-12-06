/* Compare probability models on independent ordinary-map and career samples. */
const {fork}=require('child_process');
const factions=['human','dwarf','elf','lizard'];
const levels=[1,10,21,30,41,50,61,70,81,90,100];
if(process.argv[2]==='--worker'){
  const sim=require('./sim');
  const {career,targetsAt}=require('./career');
  const {Hero,Gear,Bestiary,Combat}=global;
  const row=(p,y,level,ai)=>({p,y:Number(y),level,bag:Combat.enemyBag(ai)});
  process.on('message',job=>{
    const rows=[];
    if(job.source==='career')career({faction:job.faction,seed:job.seed,battles:job.battles,onBattle:r=>rows.push(row(r.raw,r.won,r.level,r.ai))});
    else {
      let serial=0;
      for(const level of levels){const t=Hero.tierFor(level),targets=[t-1,t,t+1].flatMap(x=>targetsAt(x));
        for(const equipment of ['previous','current'])for(let k=0;k<job.n;k++){
          sim.seed((job.seed+Math.imul(++serial,2654435761))>>>0);
          const target=targets[Math.floor(sim.rand()*targets.length)],gt=equipment==='current'?t:Math.max(1,t-1);
          const gear=Gear.randomLoadout(Infinity,sim.rand,gt),h=sim.makeHero({faction:job.faction,level,gear});
          const sc=Bestiary.scaledAt(target.id,target.mlvl,1,level),p=Combat.winChance(h,{max:sc.hp,dmg:sc.dmg,stats:sc.stats,ai:sc.ai},target.id);
          const m=sim.makeMonster(target.id,target.t,{level,mlvl:target.mlvl});
          rows.push(row(p,sim.Battle(h,m,sim.humanPlayer()).run().winner==='left',level,sc.ai));
        }
      }
    }
    process.send({job,rows},()=>process.disconnect());
  });
}else{
  const args=Object.fromEntries(process.argv.slice(2).map(s=>s.replace(/^--/,'').split('=')));
  const n=Number(args.n||32),battles=Number(args.battles||1000),workers=Number(args.workers||4);
  if(![n,battles,workers].every(x=>Number.isInteger(x)&&x>0)||workers>8)throw Error('invalid audit arguments');
  const jobs=['train','test'].flatMap((split,i)=>['map','career'].flatMap(source=>factions.map((faction,j)=>({split,source,faction,n,battles,seed:(i?810001:450001)+j*711+(source==='career'?91:0)}))));
  const all=[];
  const sigmoid=z=>1/(1+Math.exp(-z)),logit=p=>Math.log(Math.max(.0001,p)/Math.max(.0001,1-p));
  const features=(r,kind)=>{const x=[1,logit(r.p)];if(kind.includes('bag'))x.push((r.bag.potion||0)/2,r.bag.elixir||0,r.bag.scroll||0,r.bag.dust||0);if(kind.includes('level'))x.push((r.level-1)/99);return x;};
  const pred=(w,kind)=>r=>sigmoid(features(r,kind).reduce((s,v,i)=>s+v*w[i],0));
  function fit(rows,kind){const x=rows.map(r=>features(r,kind)),w=x[0].map((_,i)=>i===1?1:0);for(let step=0;step<1600;step++){const g=w.map(()=>0);for(let j=0;j<rows.length;j++){const e=sigmoid(x[j].reduce((s,v,i)=>s+v*w[i],0))-rows[j].y;for(let i=0;i<w.length;i++)g[i]+=e*x[j][i];}for(let i=0;i<w.length;i++)w[i]-=.15*(g[i]/rows.length+(i>1?.003*w[i]:0));}return w;}
  function metrics(rows,f){let p=0,y=0,brier=0,loss=0;for(const r of rows){const q=f(r);p+=q;y+=r.y;brier+=(q-r.y)**2;loss-=r.y*Math.log(Math.max(q,1e-9))+(1-r.y)*Math.log(Math.max(1-q,1e-9));}return {n:rows.length,p:p/rows.length,y:y/rows.length,brier:brier/rows.length,loss:loss/rows.length};}
  async function worker(){while(jobs.length){const job=jobs.shift();const r=await new Promise((resolve,reject)=>{const p=fork(__filename,['--worker']);p.once('message',resolve);p.once('error',reject);p.once('exit',code=>{if(code!==0)reject(Error('worker exit '+code));});p.send(job);});all.push(...r.rows.map(row=>({...row,source:job.source,split:job.split})));console.error(`${job.split} ${job.source} ${job.faction}: ${r.rows.length}`);}}
  Promise.all(Array.from({length:workers},worker)).then(()=>{
    const train=all.filter(r=>r.split==='train'),test=all.filter(r=>r.split==='test');
    const models=[{name:'original',f:r=>r.p},{name:'previous',f:r=>sigmoid(-.12994+.84962*logit(r.p))},...['global','bag','level','bag+level'].map(name=>{const w=fit(train,name);return{name,w,f:pred(w,name)};})];
    for(const m of models)console.log(JSON.stringify({name:m.name,w:m.w,train:metrics(train,m.f),test:metrics(test,m.f),map:metrics(test.filter(r=>r.source==='map'),m.f),career:metrics(test.filter(r=>r.source==='career'),m.f),mapEasy:metrics(test.filter(r=>r.source==='map'&&r.p>=.55),m.f)}));
  }).catch(e=>{console.error(e);process.exitCode=1;});
}
