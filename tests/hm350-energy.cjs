'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm');
const source=require('node:fs').readFileSync('js/mapview.js','utf8');
const fn=source.match(/function deferMapFrame\([^]*?\n  }/)[0];
for(const selected of ['normal','meet-eco','hm-economy']){
 const classList={contains:name=>selected===name};
 const defer=vm.runInNewContext('('+fn+')',{document:{body:{classList},documentElement:{classList}}});
 for(const rate of [60,90,120,144]){
  let last=0,draws=0;
  for(let i=0;i<rate;i++){
   const t=1000+i*1000/rate;
   if(!defer(t,last,i/rate)){last=t;draws++}
  }
  if(selected==='normal')assert.equal(draws,rate);
  else assert.ok(draws<=31&&draws>=23);
  assert.equal(defer(last+1,last,1),false);
 }
}
console.log('PASS 60/90/120/144 Hz, normal and both energy modes, last frame');
