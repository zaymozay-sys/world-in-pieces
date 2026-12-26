'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {nativeElixirs:E,nativeGear:G,assembleCard,arenaInventory}=require('../tools/hm-authoritative-card.cjs');
const rules=require('../tools/hm-tactical-offline.cjs').createTacticalHM('progress',true);
const {publicEffects}=require('../tools/hm-authoritative-effects.cjs');
function apply(key){
 const profile={level:45,faction:'elf',gear:{}};
 const inv=arenaInventory({backpack:{[key]:2},elixirs:{bag:{[key]:2}},village:{alchemist:7}},9);
 assert.equal(inv.elixirExtra,6.2);
 const left={...assembleCard(profile),...inv};
 const s=rules.createBattle({left,right:left,seed:123,first:'left',nowMs:10});
 s.fighters.left.hp=1;s.fighters.left.counts.ruby=200;
 const cmd={side:'left',revision:0,key};
 const result=rules.useItem(s,cmd,11);
 assert.ok(result.ok,key+' '+result.reason);
 const f=result.state.fighters.left;
 assert.equal(f.bag[key],1);assert.equal(s.fighters.left.bag[key],2);
 assert.equal(result.state.clock.deadlineMs,s.clock.deadlineMs);
 assert.equal(result.state.turn,'left');
 assert.equal(publicEffects(s,result.state,result.events).events[0].key,key);
 assert.equal(rules.useItem(result.state,{...cmd,revision:1},12).reason,'already-used-this-turn');
 return f;
}
test('Arena uses PvE doses, durations and alchemist bonuses across ten tiers',()=>{
 for(const kind of Object.keys(E.KINDS).filter(k=>k!=='food')){
  for(let tier=1;tier<=10;tier++){
   const f=apply(E.key(kind,tier));
   const active={};
   if(E.drink(active,kind,tier,6.2)){
    assert.equal(f.elx[kind].left,active[kind].left);
    assert.equal(f.elx[kind].pct,active[kind].pct);
    assert.equal(f.elxPct,E.activePct(active));
   }
   if(kind==='health')assert.equal(f.hp,Math.min(f.max,1+Math.round(E.heal(tier)*1.31)));
   if(kind==='stones')assert.equal(f.counts.emerald,Math.round(E.stonesGain(tier)*1.31));
   if(kind==='swap')assert.equal(f.counts.sapphire,E.swapMove(tier,200,0,1.31));
   if(E.KINDS[kind].mode==='instant')assert.equal(f.elxCds[kind],E.cdOf(kind));
  }
 }
});
test('Battle backpack filters forged keys, map rewards and pet food',()=>{
 const inv=arenaInventory({backpack:{luck:1,'scroll@11':5,unknown:1,scroll:-1},elixirs:{bag:{'food:1':5,'power:2':1.5}}},2);
 assert.deepEqual(inv.bag,{});
 for(const kind of Object.keys(G.CONSUMABLES).filter(k=>k!=='luck')){
  apply(kind);
  if(G.COLORED.includes(kind))for(let n=1;n<=10;n++)apply(kind+'@'+n);
 }
});
