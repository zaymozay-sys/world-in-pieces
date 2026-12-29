'use strict';
const {duel}=require('./battle-lab.cjs');
const {hero,rules,wind,choose}=require('./nation-balance.cjs');
const assert=require('node:assert/strict');
const scenarios=[
 [hero('elf',9),hero('lizard',9),{wind}],
 [hero('human',3),hero('dwarf',3),{choose}],
 [hero('human',7,{spell:'heal'}),hero('human',7,{spell:'strike'}),{}],
 [hero('human',5,{key:'scroll'}),hero('human',5),{}]
];
function batch(fast,count){
 const start=process.cpuUsage(),rows=[];
 for(let i=1;i<=count;i++)for(const [a,b,policy] of scenarios)for(const side of ['left','right']){
   rows.push(duel(a,b,Math.imul(i,2654435761)>>>0,side,fast?{...policy,rules}:policy));
 }
 const {user,system}=process.cpuUsage(start);
 return {rows,ms:(user+system)/1000};
}
batch(false,1);batch(true,1);
const times=[0,0];
for(const order of [[false,true],[true,false]]){
 const [x,y]=order.map(k=>batch(k,3));
 assert.deepEqual(x.rows,y.rows);
 times[+order[0]]+=x.ms;times[+order[1]]+=y.ms;
}
console.log({battlesPerMode:48,clockMs:times[0],offlineMs:times[1],speedup:times[0]/times[1]});
