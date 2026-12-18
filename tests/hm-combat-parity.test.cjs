'use strict';
const assert=require('node:assert/strict'),{assembleCard,coreConfig,nativeCombat:N}=require('../tools/hm-authoritative-card.cjs'),{createCombat}=require('../tools/vendor/hm-core/combat.cjs');
const clone=x=>JSON.parse(JSON.stringify(x)),factions=['human','dwarf','elf','lizard'];
const rng=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const C=createCombat({...coreConfig(),random:()=>{throw Error('Uncontrolled RNG');}});
let hits=0,other=0,masteryDiff=0;
const kinds={};
for(let level=1;level<=100;level++)for(let k=0;k<32;k++){
 const f=assembleCard({level,faction:factions[k%4],gear:{}}),g=assembleCard({level,faction:factions[(k+1)%4],gear:{}});
 for(const x of [f,g]){x.hp=Math.ceil(x.max*.8);x.stats.power+=k%11;x.stats.defense=k%19;x.stats.fury=k%2?35:0;x.stats.block=k%3?25:0;x.stats.ricochet=k%4?20:0;x.stats.venom=k%5?30:0;x.stats.leech=k%6?25:0;x.stats.leechPower=15;}
 if(k%7===0)f.tripleNext=true;if(k%9===0)f.doubleNext=true;if(k%11===0)g.mirrorReady=true;if(k%13===0)g.ward=20;if(k%17===0)g.shield=1;
 const a=clone(f),b=clone(g),c=clone(f),d=clone(g),seed=level*1000+k,amount=1+k*2,raw=k%8===0,mult=1+(k%3)*.5;
 const x=N.hit(a,b,amount,raw,rng(seed),mult),y=C.hit(c,d,amount,raw,rng(seed),mult);
 assert.deepEqual(clone(x),clone(y),'hit '+level+'/'+k);assert.deepEqual(clone(a),clone(c));assert.deepEqual(clone(b),clone(d));hits++;kinds[x.kind]=(kinds[x.kind]||0)+1;
 for(const method of ['power','strikeDamage','armorOf','invalidPenalty']){assert.equal(N[method](f),C[method](f),method);other++;}
 assert.equal(N.rainHeal(f,k+1),C.rainHeal(f,k+1));assert.equal(N.firstMoveChance(f,g),C.firstMoveChance(f,g));other+=2;
 for(const spell of ['lightning','fire','square','transmute','heal','pierce','strike','mirror','tide','sacrifice','temper','fury','chaos']){assert.equal(N.spellCost(f,spell),C.spellCost(f,spell));other++;}
 // Demonstrate known mastery difference, not a failing basic-combat test.
 if(k===0&&level>=51){const target={};N.masteryVenom(target,N.power(f),f.dmg,N.factionMastery(level));const a=clone(target.poison),b=clone(a);N.tickPoison(a);C.tickPoison(b);assert.notDeepEqual(a,b);masteryDiff++;}
}
assert.equal(masteryDiff,50);
console.log('HM_COMBAT_PARITY '+JSON.stringify({hits,other,kinds,masteryDiff,levels:100,raw:true,controlledRng:true}));
