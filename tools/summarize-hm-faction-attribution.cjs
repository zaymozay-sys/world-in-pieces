'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const F=['human','dwarf','elf','lizard'],G=['none','common'],P=['greedy','aware'],D=['none','all',...F];
function find(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{const p=path.join(dir,e.name);return e.isDirectory()?find(p):e.name==='hm-faction-attribution.json'?[p]:[];});}
const dir=process.argv[2],smoke=process.argv[3]==='--smoke';assert.ok(dir&&(!process.argv[3]||smoke),'Usage: node tools/summarize-hm-faction-attribution.cjs ARTIFACT_DIRECTORY [--smoke]');
const levels=smoke?[1,50,51,100]:Array.from({length:100},(_,i)=>i+1);
const data=new Map();
for(const file of find(dir)){
 const r=JSON.parse(fs.readFileSync(file,'utf8'));
 assert.ok(G.includes(r.gearMode)&&D.includes(r.disabled));assert.equal(r.profile,'progress');assert.equal(r.smoke,smoke);assert.deepEqual(r.studyLevels,levels);assert.equal(r.battles,levels.length*24);assert.equal(r.completed+r.capped,r.battles);assert.equal(r.outcomes.length,r.battles);assert.equal(new Set(r.outcomes.map(o=>o.id)).size,r.battles);assert.ok(!data.has(r.scenario),'Duplicate '+r.scenario);
 data.set(r.scenario,r);
}
assert.equal(data.size,G.length*D.length,'Incomplete matrix');
const fixed=n=>n.toFixed(2),rows=[];
function matched(base,variant,faction,policy){
 const alt=new Map(variant.outcomes.map(o=>[o.id,o]));let n=0,w0=0,w1=0,down=0,up=0,c0=0,c1=0;
 for(const x of base.outcomes){
  const y=alt.get(x.id);assert.ok(y,'Missing paired battle '+x.id);
  for(const k of ['seed','level','left','right','policy','first'])assert.equal(y[k],x[k],'Mismatch '+k+' '+x.id);
  if(x.policy!==policy||![x.left,x.right].includes(faction))continue;
  n++;const a=x.winner===faction,b=y.winner===faction;w0+=a;w1+=b;down+=a&&!b;up+=!a&&b;c0+=x.winner==='capped';c1+=y.winner==='capped';
 }
 assert.equal(n,levels.length*6);
 return {n,baselineWins:w0,variantWins:w1,baselinePct:100*w0/n,variantPct:100*w1/n,upliftPp:100*(w0-w1)/n,winToNonwin:down,nonwinToWin:up,baselineCapped:c0,variantCapped:c1};
}
for(const gear of G){
 const base=data.get('none-'+gear),all=data.get('all-'+gear);
 for(const policy of P)for(const faction of F){
  const own=data.get(faction+'-'+gear);
  assert.equal(own.totals[policy][faction].abilities,0);
  for(const f of F)assert.equal(all.totals[policy][f].abilities,0);
  rows.push({gear,policy,faction,allSuppressed:matched(base,all,faction,policy),ownSuppressed:matched(base,own,faction,policy),effects:base.totals[policy][faction]});
 }
}
const report={smoke,battles:[...data.values()].reduce((n,r)=>n+r.battles,0),completed:[...data.values()].reduce((n,r)=>n+r.completed,0),capped:[...data.values()].reduce((n,r)=>n+r.capped,0),rows};
const md=['# HM faction attribution (QA, not release balance)','',
(smoke?'Smoke matrix only — four levels (1, 50, 51, 100). ':'Full 100-level matrix. ')+'Paired deterministic simulations: '+report.battles+' battles; '+report.completed+' completed; '+report.capped+' capped. Same equipment for all four factions in common-gear scenarios. Positive uplift means the faction won more often with its active available. Not human win rates; the existing simulated spell outcome policy can use deterministic future RNG.','',
'| Gear | Policy | Faction | All live | No actives | Own active disabled | Own uplift (pp) | Win→nonwin | Nonwin→win |',
'|---|---|---|---:|---:|---:|---:|---:|---:|',
...rows.map(r=>'| '+[r.gear,r.policy,r.faction,fixed(r.ownSuppressed.baselinePct)+'%',fixed(r.allSuppressed.variantPct)+'%',fixed(r.ownSuppressed.variantPct)+'%',fixed(r.ownSuppressed.upliftPp),r.ownSuppressed.winToNonwin,r.ownSuppressed.nonwinToWin].join(' | ')+' |'),'',
'See the JSON artifact for per-policy effect counters and individual scenario artifacts for levels, match outcomes, gear, and caps. No automatic balance recommendation or rule change.'].join('\n')+'\n';
fs.writeFileSync('hm-faction-attribution-summary.json',JSON.stringify(report,null,2));fs.writeFileSync('hm-faction-attribution-summary.md',md);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);console.log(md);
