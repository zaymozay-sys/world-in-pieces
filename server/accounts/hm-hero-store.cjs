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
  return character?battleProfile(character.profile):null;
 }
 return Object.freeze({load,create,loadTrustedProfile});
}
module.exports={openHeroStore};
