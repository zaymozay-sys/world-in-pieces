/* Exhaustive economic screen: distinguish purchased-input loops from
   value added by crafting already-owned materials. No game changes. */
const assert=require('node:assert/strict');
require('./sim');
const G=global.Gear,B=global.Bestiary,F=global.Factions,E=global.Elixirs,H=global.Hero;
const Forge=require('../js/forge'),D=require('../js/forge-data'),Market=require('../js/market'),Village=require('../js/village');
const stats={};
function record(kind,tier,faction,id,input,output,extra={}){
  assert(Number.isFinite(input)&&input>0&&Number.isFinite(output)&&output>=0,JSON.stringify({kind,tier,faction,id,input,output}));
  const s=stats[kind]??={n:0,positive:0,maxRatio:0,worst:null,byTier:{}};
  const t=s.byTier[tier]??={n:0,positive:0,maxRatio:0};
  const ratio=output/input;
  s.n++;t.n++;if(output>input){s.positive++;t.positive++;}
  t.maxRatio=Math.max(t.maxRatio,ratio);
  if(ratio>s.maxRatio){s.maxRatio=ratio;s.worst={tier,faction,id,input,output,...extra};}
}
function each(slots,fn,i=0,ch=[]){
  if(i===slots.length)return fn(ch.slice());
  for(let j=0;j<slots[i][2].length;j++){ch.push(j);each(slots,fn,i+1,ch);ch.pop();}
}
const top=Math.max(...Market.PRICE_STEPS),rate=Village.feeRate({hall:5});
const sale=(e)=>{const it=G.item(e);return G.sellValue(Math.round(it.price*G.wearFactor(e)),it.tier);};
const market=(kind,key,e)=>{const p=Math.max(1,Math.round(Market.fairUnit(kind,key,e)*top));return Math.max(0,p-Market.fee(p,rate));};
for(const faction of F.ORDER){
  const shop=p=>Math.round(p*F.perk(faction,'shop')), forge=p=>Math.round(p*F.perk(faction,'forge'));
  for(let t=1;t<=10;t++){
    for(const k of Object.keys(B.RESOURCES)){
      const cost=shop(3*B.resPrice(k,t));
      record('buyResourceSell',t,faction,k,cost,B.resSellPrice(k,t));
      record('buyResourceMarket',t,faction,k,cost,market('res',k+':'+t,null));
    }
    for(const b of G.itemsFor(faction).filter(i=>i.rarity!=='epic')){
      const e=G.makeEntry(b.id,t),cost=shop(G.item(e).price);
      record('buyGearSell',t,faction,b.id,cost,sale(e));
      record('buyGearMarket',t,faction,b.id,cost,market('item',e.uid,e));
    }
    for(const b of G.craftFor(faction,t)){
      const rec=D.craft[b.id]?.[t];if(!rec)continue;
      const e=G.makeEntry(b.id,t);
      each(rec.slots,ch=>{
        const p=Forge.plan({mode:'craft',itemId:b.id,tier:t},ch);assert(p.ok);
        const cost=forge(p.coins)+p.res.reduce((v,r)=>v+r.n*shop(3*B.resPrice(r.kind,r.tier)),0);
        const own=forge(p.coins)+p.res.reduce((v,r)=>v+r.n*B.resSellPrice(r.kind,r.tier),0);
        record('craftPurchasedSell',t,faction,b.id,cost,sale(e),{ch});
        record('craftPurchasedMarket',t,faction,b.id,cost,market('item',e.uid,e),{ch});
        record('craftOwnedSell',t,faction,b.id,own,sale(e),{ch});
        record('craftOwnedMarket',t,faction,b.id,own,market('item',e.uid,e),{ch});
      });
    }
    if(t<10)for(const b of G.ITEMS.filter(i=>!i.faction||i.faction===faction)){
      const rec=D.upgrade[b.id]?.[t];if(!rec)continue;
      const e=G.makeEntry(b.id,t),next={...e,tier:t+1};
      each(rec.slots,ch=>{
        const p=Forge.plan({mode:'upgrade',entry:e},ch);assert(p.ok);
        const cost=forge(p.coins)+p.res.reduce((v,r)=>v+r.n*shop(3*B.resPrice(r.kind,r.tier)),0);
        record('upgradePurchasedSell',t,faction,b.id,cost+sale(e),sale(next),{ch});
        record('upgradePurchasedMarket',t,faction,b.id,cost+market('item',e.uid,e),market('item',e.uid,next),{ch});
      });
    }
    for(const kind of E.ORDER.filter(k=>!E.KINDS[k].noBrew)){
      const pool=Forge.ownList(kind,t);if(!pool.length)continue;
      const costs=pool.map(k=>E.price(t,kind)+E.need(t)*shop(3*B.resPrice(k,t)));
      console.log(JSON.stringify({kind:'elixir',faction,tier:t,elixir:kind,fee:E.price(t,kind),minPurchasedCost:Math.min(...costs),maxPurchasedCost:Math.max(...costs),referenceLoot:Balance.economy.battleLoot[t-1]}));
    }
  }
}
for(const [kind,result] of Object.entries(stats))console.log(JSON.stringify({kind:'economic-screen',scenario:kind,...result}));

