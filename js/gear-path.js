// Recommendations only. Transactions still use the normal shop and forge checks.
const GearPath = (() => {
  const G = typeof Gear !== 'undefined' ? Gear : require('./items');
  const H = typeof Hero !== 'undefined' ? Hero : require('./hero');
  const stages = {guard:1,swift:1,wanderer:5,archer:9,berserk:31,mage:31,ancient:35,
    crown:39,grove:39,tracker:51,rune:55,scale:55,moon:71,granite:71};
  function start(id) { return stages[id] ?? H.itemLevel(G.SET_WINDOWS[id][0]); }
  function guide(ids,level) {
    const current=H.tierFor(level);
    const end=Math.min(current,Math.max(...ids.map(id=>G.SET_WINDOWS[id][1])));
    const picks=ids.filter(id=>G.SET_WINDOWS[id][0]<=end && end<=G.SET_WINDOWS[id][1]);
    const active=picks.filter(id=>start(id)<=level);
    const next=ids.filter(id=>start(id)>level).sort((a,b)=>start(a)-start(b));
    return {current,end,picks,active,next:next.filter(id=>start(id)===start(next[0]))};
  }
  function quote(id,tier,faction,owned,price,recipe) {
    const result={shop:0,forge:0,recipes:0,drops:0,missing:0,materials:[],unknown:0};
    const resources=new Map();
    for(const b of G.ITEMS.filter(i=>i.set===id && !(id==='sea' && i.type==='weapon2'))){
      if(owned.some(e=>e.id===b.id && (e.tier||1)===tier))continue;
      result.missing++;
      if(G.LOCKED_SETS.has(id)){result.drops++;continue;}
      if(b.faction && b.faction!==faction){result.unknown++;continue;}
      if(!G.isForgeOnly(b)&&b.rarity!=='epic'){
        result.shop+=price(G.item({id:b.id,tier}).price);
        continue;
      }
      if(!G.craftFor(faction,tier).some(i=>i.id===b.id)){result.unknown++;continue;}
      const plan=recipe(b.id,tier);
      if(!plan?.ok){result.unknown++;continue;}
      result.recipes++;
      result.forge+=plan.coins;
      for(const r of plan.res){
        const key=r.kind+':'+r.tier;
        if(!resources.has(key))resources.set(key,{...r,n:0});
        resources.get(key).n+=r.n;
      }
    }
    result.materials=[...resources.values()];
    return result;
  }
  return {guide,start,quote};
})();
if(typeof module!=='undefined' && module.exports)module.exports=GearPath;
