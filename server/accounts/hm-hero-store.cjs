'use strict';
const {createHero, identity, battleProfile}=require('./hm-hero-model.cjs');
const valid=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(id);
const fields='revision,profile,created_at,updated_at';
function view(row){
 if(!row)return null;
 const revision=Number(row.revision);
 if(!Number.isSafeInteger(revision)||revision<1)throw Error('invalid-revision');
 return {revision,profile:row.profile,createdAt:row.created_at,updatedAt:row.updated_at};
}

// Optional observer: only committed, authoritative actions. Never block gameplay.
function notify(observer,event){if(typeof observer!=='function')return;try{Promise.resolve(observer(event)).catch(()=>{})}catch{}}
async function openHeroStore(pool,{observe=null}={}){
 const {rows:[db]}=await pool.query("SELECT current_database() AS db,current_user AS role,to_regclass('hm_hero_v1.characters') AS table_name");
 if(db?.db!=='hm_qa_test'||db.role!=='hm_qa_test'||!db.table_name)throw Error('HM stage hero migration required');
 async function load(account){
  if(!valid(account))throw Error('unauthorized');
  const {rows:[row]}=await pool.query('SELECT '+fields+' FROM hm_hero_v1.characters WHERE account_id=$1',[account]);
  return view(row);
 }
 async function create(account,input){
  if(!valid(account))throw Error('unauthorized');
  const chosen=identity(input);
  const old=await load(account);
  if(old)return existing(old,chosen);
  const hero=createHero(chosen);
  const {rows:[row]}=await pool.query('INSERT INTO hm_hero_v1.characters(account_id,profile) VALUES($1,$2::jsonb) ON CONFLICT(account_id) DO NOTHING RETURNING '+fields,[account,JSON.stringify(hero)]);
  if(row)return {created:true,character:view(row)};
  // Concurrent create: the unique constraint settles the winner. Read the committed row in a new statement.
  return existing(await load(account),chosen);
 }
 function existing(character,chosen){
  if(!character)throw Error('unavailable');
  if(Object.keys(chosen).some(k=>character.profile[k]!==chosen[k]))throw Error('hero-exists');
  return {created:false,character};
 }
 async function loadTrustedProfile(account,friendly=false){
  if(friendly){
   const slot=await campaign(account);
   if(!slot)return null;
   const d=slot.data;
   // Invitation-only, unranked. Rebuild all stats using server catalogs.
   try{
    const {nativeHero:H,coreConfig}=require('../../tools/hm-authoritative-card.cjs');
    const lvl=H.levelOf(d.xp).level;
    const unlock=coreConfig().balance.spellUnlock;
    if(Array.isArray(d.spells))d.spells=[...new Set(d.spells)].filter(k=>k==='lightning'||Object.hasOwn(unlock,k)&&unlock[k]<=lvl).slice(0,H.spellSlots(lvl));
    identity({name:d.name,gender:d.gender,faction:d.faction});
    return battleProfile(d);
   }catch{return null}
  }
  const character=await load(account);
  return character&&!character.profile.pve?battleProfile(character.profile):null;
 }
 async function action(account,cmd){
  if(!valid(account)||!cmd||Object.getPrototypeOf(cmd)!==Object.prototype||
     Object.keys(cmd).sort().join(',')!=='kind,requestId,revision,value'||
     !Number.isSafeInteger(cmd.revision)||cmd.revision<1||typeof cmd.requestId!=='string'||
     !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(cmd.requestId))throw Error('invalid-action');
  const c=await pool.connect();
  try{
   await c.query('BEGIN');
   // Same lock order as matchmaking. Keep reservations stable until the player leaves.
   const {rows:[lobby]}=await c.query('SELECT waiting FROM hm_server_heroes_arena_qa.lobby WHERE id=1 FOR UPDATE');
   const {rows:[row]}=await c.query('SELECT '+fields+' FROM hm_hero_v1.characters WHERE account_id=$1 FOR UPDATE',[account]);
   if(!row)throw Error('no-hero');
   const args=[account,cmd.requestId,JSON.stringify(cmd)];
   const {rows:[old]}=await c.query('SELECT command=$3::jsonb AS same FROM hm_hero_v1.operations WHERE account_id=$1 AND request_id=$2',args);
   if(old){
    if(!old.same)throw Error('request-conflict');
    await c.query('COMMIT');return {duplicate:true,character:view(row)};
   }
   if(Number(row.revision)!==cmd.revision)throw Error('stale-revision');
   if(row.profile.battle||lobby.waiting.queue.some(([id])=>id===account)||lobby.waiting.invites.some(([,i])=>i.actor===account)||
     (await c.query('SELECT 1 FROM hm_server_heroes_arena_qa.members WHERE actor=$1',[account])).rowCount)throw Error('hero-busy');
   const profile=require('./hm-hero-actions.cjs').apply(row.profile,cmd);
   const {rows:[next]}=await c.query('UPDATE hm_hero_v1.characters SET profile=$2::jsonb,revision=revision+1,updated_at=now() WHERE account_id=$1 RETURNING '+fields,[account,JSON.stringify(profile)]);
   await c.query('INSERT INTO hm_hero_v1.operations(account_id,request_id,command,revision,coins_delta) VALUES($1,$2,$3::jsonb,$4,$5)',[...args,next.revision,profile.coins-row.profile.coins]);
   await c.query('COMMIT');
   notify(observe,{account,requestId:cmd.requestId,kind:cmd.kind,before:{xp:row.profile.xp,coins:row.profile.coins},after:{xp:profile.xp,coins:profile.coins}});
   return {character:view(next)};
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 // Only unranked friend invitations use campaign gear.
 async function campaign(account,input){
  if(!valid(account))throw Error('unauthorized');
  if(input===undefined){
   const {rows:[row]}=await pool.query('SELECT campaign_version AS version,COALESCE(campaign,profile) AS data FROM hm_hero_v1.characters WHERE account_id=$1',[account]);
   if(!row)return null;
   delete row.data.pve;
   return row;
  }
  const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
  const d=input?.data;
  if((input?.version!==null&&!uuid.test(input?.version))||!uuid.test(input?.request)||!d||!Array.isArray(d.items)||!d.loadout||
    !Number.isSafeInteger(d.xp)||d.xp<0||!Number.isSafeInteger(d.coins)||d.coins<0||!d.quests||
    Object.hasOwn(d,'pve'))throw Error('invalid-action');
  // Structural integrity only: campaign rewards are still client-calculated.
  identity({name:d.name,gender:d.gender,faction:d.faction});
  const ids=new Set();
  for(const item of d.items){
   if(!item||typeof item.uid!=='string'||!item.uid||ids.has(item.uid))throw Error('invalid-action');
   ids.add(item.uid);
  }
  if(typeof d.loadout!=='object'||Array.isArray(d.loadout))throw Error('invalid-action');
  const equipped=new Set();
  for(const uid of Object.values(d.loadout)){
   if(uid==null)continue;
   if(!ids.has(uid)||equipped.has(uid))throw Error('invalid-action');
   equipped.add(uid);
  }
  const json=JSON.stringify(d);
  if(/"(?:__proto__|constructor|prototype)":/.test(json))throw Error('invalid-action');
  if(!['human','dwarf','elf','lizard'].includes(d.faction))throw Error('invalid-action');
  if(input.version===null){
   const hero=createHero({name:d.name,gender:d.gender,faction:d.faction});
   const {rows:[first]}=await pool.query(`INSERT INTO hm_hero_v1.characters(account_id,profile,campaign,campaign_request)
    VALUES($1,$2::jsonb,$3::jsonb,$4) ON CONFLICT(account_id) DO NOTHING RETURNING campaign_version AS version`,
    [account,JSON.stringify(hero),json,input.request]);
   if(first)return first;
  }
  const params=[account,input.version,input.request,json];
  const {rows:[saved]}=await pool.query(`UPDATE hm_hero_v1.characters
   SET campaign_previous=COALESCE(campaign,profile),campaign=$4::jsonb,campaign_version=gen_random_uuid(),campaign_request=$3
   WHERE account_id=$1 AND campaign_version=$2 AND campaign_request IS DISTINCT FROM $3

   RETURNING campaign_version AS version`,params);
  if(saved)return saved;
  const {rows:[retry]}=await pool.query('SELECT campaign_version AS version FROM hm_hero_v1.characters WHERE account_id=$1 AND campaign_request=$2 AND campaign=$3::jsonb',[account,input.request,json]);
  if(!retry)throw Error('stale-revision');
  return retry;
 }
 return Object.freeze({load,create,loadTrustedProfile,action,campaign});
}
module.exports={openHeroStore};