/* Resource exchange: exhaustive legal quantities, plus shop-to-exchange-to-sale
   paths across adjacent colours. The 90% nominal rule is tested independently
   of the changing sale multiplier. */
const exchange={checks:0,valid:0,nominalViolations:0,sellValueGains:0,maxSellRatio:0,worst:null,purchasedGains:0,maxPurchasedRatio:0};
for(const k of Object.keys(B.RESOURCES))for(let from=1;from<=10;from++)for(const to of [from-1,from+1]){
  if(to<1||to>10)continue;
  for(let n=1;n<=B.EXCHANGE.maxTake;n++){
    const q=B.exchangeQuote(k,from,to,n);exchange.checks++;
    assert(q);if(!q.ok)continue;exchange.valid++;
    const nominalIn=n*B.resPrice(k,from),nominalOut=q.give*B.resPrice(k,to);
    if(nominalOut*10>nominalIn*9)exchange.nominalViolations++;
    const sellIn=n*B.resSellPrice(k,from),sellOut=q.give*B.resSellPrice(k,to);
    const ratio=sellOut/sellIn;
    if(ratio>1)exchange.sellValueGains++;
    if(ratio>exchange.maxSellRatio){exchange.maxSellRatio=ratio;exchange.worst={k,from,to,n,give:q.give,sellIn,sellOut};}
    for(const faction of F.ORDER){
      const cost=n*Math.round(3*B.resPrice(k,from)*F.perk(faction,'shop'));
      const fair=Market.fairUnit('res',k+':'+to,null)*q.give,price=Math.round(fair*top);
      const out=Math.max(sellOut,price-Market.fee(price,rate));
      if(out>cost)exchange.purchasedGains++;
      exchange.maxPurchasedRatio=Math.max(exchange.maxPurchasedRatio,out/cost);
    }
  }
}
assert.equal(exchange.nominalViolations,0);
console.log(JSON.stringify({kind:'exchange-screen',...exchange}));
/* Brewing with loot from actual resource sources. Compute sale opportunity cost,
   not nominal shop prices; report cost relative to reference victory loot. */
for(let tier=1;tier<=10;tier++)for(const kind of E.ORDER.filter(k=>!E.KINDS[k].noBrew)){
  const available=Forge.ownList(kind,tier).filter(k=>Forge.sourceOf(k,tier));
  if(!available.length){console.log(JSON.stringify({kind:'elixir-source-gap',tier,elixir:kind}));continue;}
  const options=available.map(k=>({resource:k,cost:E.price(tier,kind)+E.need(tier)*B.resSellPrice(k,tier)})).sort((a,b)=>a.cost-b.cost);
  console.log(JSON.stringify({kind:'gathered-elixir',tier,elixir:kind,min:options[0],max:options.at(-1),referenceLoot:Balance.economy.battleLoot[tier-1]}));
}

/* Current-level trade and lifetime repricing of uncoloured stocks.
   Repricing is a separate scenario: requires level progression, not a
   repeatable same-level cycle. */
