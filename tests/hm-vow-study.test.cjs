'use strict';
const assert=require('node:assert/strict');
const {createVowStudy,VARIANTS}=require('../tools/hm-vow-study.cjs');
const {createTacticalHM}=require('../tools/hm-tactical-offline.cjs');
const {createBattleRules}=require('../tools/hm-authoritative-battle.cjs');
const {coreConfig,assembleCard,nativeGear}=require('../tools/hm-authoritative-card.cjs');
assert.throws(()=>createTacticalHM('duration4'));
assert.throws(()=>createVowStudy('invalid'));
assert.throws(()=>createBattleRules({...coreConfig(),tactical:'progress',ruleId:'hm-tactical-offline-invalid-1',vowStudy:'duration4'}),/offline-study only/);
const normalize=s=>({...s,ruleId:'normalized'});
for(const level of [1,51,100]){
 const left=assembleCard({level,faction:'human',spells:[],gear:nativeGear.emptyLoadout()}),right=assembleCard({level,faction:'dwarf',spells:[],gear:nativeGear.emptyLoadout()});
 function activate(r){
   const s=r.createBattle({left,right,seed:987654,first:'left',nowMs:1000});
   s.fighters.left.charge=15;
   const out=r.factionAbility(s,{side:'left',revision:s.revision},1001);
   assert.ok(out.ok,out.reason);
   return out.state;
 }
 const base=activate(createTacticalHM('progress'));
 for(const v of VARIANTS){
   const state=activate(createVowStudy(v)),vow=state.fighters.left.qaVow,b=base.fighters.left.qaVow;
   assert.equal(vow.turns,v==='duration4'?4:v==='duration5'?5:b.turns);
   assert.equal(vow.cap,b.cap);assert.equal(vow.counterCap,b.counterCap);
   assert.equal(vow.counterMult,v==='counter25'?Math.round((b.counterMult+.25)*1000)/1000:b.counterMult);
   if(v==='baseline')assert.deepEqual(normalize(state),normalize(base));
 }
}
console.log('Vow study isolation and activation verified');
