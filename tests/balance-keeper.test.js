const assert=require('node:assert/strict'),fs=require('node:fs');
const {generate,compare}=require('../tools/balance-keeper');
const rows=compare([1,2,4].map(value=>({cost:100,value,name:String(value)})),0);
assert.deepEqual(rows.map(r=>r[5]),['Дорого','—','Дёшево']);
assert.equal(rows[0][6],'4');
assert.equal(rows[1][4],null);
const report=generate();
const stored=JSON.parse(fs.readFileSync('ops/hm005/admin.js','utf8').match(/^const keeperData=(.*);$/m)[1]);
assert.deepEqual(report,stored);
assert.equal(report.length,4);
for(const {tiers,runs} of report){
 assert.equal(tiers.length,10);
 assert.equal(runs.length,3);
 for(const {items,sets} of tiers){
   assert.ok(items.length>sets.length&&sets.length>1);
   for(const r of [...items,...sets])assert.ok(r[1]>0&&r[2]>=0&&r[4]>0);
 }
 for(const {avg,stages,wait} of runs){
   assert.ok(avg.every(Number.isFinite)&&wait>=0);
   assert.equal(avg[5]+avg[6],10);
   assert.equal(avg[0],runs[0].avg[0]);
   assert.equal(stages.at(-1)[0],99);
   assert.ok(stages.every(([,b,s])=>b>0&&s>=0&&s<=100));
 }
 assert.equal(runs[1].avg[3],0);
 assert.ok(runs[2].avg[3]>0);
}
console.log('Keeper OK');
