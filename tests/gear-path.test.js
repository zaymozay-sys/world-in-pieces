const assert=require('node:assert/strict');
const G=require('../js/items'), H=require('../js/hero'), P=require('../js/gear-path');
const F=require('../js/factions'),Forge=require('../js/forge');
const output=['faction,set,tier,level,recommended,shop,forge,total,recipes,material_units,drops'];
for(const faction of ['human','dwarf','elf','lizard']){
  const shop=G.itemsFor(faction).filter(b=>b.rarity!=='epic');
  const ids=[...new Set(shop.map(b=>b.set).filter(Boolean))];
  for(let level=1;level<=100;level++){
    const {active,next}=P.guide(ids,level);
    assert.ok(active.length&&active.every(id=>P.start(id)<=level));
    assert.ok(next.every(id=>P.start(id)>level));
    if(level<=30){
      assert.equal(active.includes('archer'),level>=9);
      assert.equal(active.includes('wanderer'),level>=5);
    }
    if(level===1){
      const pieces=shop.filter(i=>active.includes(i.set));
      const neutral=shop.filter(i=>!i.set&&!pieces.some(b=>b.type===i.type));
      assert.equal(pieces.length+neutral.length,27);
    }
  }
  const price=n=>Math.round(n*F.perk(faction,'shop'));
  const fee=n=>Math.round(n*F.perk(faction,'forge'));
  const recipe=(itemId,tier)=>{
    const ref={mode:'craft',itemId,tier};
    const plan=Forge.plan(ref,Forge.autopick(ref,()=>0,fee));
    return {...plan,coins:fee(plan.coins)};
  };
  for(const [id,set] of Object.entries(G.SETS)){
    if(set.faction&&set.faction!==faction)continue;
    for(let tier=set.minTier||(G.LOCKED_SETS.has(id)?G.SET_WINDOWS[id][0]:1);tier<=10;tier++){
      const quote=owned=>P.quote(id,tier,faction,owned,price,recipe);
      const q=quote([]);
      assert.equal(q.unknown,0,id);
      assert.equal(q.missing,G.setMaxPieces(id));
      const pieces=shop.filter(b=>b.set===id);
      assert.equal(q.shop,pieces.reduce((n,b)=>n+price(G.item({id:b.id,tier}).price),0));
      if(pieces.length){
        const e={id:pieces[0].id,tier};
        assert.equal(quote([e,e]).shop,q.shop-price(G.item(e).price));
        assert.deepEqual(quote([{...e,tier:tier===1?2:1}]),q);
      }
      assert.equal(quote(G.ITEMS.filter(b=>b.set===id).map(b=>({id:b.id,tier}))).missing,0);
      assert.equal(q.recipes+q.drops+pieces.length,q.missing);
      output.push([faction,id,tier,H.itemLevel(tier),P.start(id),q.shop,q.forge,q.shop+q.forge,q.recipes,q.materials.reduce((n,r)=>n+r.n,0),q.drops].join(','));
    }
  }
}
if(process.argv.includes('--csv'))console.log(output.join('\n'));
else console.log('Gear path OK',output.length-1);
