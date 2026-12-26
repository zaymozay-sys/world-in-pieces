'use strict';
// QA only. Assemble the existing HM live-card formula from native HM modules.
// Input is a server-resolved, already ownership-validated profile, NEVER a client card.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..','js');
const ctx=vm.createContext({_t:s=>s,console});
for(const file of ['tiers','balance','hero','items','factions','stones','runes','elixirs','combat','ammo','village','bestiary','medals']){
 vm.runInContext(fs.readFileSync(path.join(root,file+'.js'),'utf8'),ctx,{filename:file+'.js',timeout:5000});
}
const {Hero,Gear,Factions,Runes,Balance,Combat,Ammo,Elixirs}=vm.runInContext('({Hero,Gear,Factions,Runes,Balance,Combat,Ammo,Elixirs})',ctx);
const clone=x=>JSON.parse(JSON.stringify(x));
const allowed=['lightning','fire','square','transmute','heal','pierce','strike','mirror','tide','sacrifice','temper','fury','chaos'];
function assembleCard(profile){
 if(!profile||!Number.isInteger(profile.level)||profile.level<1||profile.level>Hero.MAX_LEVEL||!Object.hasOwn(Factions.LIST,profile.faction)||!profile.gear||typeof profile.gear!=='object'||Array.isArray(profile.gear))throw Error('Invalid trusted profile');
 const {level,faction}=profile,gear=Gear.emptyLoadout();
 if(Object.keys(profile.gear).some(k=>!Gear.SLOTS.includes(k)))throw Error('Invalid gear slot');
 for(const slot of Gear.SLOTS){const entry=profile.gear[slot];if(entry==null)continue;
  if(typeof entry!=='object'||Array.isArray(entry)||typeof entry.id!=='string'||!Number.isInteger(entry.tier)||entry.tier<1||entry.tier>10||!Gear.item(entry))throw Error('Invalid equipped item data');
  if(entry.plus!==undefined&&(!Number.isInteger(entry.plus)||entry.plus<0||entry.plus>5))throw Error('Invalid temper');
  if(entry.fit!==undefined&&typeof entry.fit!=='boolean')throw Error('Invalid fitting');
  if(entry.dur!==undefined&&(!Number.isInteger(entry.dur)||entry.dur<0||entry.dur>Gear.durOf(entry).max))throw Error('Invalid durability');
  gear[slot]=clone(entry);}
 // Validate the full loadout, not incremental equip that silently drops offhand.
 for(const slot of Gear.SLOTS)if(gear[slot]&&!Gear.canEquip(gear,gear[slot],slot,faction,level).ok)throw Error('Invalid equipped item '+slot);
 const innate=Factions.statsAt(faction,Hero.tierFloat(level));
 const stats=Gear.combine(Gear.combine(Gear.stats(gear),innate),Runes.bonusForGear(gear));
 const base=Hero.baseHp(level),max=base+stats.health;
 const spells=profile.spells??[];
 if(!Array.isArray(spells)||new Set(spells).size!==spells.length||spells.length>Hero.spellSlots(level)||spells.some(k=>!allowed.includes(k)||level<(Balance.spellUnlock[k]||1)))throw Error('Invalid spell loadout');
 return clone({...(typeof profile.name==='string'&&/^[\p{L}\p{N} _-]{1,24}$/u.test(profile.name)&&['m','f'].includes(profile.gender)?{name:profile.name,gender:profile.gender}:{}),level,tier:Hero.tierFor(level),faction,gear,innate,stats,base,max,hp:max,dmg:Hero.dmgMult(level),weaponPerk:Gear.weaponPerk(gear)||null,spells:[...new Set(['strike',...spells])],counts:{ruby:0,sapphire:0,emerald:0,onyx:0},bag:{},buffs:[],charge:0,magic:false,haste:false});
}
// QA explicitly excludes the current browser's unlockAll debug flag.
const coreConfig=()=>clone({balance:{...Balance,unlockAll:false},caps:Gear.CAPS,factions:Factions.LIST});
const {Village,Medals}=vm.runInContext('({Village,Medals})',ctx);
function arenaInventory(d,revision){
 const bag={};
 for(const [k,n] of Object.entries(d.backpack||{})){
  if(Gear.parseCons(k).base!=='luck'&&/^[a-z]+(?:@(?:[1-9]|10))?$/.test(k)&&Object.hasOwn(Gear.CONSUMABLES,Gear.parseCons(k).base)&&Number.isSafeInteger(n)&&n>0)bag[k]=n;
 }
 for(const [k,n] of Object.entries(d.elixirs?.bag||{})){
  const kind=k.split(':')[0];
  if(/^[a-z]+:(?:[1-9]|10)$/.test(k)&&Object.hasOwn(Elixirs.KINDS,kind)&&kind!=='food'&&Number.isSafeInteger(n)&&n>0)bag[k]=n;
 }
 const earned=Array.isArray(d.medals?.earned)?d.medals.earned.filter(Boolean):[];
 const extra=(Village.elixirExtra(d.village)||0)+(Medals.hasPerk(earned,'elixir')?4:0);
 return {bag,elixirExtra:extra,saveRevision:String(revision)};
}
module.exports={arenaInventory,assembleCard,coreConfig,nativeCombat:Combat,nativeGear:Gear,nativeHero:Hero,nativeFactions:Factions,nativeRunes:Runes,nativeAmmo:Ammo,nativeElixirs:Elixirs};

