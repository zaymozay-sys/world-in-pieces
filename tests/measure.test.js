const assert=require('node:assert/strict');
const V=require('../js/gear-value'),G=require('../js/items');
const {execFileSync}=require('node:child_process');
for(let level=1;level<=100;level++){
  const v=stats=>V.value(stats,level);
  assert.equal(v({}),0);
  assert.equal(v({health:90}),90);
  assert.equal(v({leech:10}),0);
  assert.equal(v({leechPower:10}),0);
  assert.ok(v({leech:10,leechPower:10})>0);
  for(const [k,limit] of Object.entries(G.CAPS))assert.equal(v({[k]:limit}),v({[k]:limit+10}));
  for(const k of Object.keys(G.blankStats())){
    const ref={leech:10,leechPower:10};
    assert.ok(v({...ref,[k]:(ref[k]||0)+1})>v(ref),k);
  }
}
execFileSync(process.execPath,['tools/measure-report.js','--check'],{stdio:'inherit'});
console.log('Measure OK');
