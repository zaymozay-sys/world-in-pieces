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
async function openHeroStore(pool){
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
 async function loadTrustedProfile(account){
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
   await c.query('COMMIT');return {character:view(next)};
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 return Object.freeze({load,create,loadTrustedProfile,action});
}
module.exports={openHeroStore};
