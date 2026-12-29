// Run on the two CSV files produced by measure-sim. Reserve seeds 15..19.
const fs=require('node:fs'), Hero=require('../js/hero');
const pairs=[];
for(const file of process.argv.slice(2)){
  let base;
  for(const row of fs.readFileSync(file,'utf8').trim().split('\n')){
    const [level,seed,key,step,winner,score]=row.split(',');
    if(key==='baseline'){base={seed,score:+score,winner};continue;}
    if(base.seed!==seed || !Number.isFinite(+score))throw Error(row);
    if(!+step)continue;
    const hp=Hero.baseHp(+level);
    const scale=['defense','power','health'].includes(key)?1:hp/100;
    pairs.push({key,test:+seed%100>=15,delta:(+score-base.score)*hp/(+step*scale),win:Number(winner==='left')-Number(base.winner==='left')});
  }
}
for(const test of [false,true]){
  const data=pairs.filter(x=>x.test===test);
  const mean=(a,f)=>a.reduce((s,x)=>s+f(x),0)/a.length;
  const ref=mean(data.filter(x=>x.key==='health'),x=>x.delta);
  console.log(test?'holdout':'fit','health slope',ref.toFixed(3));
  for(const k of new Set(data.map(x=>x.key))){
    const a=data.filter(x=>x.key===k);
    console.log(k,a.length,(mean(a,x=>x.delta)/ref).toFixed(2),(100*mean(a,x=>x.win)).toFixed(1));
  }
}
