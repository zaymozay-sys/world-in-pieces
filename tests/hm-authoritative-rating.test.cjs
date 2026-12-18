'use strict';
const assert=require('node:assert/strict'),{createRatingCandidate}=require('../tools/hm-authoritative-rating.cjs');
const DAY=86400000;
const base={a:'alice',b:'bob',winner:'A',reason:'played',startedAt:0,endedAt:60000,actsA:2,actsB:2,mode:'ranked',source:'authoritative',verifiedA:true,verifiedB:true,flaggedA:false,flaggedB:false};
const ledger=createRatingCandidate(),ev=(id,extra={})=>({...base,id,...extra});
const first=ledger.apply(ev('one'));assert.deepEqual(first,{ok:true,deltaA:16,deltaB:-16,eloA:1016,eloB:984});
assert.deepEqual(ledger.apply(ev('one')),{...first,duplicate:true});assert.equal(ledger.apply(ev('one',{winner:'B'})).reason,'event-conflict');
assert.equal(ledger.apply(ev('two',{a:'bob',b:'alice'})).ok,true);
assert.equal(ledger.apply(ev('three')).ok,true);
assert.equal(ledger.apply(ev('four')).reason,'pair-limit');
assert.equal(ledger.apply(ev('other',{b:'charlie'})).ok,true);
for(const [i,extra] of [{mode:'qa-unrated'},{mode:'friend'},{mode:'tournament'},{source:'legacy-client'},{verifiedA:false},{flaggedB:true},{winner:'draw'},{actsA:0},{actsB:0},{endedAt:60000,startedAt:59000},{reason:'desync'}].entries())assert.equal(ledger.apply(ev('reject-'+i,extra)).ok,false);
assert.equal(ledger.apply(ev('after-day',{startedAt:DAY,endedAt:DAY+60000})).ok,true);
assert.equal(ledger.apply(ev('old')).reason,'out-of-order');
const sim=createRatingCandidate(),players=Array.from({length:100},(_,i)=>'p-'+i);
let accepted=0,rejected=0,seed=23981;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
for(let i=0;i<10000;i++){
 const a=players[rand()%100],b=players[rand()%100];if(a===b){rejected++;continue;}
 const event=ev('sim-'+i,{a,b,winner:rand()%7<4?'A':'B',startedAt:i*60000,endedAt:(i+1)*60000});
 const result=sim.apply(event);if(result.ok){accepted++;assert.equal(result.deltaA+result.deltaB,0);assert.ok(Math.abs(result.deltaA)<=32);assert.deepEqual(sim.apply(event),{...result,duplicate:true});}else rejected++;
}
assert.ok(accepted>1000);assert.equal(players.reduce((s,p)=>s+sim.view(p).elo,0),100000);assert.equal(players.reduce((s,p)=>s+sim.view(p).games,0),accepted*2);
const replay=createRatingCandidate();seed=23981;
for(let i=0;i<10000;i++){const a=players[rand()%100],b=players[rand()%100];if(a===b)continue;replay.apply(ev('sim-'+i,{a,b,winner:rand()%7<4?'A':'B',startedAt:i*60000,endedAt:(i+1)*60000}));}
for(const p of players)assert.deepEqual(replay.view(p),sim.view(p));
console.log('HM_RATING_POLICY_QA '+JSON.stringify({attempts:10000,players:100,accepted,rejected,zeroSum:true,replay:true,duplicateSafe:true,pairCap:true,qaExcluded:true,verifiedProfilesRequired:true,live:false}));
