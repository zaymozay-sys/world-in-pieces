const assert=require('node:assert/strict');
const Daily=require('../js/daily'),Medals=require('../js/medals'),Hero=require('../js/hero'),Gear=require('../js/items'),Bestiary=require('../js/bestiary');
const Market=require('../js/market');
const Factions=require('../js/factions');
const today=Daily.today();
const p={daily:{date:'2099-12-31',wins:1,questClaimed:true,lottery:true}};
assert.equal(Daily.ensure(p).date,'2099-12-31');
assert(!Daily.canBuyTicket(p));assert(!Daily.canClaimLibrary(p));
const old={last:'2026-12-07',n:12,frz:'2026-12-04'};
assert.deepEqual(Medals.dailyStep(old,'2026-12-06'),old);
assert.deepEqual(Medals.dailyStep(old,'2026-12-07'),old);
assert.equal(Medals.dailyStep(old,'2026-12-08').n,13);
const early={last:'2026-12-01',n:10};
assert.equal(Medals.dailyStep(early,'2026-12-03').n,11);
assert.equal(Medals.dailyStep(Medals.dailyStep(early,'2026-12-03'),'2026-12-05').n,1);
let min=Infinity,max=0,positive=0;
for(let level=1;level<=100;level++)for(const faction of Factions.ORDER){
 const tier=Hero.tierFor(level),price=Hero.consumablePrice(120,level);
 const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
 const res=mean(Bestiary.PRIZE_RESOURCES.map(k=>Math.max(1,Math.round(price*.25/Bestiary.resPrice(k,tier)))*Bestiary.resSellPrice(k,tier)));
 const cons=mean(Object.keys(Gear.CONSUMABLES).map(k=>['potion','elixir'].includes(k)?0:Gear.sellValue(Market.stockReference('cons',Gear.COLORED.includes(k)?Gear.tierKey(k,tier):k,level))));
 const item=t=>mean(Gear.itemsFor(faction).map(i=>Gear.sellValue(Gear.item({id:i.id,tier:t}).price,t)));
 const value=.55*res+.25*Math.round(price*.35)+.12*cons+.06*item(tier)+.02*(item(Math.min(10,tier+1))+Math.round(price*2));
 const ratio=value/price;assert(Number.isFinite(ratio));min=Math.min(min,ratio);max=Math.max(max,ratio);if(ratio>1)positive++;
 console.log(JSON.stringify({kind:'lottery-liquidation',level,faction,price,value,ratio,elixirsExcluded:true}));
}
console.log('Daily: backward date guards, consecutive wins, freeze and 400 lottery resale estimates OK',JSON.stringify({min,max,positive}));