const Ammo=require('../js/ammo');
const trade={};
function stockCheck(kind,input,out,meta){
  const a=trade[kind]??={n:0,positive:0,maxRatio:0,worst:null};
  assert(Number.isFinite(input)&&input>0&&Number.isFinite(out)&&out>=0);
  a.n++;if(out>input)a.positive++;
  if(out/input>a.maxRatio){a.maxRatio=out/input;a.worst={input,out,...meta};}
}
function stockMarket(kind,key,unit,n){
  const p=Math.max(1,Math.round(Market.fairUnit(kind,key,null,unit)*n*top));
  return p-Market.fee(p,rate);
}
for(const faction of F.ORDER)for(let L=1;L<=100;L++){
  const shop=p=>Math.round(p*F.perk(faction,'shop'));
  const ak=Ammo.forFaction(faction),unit=H.battleConsumablePrice(Ammo.CATALOG[ak].price,L);
  for(const n of [1,5,10,25]){
    const cost=shop(G.bulkPrice(unit,n));
    stockCheck('buyAmmoMarket',cost,stockMarket('ammo',ak,unit,n),{faction,L,n});
    for(const [k,c] of Object.entries(G.CONSUMABLES).filter(([k,c])=>!c.alchemy&&k!=='potion'&&k!=='elixir')){
      const u=H.battleConsumablePrice(c.price,L),inV=shop(G.bulkPrice(u,n));
      stockCheck('buyConsSell',inV,G.sellValue(u)*n,{faction,L,k,n});
      stockCheck('buyConsMarket',inV,stockMarket('cons',k,u,n),{faction,L,k,n});
    }
  }
  for(let t=Math.max(1,H.tierFor(L)-1);t<=10;t++)for(const k of Object.keys(B.RESOURCES)){
    const rp=B.resPrice(k,t),group=Ammo.groupOf(k);
    for(const g of [null,...(group?[group]:[])]){
      const mastery=5,qty=Ammo.brewNeed(g,unit,rp,mastery),n=Ammo.brewOut(g,mastery),fee=Ammo.brewFee(unit),out=stockMarket('ammo',ak,unit,n);
      stockCheck('craftAmmoPurchasedMarket',qty*shop(3*rp)+fee,out,{faction,L,t,k,g,qty,n});
      stockCheck('craftAmmoOwnedMarket',qty*B.resSellPrice(k,t)+fee,out,{faction,L,t,k,g,qty,n});
    }
  }
  if(L<100){
    const u2=H.battleConsumablePrice(Ammo.CATALOG[ak].price,100);
    stockCheck('ammoLevelRepricing',shop(G.bulkPrice(unit,25)),stockMarket('ammo',ak,u2,25),{faction,L,sellLevel:100});
    for(const [k,c] of Object.entries(G.CONSUMABLES).filter(([k,c])=>!c.alchemy&&k!=='potion'&&k!=='elixir')){
      const u=H.battleConsumablePrice(c.price,L),v=H.battleConsumablePrice(c.price,100);
      stockCheck('consLevelRepricing',shop(G.bulkPrice(u,25)),Math.max(G.sellValue(v)*25,stockMarket('cons',k,v,25)),{faction,L,sellLevel:100,k,colored:G.COLORED.includes(k)});
    }
  }
}
for(const [scenario,v] of Object.entries(trade))console.log(JSON.stringify({kind:'stock-screen',scenario,...v}));

/* Compare proposed brewing recipes, without altering duration or production.
   Frequency proxy: mean material yield over distinct ordinary map encounters. */
const {targetsAt}=require('./career');
for(let tier=1;tier<=10;tier++){
  const targets=targetsAt(tier);
  assert(targets.length>0);
  const yieldOf=k=>targets.reduce((s,x)=>s+(B.MONSTERS[x.id].drops||[]).filter(d=>d[0]===k).reduce((a,[,p,lo,hi])=>a+Math.min(1,p/(Balance.gameLength||1))*(lo+hi)/2,0),0)/targets.length;
  const own=Forge.ownList('power',tier).filter(k=>Forge.sourceOf(k,tier));
  const common=Object.keys(B.RESOURCES).filter(k=>Forge.sourceOf(k,tier)&&yieldOf(k)>0).sort((a,b)=>yieldOf(b)-yieldOf(a)||B.resSellPrice(a,tier)-B.resSellPrice(b,tier));
  assert(own.length&&common.length);
  const cheap=own.slice().sort((a,b)=>B.resSellPrice(a,tier)-B.resSellPrice(b,tier))[0];
  const frequent=own.slice().sort((a,b)=>yieldOf(b)-yieldOf(a))[0];
  const fee=E.price(tier,'power'),unit=k=>B.resSellPrice(k,tier),current=fee+2*unit(cheap);
  console.log(JSON.stringify({kind:'power-brew-options',tier,cheap,frequent,common:common[0],current,oneResource:fee+unit(cheap),twoOutput:current/2,twoOutputFrequent:(fee+2*unit(frequent))/2,twoOutputCommon:(fee+2*unit(common[0]))/2,ownYield:yieldOf(frequent),commonYield:yieldOf(common[0])}));
}
