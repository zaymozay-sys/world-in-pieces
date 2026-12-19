'use strict';
const {nativeGear:G,nativeHero:H,coreConfig}=require('../../tools/hm-authoritative-card.cjs');
const {battleProfile}=require('./hm-hero-model.cjs');
const fail=()=>{throw Error('invalid-action')};
function apply(profile,cmd){
 const p=structuredClone(profile),before=battleProfile(p);
 const {kind,value}=cmd;
 if(typeof value!=='string'||!value||value.length>80)fail();
 const entry=p.items.find(e=>e.uid===value);
 const equipped=Object.values(p.loadout).includes(value);
 switch(kind){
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
