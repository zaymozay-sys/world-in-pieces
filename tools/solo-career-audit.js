// Independent career trajectories: candidate economy, no UI and no server.
const assert=require('node:assert/strict');
const {career}=require('./career');
const {Hero,Factions}=global;
const faction=process.argv[2],runs=Number(process.argv[3]||2),limit=Number(process.argv[4]||12000);
assert(Factions.ORDER.includes(faction));
const repairMode=process.argv[5]||'immediate';
assert(['immediate','reserve','recover','live-default'].includes(repairMode));
for(let i=0;i<runs;i++){
  const r=career({faction,seed:29300+i,battles:limit,modern:true,repairMode:['recover','live-default'].includes(repairMode)?'reserve':repairMode,recoverBroken:['recover','live-default'].includes(repairMode),spellPolicy:repairMode==='live-default'?'live-default':'nominal',dangerPredict:p=>{const x=Math.max(.0001,Math.min(.9999,p));return 1/(1+Math.exp(-(-.12994+.84962*Math.log(x/(1-x)))));}});
  const {P,perLevel,battles}=r;
  let wins=0;
  for(const [level,v] of Object.entries(perLevel)){
    wins+=v.wins;
    assert(Number.isFinite(v.coins)&&v.coins>=0);
    console.log(JSON.stringify({kind:'career-level',faction,repairMode,run:i,level:Number(level),...v}));
  }
  assert.equal(P.level,Hero.levelOf(P.xp).level);
  assert(Number.isFinite(P.coins)&&P.coins>=0);
  assert(Object.values(P.res).every(n=>Number.isFinite(n)&&n>=0));
  console.log(JSON.stringify({kind:'career-result',faction,repairMode,run:i,level:P.level,battles,wins,coins:P.coins,repairs:P.repairs,repairSpent:P.repairSpent,lostGear:P.lostGear,recoveredGear:P.recoveredGear,brokenBag:P.brokenBag.length,complete:P.level===Hero.MAX_LEVEL}));
}
