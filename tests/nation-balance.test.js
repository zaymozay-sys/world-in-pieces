const assert=require('node:assert/strict'),fs=require('node:fs');
const {hero,rules,wind,choose}=require('../tools/nation-balance.cjs');
const {duel}=require('../tools/battle-lab.cjs');
const {nativeGear:G,nativeFactions:F}=require('../tools/hm-authoritative-card.cjs');
const src=fs.readFileSync('ops/hm005/admin.js','utf8');
const data=JSON.parse(src.match(/^const nationsData=(.*);$/m)[1]);
assert.equal(data.length,10);
for(const [i,t] of data.entries()){
 assert.equal(t.t,i+1);
 assert.equal(t.level,10*i+5);
 assert.ok(t.repair>0&&t.scroll>0&&t.cost>0);
 for(const f of F.ORDER){
   const c=hero(f,t.t).card;
   assert.equal(c.tier,t.t);
   assert.equal(G.equipped(c.gear).length,7);
   assert.equal(G.equipped(c.gear).reduce((s,x)=>s+x.price,0),t.cost);
 }
 assert.equal(t.rows.length,22);
 for(const r of t.rows){
   assert.equal(r.scores.length,8);
   assert.ok(r.scores.every(s=>[0,1,2].includes(s)));
   assert.ok(r.limits>=0&&r.limits<=16-r.scores.reduce((x,y)=>x+y));
 }
 for(const k of ['base','long']){
   const pairs=t.rows.filter(r=>r.group===k).map(r=>r.label.join('-'));
   assert.equal(new Set(pairs).size,6);
 }
 assert.equal(t.rows.at(-1).used,16);
 assert.equal(t.rows.at(-2).used,0);
}
const a=hero('elf',9),b=hero('lizard',9);
const seed=Math.imul(901,2654435761)>>>0;
for(const opts of [{},{wind},{choose}]){
 const results=['left','right'].map(start=>{
   const r=duel(a,b,seed,start,opts);
   assert.deepEqual(duel(a,b,seed,start,{...opts,rules}),r);
   return Number(r.winner==='left');
 });
 const row=data[8].rows.find(r=>opts.wind?r.group==='isolate'&&r.label.startsWith('Прицельный'):r.group===(opts.choose?'long':'base')&&r.label[0]==='elf');
 assert.equal(row.scores[0],results[0]+results[1]);
}
console.log('Nation balance OK');
