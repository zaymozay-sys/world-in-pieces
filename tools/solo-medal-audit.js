// Measure achievement progress during a modeled normal career, not medal farming.
const assert=require('node:assert/strict');
const {career}=require('./career');
const M=require('../js/medals');
const faction=process.argv[2];
assert(Factions.ORDER.includes(faction));
for(let run=0;run<2;run++){
 const counts={fiveWaves:0,strikeFinish:0,winningSpells:0,drunk:0,wins:0};
 const result=career({faction,seed:29300+run,battles:12000,modern:true,repairMode:'reserve',recoverBroken:true,spellPolicy:'live-default',fullSpells:true,dangerPredict:p=>{const x=Math.max(.0001,Math.min(.9999,p));return 1/(1+Math.exp(-(-.12994+.84962*Math.log(x/(1-x)))));},onBattle:b=>{for(const k of ['fiveWaves','strikeFinish','winningSpells','drunk'])counts[k]+=Number(b[k]||0);counts.wins+=Number(b.won);}});
 const {P,battles}=result;
 const thresholds={fiveWaves:M.STREAK_MILESTONES,strikeFinish:M.STRIKE_MILESTONES,winningSpells:M.SPELL_MILESTONES,drunk:M.DRUNK_MILESTONES};
 const candidate={winningSpells:[100,300,750,1500,3000,6000,10000,15000,22000,30000],drunk:[50,100,200,350,500,750,1000,1500,2000,2500],strikeFinish:[5,15,30,50,75,100,150,200,300,500]};
 const candidateProgress=Object.fromEntries(Object.entries(candidate).map(([k,ms])=>[k,{earned:ms.filter(x=>counts[k]>=x).length,total:ms.length,last:ms.at(-1),projectedBattles:counts[k]?Math.ceil(ms.at(-1)*battles/counts[k]):null}]));
 const progress=Object.fromEntries(Object.entries(thresholds).map(([k,ms])=>[k,{earned:ms.filter(x=>counts[k]>=x).length,total:ms.length,last:ms.at(-1),projectedBattles:counts[k]?Math.ceil(ms.at(-1)*battles/counts[k]):null}]));
 console.log(JSON.stringify({kind:'career-medals',faction,run,level:P.level,battles,counts,progress,candidateProgress}));
}
