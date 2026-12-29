'use strict';
const assert=require('node:assert/strict');
const v=require('../ops/hm005/hm-spark-vault.cjs');
assert.deepEqual(require('../tools/spark-model.cjs')(),require('../ops/hm005/spark-model.json'));
const levels=v.scenarios();
assert.equal(levels.length,400);
for(const r of levels){
 assert.ok(r.proposed<=5*r.reward&&10*r.proposed<=r.cost);
 assert.ok(r.extraScrolls>=0&&Number.isSafeInteger(r.current));
 if(r.free!=null)assert.ok(r.paid<=r.limited&&r.limited<=r.free);
}
const x={users:1000,conversion:2,average:100,costs:900,tax:6,fees:3,refunds:1};
assert.deepEqual(v.forecast(x),{gross:2000,payers:20,profit:900,target:10,required:1,arpu:2});
assert.equal(v.forecast({...x,average:0}).target,null);
assert.throws(()=>v.forecast({...x,fees:100}));
assert.throws(()=>v.forecast({...x,costs:-1}));
const end=30*86400000,rows=[{id:1,sku:'beacon',valid_until:new Date(end)}];
assert.equal(v.entitlement('claim',end,rows).delta,300000);
assert.throws(()=>v.entitlement('beacon',end,rows));
rows.unshift({id:2,sku:'claim',delta:300000});
assert.equal(v.entitlement('beacon',end,rows).until.getTime(),end*2);
assert.throws(()=>v.entitlement('claim',end,rows));
for(const sku of ['pack','beacon']){
 const p=v.paymentPlan(sku,'ЮKassa · СБП');
 assert.equal(p.mode,'disabled');
 assert.equal(p.receipt.amountMinor,p.amountMinor);
}
assert.throws(()=>v.paymentPlan('frame','ЮKassa · СБП'));
