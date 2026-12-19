'use strict';
const {nativeGear:G,nativeHero:H,nativeFactions:F,nativeAmmo:A,coreConfig}=require('../../tools/hm-authoritative-card.cjs');
const {battleProfile}=require('./hm-hero-model.cjs');
const fail=()=>{throw Error('invalid-action')};
function apply(profile,cmd){
 const p=structuredClone(profile),before=battleProfile(p);
 const {kind,value}=cmd;
 if(typeof value!=='string'||!value||value.length>80)fail();
 const entry=p.items.find(e=>e.uid===value);
 const equipped=Object.values(p.loadout).includes(value);
 function spend(base){
  const price=Math.round(base*F.perk(p.faction,'shop'));
  if(!Number.isSafeInteger(price)||price<1||p.coins<price)fail();
  p.coins-=price;
 }
 if(p.pve&&!['move','retreat'].includes(kind))fail();
 switch(kind){
 case 'hunt':case 'retreat':case 'move':case 'accept':case 'claim':
  require('./hm-pve.cjs').act(p,cmd);break;
 case 'buy':{
  const [id,t]=value.split(':'),tier=Number(t);
  if(value!==id+':'+tier||!Number.isInteger(tier)||tier<1||tier>H.shopGearTier(before.level)||
   !G.itemsFor(p.faction).some(x=>x.id===id&&x.rarity!=='epic'))fail();
  spend(G.item({id,tier}).price);
  p.items.push({...G.makeEntry(id,tier),uid:require('node:crypto').randomUUID()});break;
 }
 case 'ammo':{
  if(value!==A.forFaction(p.faction))fail();
  spend(H.battleConsumablePrice(A.CATALOG[value].price,before.level));
  p.ammo[value]=(p.ammo[value]||0)+1;break;
 }
 case 'consumable':{
  if(!Object.hasOwn(G.CONSUMABLES,value)||G.CONSUMABLES[value].alchemy)fail();
  spend(H.battleConsumablePrice(G.CONSUMABLES[value].price,before.level));
  const tier=H.tierFor(before.level);
  const elixir=value==='potion'||value==='elixir';
  const key=elixir?require('../../tools/hm-authoritative-card.cjs').nativeElixirs.key(value==='potion'?'health':'power',tier):
   G.COLORED.includes(value)?G.tierKey(value,tier):value;
  const bag=elixir?p.elixirs.bag:p.backpack;
  bag[key]=(bag[key]||0)+1;break;
 }
 case 'unequip':
  if(!G.SLOTS.includes(value)||!p.loadout[value])fail();
  p.loadout[value]=null;break;
 case 'equip':{
  if(!entry||equipped)fail();
  const slot=G.SLOTS.find(s=>G.canEquip(before.gear,entry,s,p.faction,before.level).ok);
  if(!G.SLOTS.includes(slot)||!G.canEquip(before.gear,entry,slot,p.faction,before.level).ok)fail();
  p.loadout[slot]=value;break;
 }
 case 'favorite':
  if(!entry)fail();
  p.favoriteItems=p.favoriteItems.includes(value)?p.favoriteItems.filter(id=>id!==value):[...p.favoriteItems,value];break;
 case 'sell':{
  if(!entry||equipped||p.favoriteItems.includes(value)||p.equipmentPresets.some(x=>Object.values(x.slots).includes(value)))fail();
  const it=G.item(entry),price=G.sellValue(Math.round(it.price*G.wearFactor(entry)),it.tier);
  if(!Number.isSafeInteger(price)||price<0)fail();
  p.coins+=price;p.items=p.items.filter(e=>e.uid!==value);break;
 }
 case 'repair':{
  if(!entry)fail();
  const d=G.durOf(entry),missing=d.max-d.cur;
  if(!(missing>0))fail();
  const cost=G.repairCost(entry,missing);
  if(!Number.isSafeInteger(cost)||cost<0||cost>p.coins)fail();
  p.coins-=cost;delete entry.dur;break;
 }
 case 'spell':{
  const unlock=coreConfig().balance.spellUnlock;
  if(value!=='lightning'&&(!Object.hasOwn(unlock,value)||unlock[value]>before.level))fail();
  const spells=before.spells;
  if(spells.includes(value))p.spells=spells.filter(x=>x!==value);
  else if(spells.length<H.spellSlots(before.level))p.spells=[...spells,value];
  else fail();
  break;
 }
 default:fail();
 }
 if(!Number.isSafeInteger(p.coins)||p.coins<0)fail();
 try{battleProfile(p)}catch{fail()}
 return p;
}
module.exports={apply};

