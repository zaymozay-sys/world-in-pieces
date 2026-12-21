'use strict';
// Read model only. Never expose account_id or raw campaign JSON.
const count=v=>Array.isArray(v)?v.length:0;
const num=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const code=v=>typeof v==='string'&&/^[a-zA-Z0-9_:-]{1,80}$/.test(v)?v:null;
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
const completed=v=>Object.values(obj(v)).filter(x=>x===true).length;
function project(row){
 const d=obj(row.data);
 return {id:row.character_id,role:row.role,favorite:row.favorite===true,
 name:typeof d.name==='string'?d.name.slice(0,40):'',
 faction:['human','dwarf','elf','lizard'].includes(d.faction)?d.faction:null,
 gender:['m','f'].includes(d.gender)?d.gender:null,
 xp:num(d.xp),coins:num(d.coins),wins:num(d.wins),
 items:count(d.items),equipped:Object.values(obj(d.loadout)).filter(v=>typeof v==='string'&&v.length>0).length,
 questsCompleted:completed(d.quests),questsAccepted:completed(d.accepted),
 medals:count(obj(d.medals).earned),pets:count(d.stable)+(d.pet?1:0),
 spells:Array.isArray(d.spells)?d.spells.map(code).filter(Boolean).slice(0,100):[],
 revision:String(row.revision),savedAt:row.saved_at,
 level:num(d.xp)===null?null:require('../../tools/hm-authoritative-card.cjs').nativeHero.levelOf(d.xp).level,
 createdAt:row.created_at,source:row.campaign?'client-save':'server-profile'};
}
async function listCharacters(pool,{limit=50,after=null,role=null,search='',faction=null,favorite=false}={}){
 if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid-limit');
 if(role!==null&&!['player','tester','admin'].includes(role))throw Error('invalid-role');
 if(after!==null&&(typeof after!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(after)))throw Error('invalid-cursor');
 if(typeof search!=='string'||search.length>40||typeof favorite!=='boolean'||(faction!==null&&!['human','dwarf','elf','lizard'].includes(faction)))throw Error('invalid-filter');
 await syncCharacters(pool);
 const {rows}=await pool.query(`SELECT a.character_id,a.role,a.favorite,h.created_at,h.revision,h.saved_at,
 h.campaign IS NOT NULL AS campaign,COALESCE(h.campaign,h.profile) AS data
 FROM hm_analytics.characters a JOIN hm_analytics.latest h ON h.account_id::text=a.account_id
 WHERE ($1::uuid IS NULL OR a.character_id>$1) AND ($2::text IS NULL OR a.role=$2)
 AND ($4::text='' OR strpos(lower(COALESCE(COALESCE(h.campaign,h.profile)->>'name','')),lower($4))>0)
 AND ($5::text IS NULL OR COALESCE(h.campaign,h.profile)->>'faction'=$5) AND (NOT $6::boolean OR a.favorite)
 ORDER BY a.character_id LIMIT $3`,[after,role,limit+1,search.trim(),faction,favorite]);
 return {characters:rows.slice(0,limit).map(project),next:rows.length>limit?rows[limit-1].character_id:null};
}
// Run separately from reads, with a narrowly scoped maintenance credential.
async function syncCharacters(pool){
 await pool.query('INSERT INTO hm_analytics.live_accounts(account_id) SELECT account_id::text FROM hm_analytics.latest ON CONFLICT(account_id) DO NOTHING');
 const r=await pool.query('INSERT INTO hm_analytics.characters(account_id) SELECT account_id FROM hm_analytics.live_accounts ON CONFLICT(account_id) DO NOTHING');
 return r.rowCount;
}
module.exports={project,listCharacters,syncCharacters};
