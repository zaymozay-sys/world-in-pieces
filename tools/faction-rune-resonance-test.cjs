'use strict';
const assert=require('node:assert/strict');
const R=require('./faction-tactical-rules.cjs');
const E=require('../js/engine.js');
let cases=0;
for(const power of [0,1,3,10,50,100,300,1000])for(const hp of [1,5,10,50,100,500,1000,5000])for(const mult of [2.5,3,4]){
 const cfg={...R.config,runePower:1,runeCap:.35,runeResonance:mult};
 const b=Array.from({length:36},(_,id)=>({id,type:id%4,value:3}));
 const cast=R.runeSeal(b,[3,7],'left',power,hp,cfg);
 const cap=Math.floor(hp*.35);
 if(cap<2){assert.equal(cast,null);continue;}
 assert.ok(cast);assert.equal(b[3].rune,undefined);
 const wave=Array(36).fill(0);wave[3]=10;wave[7]=3;
 const hit=R.runeWave(cast,wave,'left');
 assert.equal(hit.resonated,true);
 assert.equal(hit.bonus,Math.max(cast[3].rune.amount+cast[7].rune.amount,Math.min(cap,Math.floor(power*mult))));
 assert.ok(hit.bonus<=cap);
 assert.equal(R.runeWave(hit.board,wave,'left').bonus,0);
 const one=Array(36).fill(0);one[3]=10;
 const split=R.runeWave(cast,one,'left');
 const later=R.runeWave(split.board,wave,'left');
 assert.equal(split.resonated,false);assert.equal(later.resonated,false);
 assert.ok(split.bonus+later.bonus<=cap);
 const enemy=R.runeWave(cast,one,'right');assert.equal(enemy.bonus,0);
 assert.equal(R.runeWave(enemy.board,wave,'left').resonated,false);
 const blocked=R.runeWave(cast,wave,'left',(_t,i)=>i===3);
 assert.equal(blocked.resonated,false);assert.equal(blocked.bonus,cast[7].rune.amount);
 const single=R.runeSeal(b,[3],'left',power,hp,cfg);
 assert.equal(R.runeWave(single,wave,'left').resonated,false);
 // A rune belongs to its stone, not the old coordinate.
 const moved=R.wind(cast,2,1),moveWave=moved.map(t=>t?.rune?1:0);
 assert.equal(R.runeWave(moved,moveWave,'left').bonus,hit.bonus);
 const expired=R.tickRunes(R.tickRunes(R.tickRunes(cast,'left'),'left'),'left');
 assert.equal(R.runeWave(expired,wave,'left').bonus,0);
 cases++;
}
console.log(JSON.stringify({cases,status:'passed'}));
