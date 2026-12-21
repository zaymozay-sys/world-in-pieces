'use strict';
const {project}=require('./hm-analytics-store.cjs');
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
const arr=v=>Array.isArray(v)?v:[];
const num=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const code=v=>typeof v==='string'&&/^[a-zA-Z0-9_:-]{1,80}$/.test(v)?v:null;
const quantities=v=>Object.entries(obj(v)).filter(([k,n])=>code(k)&&num(n)!==null).slice(0,1000).map(([id,quantity])=>({id,quantity}));
function detail(row,Hero){
 const d=obj(row.data),p=project(row);
 const level=p.xp===null?null:Hero.levelOf(p.xp);
 const equipped=new Map(Object.entries(obj(d.loadout)).filter(([k,v])=>code(k)&&typeof v==='string').map(([k,v])=>[v,k]));
 const inventory=arr(d.items).slice(0,5000).filter(e=>e&&code(e.id)).map(e=>({id:e.id,tier:num(e.tier),plus:num(e.plus),durability:num(e.dur),slot:equipped.get(e.uid)||null}));
 const pet=e=>({species:code(obj(e).speciesId),tier:num(obj(e).tier),durability:num(obj(e).durability)});
 return {...p,progress:level?{level:level.level,tier:Hero.tierFor(level.level),xpInto:level.into,xpNeeded:Number.isFinite(level.need)?Math.max(0,level.need-level.into):null,baseHealth:Hero.baseHp(level.level),levelPower:Hero.levelPower(level.level)}:null,
 tags:arr(row.tags).filter(v=>typeof v==='string').slice(0,20),
 inventory,inventoryTruncated:arr(d.items).length>5000,
 resources:quantities(d.resources),runes:quantities(d.runeBag),ammo:quantities(d.ammo),backpack:quantities(d.backpack),elixirs:quantities(obj(d.elixirs).bag),
 activePet:d.pet?pet(d.pet):null,stable:arr(d.stable).slice(0,100).map(pet),
 achievements:arr(obj(d.medals).earned).slice(0,1000).filter(e=>e&&code(e.id)).map(e=>({id:e.id,tier:num(e.tier)})),
 quests:Object.entries(obj(d.quests)).filter(([k,v])=>code(k)&&v===true).slice(0,1000).map(([k])=>k)};
}
async function getCharacter(pool,id,Hero){
 if(typeof id!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))throw Error('invalid-id');
 const {rows:[row]}=await pool.query(`SELECT a.character_id,a.role,a.favorite,a.tags,h.created_at,h.revision,h.saved_at,h.campaign IS NOT NULL AS campaign,COALESCE(h.campaign,h.profile) AS data FROM hm_analytics.characters a JOIN hm_analytics.latest h ON h.account_id::text=a.account_id WHERE a.character_id=$1`,[id]);
 if(!row)return null;
 const card=require('../../tools/hm-authoritative-card.cjs');
 const result=detail(row,Hero||card.nativeHero);
 result.combat=require('./hm-analytics-combat.cjs').combatSummary(row.data,result.source,require('./hm-hero-model.cjs'),card);
 return result;
}
module.exports={detail,getCharacter};
