const assert=require('node:assert/strict'),fs=require('node:fs');
const {experiment,series,write}=require('../tools/balance-trials.cjs');
const {hero,rules}=require('../tools/nation-balance.cjs');
const {spells}=require('../tools/battle-lab.cjs');
const a=hero('elf',9),b=hero('lizard',9);
assert.deepEqual(series(a,b,[339]),series(a,b,[339],experiment()));
function poison(policy,charge){
 const s=policy.rules.createBattle({left:b.card,right:a.card,seed:339,first:'left'});
 s.fighters.left.charge=charge;
 return policy.rules.factionAbility(s,{side:'left',revision:0});
}
const changed=experiment({poison:.7,venom:21,wind:9});
assert.equal(changed.threshold(a.card),9);
assert.equal(changed.threshold(b.card),21);
assert.equal(poison(changed,15).reason,'insufficient-charge');
const original=poison({rules},15);
assert.ok(original.ok);
assert.ok(poison(changed,21).state.fighters.right.poison.dmg<original.state.fighters.right.poison.dmg);
assert.deepEqual(poison({rules},15),original);
const src=fs.readFileSync('ops/hm005/admin.js','utf8');
const data=JSON.parse(src.match(/^const trialData=(.*);$/m)[1]);
write(data,true);
for(const v of data.league){assert.equal(v.rows.length,6);for(const r of v.rows)assert.equal(r.wins+r.loss+r.limits,24);}
const {magic,nations,prices,novice}=data;
assert.equal(new Set(magic.map(r=>[r.a,r.b].sort().join('/'))).size,78);
for(const s of Object.values(spells))assert.equal(magic.filter(r=>[r.a,r.b].includes(s)).length,12);
for(const r of [...magic,...nations.flatMap(x=>x.rows),...novice]){
 assert.equal(r.wins+r.loss+r.limits,16);
 assert.ok(r.actions>0&&r.heal>=0&&r.over>=0);
}
const prior=JSON.parse(src.match(/^const nationsData=(.*);$/m)[1]);
for(const [i,t] of [2,5,9].entries()){
 const pair=prior[t-1].rows.find(r=>r.group==='base'&&r.label[0]==='elf');
 assert.equal(nations[0].rows[i].wins,pair.scores.reduce((a,b)=>a+b));
}
for(const p of prices){
 assert.equal(p.costs.length,3);
 for(const c of p.costs)assert.deepEqual(c.values,c.values.slice().sort((a,b)=>b-a));
}
for(const r of novice){
 assert.ok(r.over>=r.limits);
 if(!r.spell)assert.equal(r.heal,0);
}
console.log('Trial isolation and report OK');
