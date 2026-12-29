const assert=require('node:assert/strict');
const E=require('../js/world-economy'),G=require('../js/items'),B=require('../js/bestiary');
const X=require('../js/hexmap'),F=require('../js/factions'),H=require('../js/hero');
for(const faction of ['human','elf','dwarf','lizard'])for(let level=1;level<=100;level++){
  const tier=H.tierFor(level);
  const gear={head:{id:'guard-head',tier,dur:1},bag:{id:'bag-satchel',tier}};
  const snapshot=JSON.stringify(gear);
  const p=E.forecast(level,faction,gear,500);
  const range=X.SPAWN[p.foe].tiers;
  assert.ok(tier>=range[0]&&tier<=range.at(-1));
  const loot=B.rollDrops(p.foe,tier,()=>.5,faction,tier,1,level);
  assert.equal(p.reward,Math.round(loot.coins*F.perk(faction,'coins')));
  assert.equal(p.repair,Math.max(1,Math.round(G.repairCost(gear.head,1)*F.perk(faction,'forge'))));
  assert.equal(JSON.stringify(gear),snapshot);
  assert.equal(p.regular.net,(p.reward*4-p.repair)/5);
  assert.equal(p.occasional.net,(p.reward*4-p.repair-p.scroll)/5);
  assert.ok(p.hard.net<=p.regular.net && p.regular.net<=p.perfect.net);
  for(const s of [p.perfect,p.regular,p.occasional,p.frequent,p.hard]){
    assert.equal(s.battles,s.net<=0?null:Math.ceil(500/s.net));
  }
}
assert.equal(E.forecast(1,'human',{},0).frequent.battles,0);
assert.equal(E.forecast(1,'human',{},100).frequent.battles,null);
console.log('Economy OK');
