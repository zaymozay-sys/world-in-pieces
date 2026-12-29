const fs=require('node:fs'),assert=require('node:assert/strict');
const {jsScore,search,card,duel}=require('../tools/arena-masters.cjs');
const {rules}=require('../tools/nation-balance.cjs');
const data=JSON.parse(fs.readFileSync('ops/hm005/admin.js','utf8').match(/^const mastersData=(.*);$/m)[1]);
assert.equal(data.length,26);
for(const r of data){
 assert.equal(r.wins+r.loss+r.limits,8);
 assert.ok(r.cost>0&&r.casts>0&&r.actions<=3200);
}
for(const t of [2,5,9]){
 const a=card('human',t,['heal','lightning'],true),b=card('elf',t,['heal','lightning'],true);
 assert.ok(a.spells.includes('lightning')&&a.spells.includes('heal'));
 assert.equal(a.bag.scroll,1);
 const s=rules.createBattle({left:a,right:b,seed:340,first:'left'}),before=structuredClone(s);
 const move=search(s,jsScore);
 assert.ok(rules.legalMoves(s).some(m=>m.a===move.a&&m.b===move.b));
 assert.deepEqual(s,before);
}
const h=card('elf',5,['mirror','heal'],true);
assert.deepEqual(duel(h,h,340,'left',jsScore),duel(h,h,340,'left',jsScore));
console.log('Masters OK');
