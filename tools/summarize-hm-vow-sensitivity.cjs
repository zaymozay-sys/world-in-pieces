'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {VARIANTS}=require('./hm-vow-study.cjs');
const root=process.argv[2]||'vow-results',smoke=process.argv.includes('--smoke'),expected=smoke?48:1200;
const gears=['none','common','faction'],policies=['greedy','aware'];const lines=['| Gear | Policy | Variant | Human wins | Delta pp | Gains / losses | Guard / counter per cast |','|---|---|---|---:|---:|---:|---:|'];
const results={},fmt=n=>n.toFixed(2);let total=0,actions=0;
for(const gear of gears){
 const byVariant={};
 for(const v of VARIANTS){
  const name=v+'-'+gear,d=JSON.parse(fs.readFileSync(path.join(root,name,'hm-vow-sensitivity.json'),'utf8'));
  assert.equal(d.variant,v);assert.equal(d.gearMode,gear);assert.equal(d.battles,expected);assert.equal(d.completed,expected);assert.equal(d.capped,0);assert.equal(d.outcomes.length,expected);assert.equal(d.smoke,smoke);
  assert.equal(new Set(d.outcomes.map(o=>o.id)).size,expected);
  total+=d.battles;actions+=d.actions;byVariant[v]=d;
 }
 const base=byVariant.baseline;
 for(const v of VARIANTS){
  const d=byVariant[v],matched=new Map(base.outcomes.map(o=>[o.id,o]));
  assert.deepEqual(d.gearAudit,base.gearAudit,'Gear and raw cards must be unchanged');
  for(const o of d.outcomes){
   const b=matched.get(o.id);assert.ok(b);for(const key of ['seed','level','left','right','policy','first'])assert.equal(o[key],b[key]);
  }
  for(const policy of policies){
   const eligible=d.outcomes.filter(o=>o.policy===policy);assert.equal(eligible.length,expected/2);
   const win=o=>o.winner==='human';
   let count=0,old=0,gain=0,loss=0;
   for(const o of eligible){const w=win(o),was=win(matched.get(o.id));count+=w;old+=was;gain+=w&&!was;loss+=was&&!w;}
   const h=d.totals[policy].human;assert.equal(h.games,eligible.length);assert.equal(h.wins,count);
   const pct=count/eligible.length*100,delta=(count-old)/eligible.length*100;
   lines.push('| '+[gear,policy,v,fmt(pct)+'%',fmt(delta),gain+' / '+loss,fmt(h.vowGuard/Math.max(1,h.abilities))+' / '+fmt(h.vowCounter/Math.max(1,h.abilities))].join(' | ')+' |');
   results[[gear,policy,v].join(':')]={games:eligible.length,wins:count,baseWins:old,pct,delta,gain,loss,human:h,byOpponent:Object.fromEntries(['dwarf','elf','lizard'].map(f=>[f,d.pairs[policy+':human:'+f]]))};
  }
 }
}
const report=['# Paired offline Vow sensitivity',total+' completed battles; '+actions+' actions; no capped battles.','Same board seed, sides, first turn, equipment and bot policy for each variant.',...lines,'Results are simulated fixture outcomes, not live win rates or approval to ship.'].join('\n');
console.log(report);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,report+'\n');
fs.writeFileSync('hm-vow-summary.json',JSON.stringify({total,actions,results},null,2));
