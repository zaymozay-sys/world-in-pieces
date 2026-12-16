'use strict';
const assert=require('node:assert/strict'),T=require('../js/tactical-qa.js');
let prev=null;
for(let level=1;level<=100;level++){
 const p=T.progression(level,true),f=T.progression(level,false);
 assert.equal(f,T.flat);assert.equal(p.vowReduce,.6);assert.equal(p.vowCap,.2);assert.equal(p.runeCap,.35);assert.equal(p.runePower,1);
 if(prev){assert.ok(p.vowCounterMult>=prev.vowCounterMult);assert.ok(p.vowCounterCap>=prev.vowCounterCap);assert.ok(p.runeResonance>=prev.runeResonance);assert.ok(p.windMinBonus<=prev.windMinBonus);if((level-1)%10!==0)assert.deepEqual(p,prev);}
 assert.equal(p.windMinBonus,level<51?3:2);
 let v=T.armVow(null,1000,p);for(let i=0;i<10;i++)v=T.guardVow(v,100,p).vow;
 assert.equal(v.bank,200);assert.equal(T.strikeVow(v,100).bonus,Math.min(Math.floor(1000*p.vowCounterCap),Math.floor(200*p.vowCounterMult)));
 const b=Array.from({length:36},(_,id)=>({id,type:3,value:1})),marked=T.runeSeal(b,[0,1],'left',100,1000,p),bon=Array(36).fill(0);bon[0]=bon[1]=1;
 const wave=T.runeWave(marked,bon,'left');assert.ok(wave.resonated);assert.equal(wave.bonus,Math.min(350,Math.floor(100*p.runeResonance)));
 prev=p;
}
assert.deepEqual(T.progression(100,true),T.flat);
for(const l of [0,101,NaN,1.5])assert.throws(()=>T.progression(l,true));
console.log('TACTICAL_HM_PROGRESSION 100 levels, monotonic coefficients and caps passed');
