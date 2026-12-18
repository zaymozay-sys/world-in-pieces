'use strict';
const assert=require('node:assert/strict');
const T=require('../js/tactical-qa.js'),F=require('../js/factions.js');
for(const [id,legacy,tactical] of [['human','banner','vow'],['dwarf','hammer','resonance'],['elf','growth','wind'],['lizard','venom','venom']]){
 const faction=F.get(id);
 assert.equal(F.abilityFor(faction,false).id,legacy);
 assert.equal(F.abilityFor(faction).id,tactical);
}
for(const mode of [{main:true},{main:true,coord:true},{main:true,arena:true},{main:true,challenge:true},{main:true,boss:true}]){
 assert.equal(T.offlineEnabled(mode),true);
 for(const blocked of ['pet','live','tutorial'])assert.equal(T.offlineEnabled({...mode,[blocked]:true}),false);
}
assert.equal(T.offlineEnabled({main:false}),false);
for(const level of [1,11,50,51,91,100]){
 const c=T.releaseConfig(level);
 assert.equal(c.vowTurns,5);
 assert.deepEqual({...c,vowTurns:3},T.progression(level,true));
 let vow=T.armVow(null,1000,c);
 for(let i=0;i<4;i++)vow=T.tickVow(vow);
 assert.equal(vow.turns,1);assert.equal(T.tickVow(vow),null);
 assert.equal(c.windMinBonus,level<51?3:2);
}
console.log('Tactical release: solo modes, legacy identity, level rules and five-turn expiry passed');
