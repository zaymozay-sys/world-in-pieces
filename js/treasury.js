// Save-local aggregates, never used to price items or authorize transactions.
const Treasury = (() => {
  const last = new WeakMap();
  const screens = ['shop','forge','market','alchemist','stable','tavern','lighthouse','home'];
  const reasons = ['prices','difficulty','controls','connection','time','other'];
  const day = () => Math.floor((Date.now()+10800000)/86400000);
  function start(d) {
    last.set(d,{coins:d.coins,xp:d.xp});
  }
  function sample(d,screen,levelOf) {
    const prev=last.get(d);
    start(d);
    if(!prev || !Number.isSafeInteger(prev.coins) || !Number.isSafeInteger(d.coins))return;
    const delta=d.coins-prev.coins;
    if(!delta || !Number.isSafeInteger(delta))return;
    const date=day(),level=levelOf(prev.xp||0).level;
    const tag=d.battle?'battle':screens.includes(screen)?screen:'other';
    const rows=Array.isArray(d.treasury)?d.treasury.slice(-512).filter(r=>Array.isArray(r)&&r.length===5&&
      Number.isInteger(r[0])&&r[0]<=date&&date-r[0]<90&&Number.isInteger(r[1])&&r[1]>=1&&r[1]<=100&&
      (screens.includes(r[2])||r[2]==='battle'||r[2]==='other')&&
      r.slice(3).every(v=>Number.isSafeInteger(v)&&v>=0)):[];
    let row=rows.find(r=>r[0]===date&&r[1]===level&&r[2]===tag);
    if(!row){row=[date,level,tag,0,0];rows.push(row);}
    const i=delta>0?3:4;
    if(Number.isSafeInteger(row[i]+Math.abs(delta)))row[i]+=Math.abs(delta);
    d.treasury=rows.slice(-512);
  }
  function feedback(d,reason) {
    if(reason==='')delete d.playBarrier;
    else if(reasons.includes(reason))d.playBarrier=[day(),reason];
    else return false;
    return true;
  }
  return {start,sample,feedback,reasons};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Treasury;
