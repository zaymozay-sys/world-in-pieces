/* Model rarity of closed set pieces; no production changes.
   Actual Captain reward via Bestiary.rollDrops, and candidate Hammer/Bastion
   duplicate behaviour via an independent exact pity/coupon model. */
const assert=require('node:assert/strict');
const sim=require('./sim');
const {Bestiary,Gear,Factions}=global;
const n=10000;
for(const faction of Factions.ORDER){
  for(const tier of [1,8,10]){
    sim.seed(293+tier);
    let sea=0,other=0;
    const pieces=new Set();
    for(let i=0;i<n;i++){
      const d=Bestiary.rollDrops('captain',tier,sim.rand,faction,tier);
      if(!d.item)continue;
      const it=Gear.item(d.item);
      if(it.set==='sea'){sea++;pieces.add(it.id);assert.equal(it.tier,tier);}
      else{other++;assert(!it.faction||it.faction===faction);assert(!Gear.LOCKED_SETS.has(it.set));}
    }
    assert.equal(pieces.size,Gear.ITEMS.filter(it=>it.set==='sea').length);
    console.log(JSON.stringify({kind:'captain',faction,tier,n,sea,other,pieces:pieces.size}));
  }
}
for(const [set,chance,pity,unique=false] of [['bastion',.3,4],['hammer-current',.05,25],['hammer-candidate',.15,8],['hammer-protected',.05,25,true],['hammer-protected-8',.08,18,true]]){
  const parts=Gear.ITEMS.filter(i=>i.set===(set.startsWith('hammer-')?'hammer':set)).length;
  assert.equal(parts,7);
  sim.seed(294);
  const lengths=[];
  for(let i=0;i<n;i++){
    const have=new Set();let turns=0,miss=0;
    while(have.size<parts){
      turns++;miss++;
      if(miss>=pity||sim.rand()<chance){const pool=Array.from({length:parts},(_,j)=>j).filter(j=>!unique||!have.has(j));have.add(pool[Math.floor(sim.rand()*pool.length)]);miss=0;}
      assert(turns<10000);
    }
    lengths.push(turns);
  }
  lengths.sort((a,b)=>a-b);
  console.log(JSON.stringify({kind:'completion-model',set,chance,pity,unique,n,mean:lengths.reduce((a,b)=>a+b,0)/n,median:lengths[Math.floor(n*.5)],p90:lengths[Math.floor(n*.9)],p99:lengths[Math.floor(n*.99)]}));
}
