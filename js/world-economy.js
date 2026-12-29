// Read-only, ordinary daytime PvE. No event, item sales or milestone rewards.
const WorldEconomy = (() => {
  const G=typeof Gear!=='undefined'?Gear:require('./items');
  const H=typeof Hero!=='undefined'?Hero:require('./hero');
  const F=typeof Factions!=='undefined'?Factions:require('./factions');
  const B=typeof Bestiary!=='undefined'?Bestiary:require('./bestiary');
  const foes=['wolf','bandit','boar','wolf','troll','golem','skeleton','orc','troll','golem'];
  function forecast(level,faction,gear,need) {
    const tier=H.tierFor(level), foe=foes[tier-1];
    const reward=Math.round(Math.round(B.coinsAt(foe,tier,level))*F.perk(faction,'coins'));
    const unit=H.battleConsumablePrice(G.CONSUMABLES.scroll.price,level);
    const scroll=Math.round(G.bulkPrice(unit,1)*F.perk(faction,'shop'));
    let repair=0;
    for(const slot of G.SLOTS){
      const e=gear[slot];
      if(!e || G.WEAR_SLOTS_SKIP.includes(slot))continue;
      const max=G.durOf(e).max;
      const cost=G.repairCost({...e,dur:max-1},1);
      if(cost>0)repair+=Math.max(1,Math.round(cost*F.perk(faction,'forge')));
    }
    function scenario(percent,scrollsPerFive){
      const net=(reward*percent-repair*(100-percent)-20*scrollsPerFive*scroll)/100;
      return {net,battles:need<=0?0:net>0?Math.ceil(need/net):null};
    }
    return {foe,reward,repair,scroll,perfect:scenario(100,0),regular:scenario(80,0),
      occasional:scenario(80,1),frequent:scenario(80,5),hard:scenario(60,0)};
  }
  function compare(entry,plan,level,faction,have,sale,markup) {
    const it=G.item(entry);
    if(!it || !plan || plan.ok===false || it.tier>=10)return null;
    const shop=n=>Math.round(n*F.perk(faction,'shop'));
    const needs=new Map();
    for(const r of plan.res){
      const key=r.kind+':'+r.tier;
      const row=needs.get(key)||{...r,n:0};
      row.n+=r.n;
      needs.set(key,row);
    }
    let missing=0,available=true;
    for(const r of needs.values()){
      const n=Math.max(0,r.n-have(r.kind,r.tier));
      if(!n)continue;
      if(r.tier>H.tierFor(level)||!B.RESOURCES[r.kind])available=false;
      else missing+=n*shop(B.resPrice(r.kind,r.tier)*markup);
    }
    const tier=it.tier+1;
    const listed=it.rarity!=='epic' && G.itemsFor(faction).some(i=>i.id===it.id);
    const price=listed && H.shopGearTier(level)>=tier?shop(G.item({id:it.id,tier}).price):null;
    return {fee:plan.coins,missing:available?missing:null,upgrade:available?plan.coins+missing:null,
      price,sale,replace:price===null?null:price-(sale??0)};
  }
  return {forecast,compare};
})();
if(typeof module!=='undefined' && module.exports)module.exports=WorldEconomy;
