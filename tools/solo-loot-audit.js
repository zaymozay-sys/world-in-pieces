/* Audit ordinary monster loot using the game's real rollDrops.
   node tools/solo-loot-audit.js [rolls per colour/faction/scenario] */
const assert = require('node:assert/strict');
const sim = require('./sim');
const { targetsAt } = require('./career');
const { Gear, Bestiary, Factions, Balance, Tiers } = global;
const n=Number(process.argv[2]||2500);
assert(Number.isSafeInteger(n)&&n>0);
const weights={common:6,rare:3,epic:1};
const scenarios=[{name:'equal',delta:0,boost:1},{name:'night',delta:0,boost:1.15},{name:'oneBelow',delta:1,boost:1},{name:'twoBelow',delta:2,boost:1}];
for (const [fi,faction] of Factions.ORDER.entries()) {
  const pool=Gear.itemsFor(faction);
  assert(pool.length>0);
  const weight={common:0,rare:0,epic:0};
  const types={};
  for(const it of pool){assert(weights[it.rarity]>0);weight[it.rarity]+=weights[it.rarity];types[it.type]=(types[it.type]||0)+weights[it.rarity];}
  const total=Object.values(weight).reduce((a,b)=>a+b,0);
  console.log(JSON.stringify({kind:'pool',faction,size:pool.length,weight,total,types}));
  const allowed=new Set(pool.map(it=>it.id));
  for(let tier=1;tier<=Tiers.MAX;tier++){
    const targets=targetsAt(tier).filter(x=>!Bestiary.MONSTERS[x.id].setDrop);
    assert(targets.length,'no ordinary map targets '+tier);
    for(const sc of scenarios){
      const heroTier=tier+sc.delta;
      if(heroTier>Tiers.MAX)continue;
      sim.seed((293+Math.imul(1+fi*10+tier,2654435761))>>>0);
      let items=0,coins=0,emptyResources=0,itemWithoutResources=0,lower=0;
      const rarity={common:0,rare:0,epic:0}, resources={}, expectedResources={}, itemTypes={};
      const weak=sc.delta>=2;
      for(let k=0;k<n;k++){
        const target=targets[k%targets.length], m=Bestiary.MONSTERS[target.id];
        const d=Bestiary.rollDrops(target.id,tier,sim.rand,faction,heroTier,sc.boost,target.mlvl);
        assert.equal(d.weak,weak);assert(Number.isFinite(d.coins)&&d.coins>=0);
        coins+=d.coins;
        if(!d.resources.length)emptyResources++;
        if(weak){assert.equal(d.resources.length,0);assert.equal(d.item,null);}
        for(const x of d.resources){const spec=m.drops.find(z=>z[0]===x.kind);assert(spec);assert.equal(x.tier,tier);assert(Number.isInteger(x.n)&&x.n>=spec[2]&&x.n<=spec[3]);resources[x.kind]=(resources[x.kind]||0)+x.n;}
        if(!weak)for(const [key,p,min,max] of m.drops)expectedResources[key]=(expectedResources[key]||0)+p*(min+max)/2/(Balance.gameLength||1);
        if(d.item){items++;if(!d.resources.length)itemWithoutResources++;
          const it=Gear.item(d.item);assert(it&&allowed.has(it.base.id),'disallowed item');
          assert(!it.faction||it.faction===faction);
          assert(it.tier===tier||it.tier===Math.max(1,tier-1));
          if(it.tier<tier)lower++;
          rarity[it.rarity]++;itemTypes[it.type]=(itemTypes[it.type]||0)+1;
        }
      }
      const expectedItemRate=weak?0:Math.min(1,Balance.rewards.itemChance*sc.boost);
      console.log(JSON.stringify({kind:'rolls',faction,tier,heroTier,scenario:sc.name,n,items,expectedItemRate,rarity,lower,coins,emptyResources,itemWithoutResources,resources,expectedResources,itemTypes}));
    }
  }
}
