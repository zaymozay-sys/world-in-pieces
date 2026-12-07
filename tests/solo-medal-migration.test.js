const assert=require('node:assert/strict');
const M=require('../js/medals');
const legacy={strike:[5,15,40,100,220,450,850,1500,2500,4000],spell:[100,300,750,1500,3000,6000,12000,25000,50000,100000],drunk:[50,150,400,900,1800,3000,4500,6500,9000,12000]};
const current={strike:M.STRIKE_MILESTONES,spell:M.SPELL_MILESTONES,drunk:M.DRUNK_MILESTONES};
const fields={strike:'strikeKills',spell:'spellWins',drunk:'drunk'};
let cases=0;
for(const [prefix,old] of Object.entries(legacy)){
 const now=current[prefix],field=fields[prefix];
 assert.equal(now.length,old.length);
 for(let i=0;i<old.length;i++)assert(now[i]<=old[i]&&(i===0||now[i]>now[i-1]));
 for(let rank=0;rank<=old.length;rank++){
  const counter=rank?old[rank-1]:0;
  const m={[field]:counter,earned:old.slice(0,rank).map((n,i)=>({id:prefix+':'+n,tier:i+1})),fav:rank?[prefix+':'+old[rank-1]]:[]};
  const expected=now.filter(n=>counter>=n);
  const reward=M.migrateCareerMedals(m,10);
  assert.equal(m[field],counter);
  assert.deepEqual(m.earned.map(e=>e.id),expected.map(n=>prefix+':'+n));
  for(let i=0;i<rank;i++)assert.equal(m.earned[i].tier,i+1);
  if(rank)assert.deepEqual(m.fav,[prefix+':'+now[rank-1]]);
  assert.equal(reward.endure,prefix==='drunk'?expected.slice(rank).filter(n=>M.ENDURE_AT.includes(n)).length:0);
  const snapshot=JSON.stringify(m);
  assert.deepEqual(M.migrateCareerMedals(m,1),{endure:0});
  assert.equal(JSON.stringify(m),snapshot);cases++;
 }
}
for(const [prefix,now] of Object.entries(current)){
 for(const n of now){
  const m={[fields[prefix]]:n,earned:[]};
  M.migrateCareerMedals(m,4);
  assert.equal(m.earned.length,now.indexOf(n)+1);cases++;
 }
}
const completed={earned:legacy.drunk.map(n=>({id:'drunk:'+n,tier:7})),drunk:12000,relics:{elixir:true}};
assert.equal(M.migrateCareerMedals(completed,10).endure,0);
assert(M.groupDone('elixir',completed.earned)&&completed.relics.elixir);
console.log('Career medal migration: '+cases+' rank/threshold cases, favourites, counters, endurance and idempotence OK');
