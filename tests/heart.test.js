const assert=require('node:assert/strict'),h=require('../js/heart');
const m=require('../tools/heart-model.cjs')();
assert.deepEqual(m,require('../ops/hm005/heart-model.json'));
for(const f of Object.values(m)){
 assert.equal(f.levels.length,100);assert.equal(f.runs.length,12);
 for(const l of f.levels)assert.ok(l.prices.every(x=>Number.isFinite(x)&&x>0)&&Number.isFinite(l.net));
}
let s=h.advance(null,20000,8);
h.advance(s,20000,13);
assert.deepEqual(s.days,[20000]);assert.ok(s.badges.includes('Клинок'));
h.advance(s,20010,13);
assert.deepEqual(s.days,[20000,20010]);assert.equal(s.weekStart,13);
assert.equal(h.tasks(s,13)[0][1],0);
assert.equal(h.tasks(s,13)[4][1],5);
