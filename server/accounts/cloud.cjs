'use strict';
// Run once per game under its own database role. Only the session resolver supplies the account ID.
module.exports = async function cloud(pool, game, identify) {
  if (!['hm','psr'].includes(game) || typeof identify !== 'function') throw Error('configuration');
  const role='wip_'+game;
  const {rows:[connection]}=await pool.query('SELECT current_user AS role,current_database() AS db');
  if(connection.role!==role || connection.db!==role) throw Error('wrong_database');
  async function owner(token) {
    const id=await identify(token,game);
    if(!id) throw Error('unauthorized');
    return id;
  }
  function revision(n) {
    if(!Number.isSafeInteger(n)||n<0) throw Error('invalid_revision');
    return n;
  }
  function encode(data) {
    const json=JSON.stringify(data);
    if(!json || Buffer.byteLength(json)>2097152) throw Error('invalid_size');
    const p=JSON.parse(json,(key,value)=>{
      if(['__proto__','prototype','constructor'].includes(key))throw Error('invalid_key');
      return value;
    });
    if(!p || !Number.isSafeInteger(p.xp)||p.xp<0)throw Error('invalid_profile');
    if(game==='hm'){
      if(!Number.isFinite(p.coins)||!Array.isArray(p.items)||!p.loadout||typeof p.loadout!=='object'||Array.isArray(p.loadout))throw Error('invalid_profile');
    }else{
      if(p.version!==1||typeof p.id!=='string'||!p.id||p.id.length>100||typeof p.name!=='string'||!p.name.trim()||p.name.length>32||
         !['human','dwarf','elf','lizard'].includes(p.faction)||!['m','f'].includes(p.gender)||
         !Number.isSafeInteger(p.wins)||p.wins<0||p.coins!==undefined&&p.loadout!==undefined)throw Error('invalid_profile');
    }
    if(p.battle||p.activeBattle||p.ticket)throw Error('battle_in_progress');
    return json;
  }
  async function write(uid,expected,data){
    try{
      const {rows:[r]}=await pool.query('SELECT cloud_v1.save($1,$2,$3::jsonb) AS rev',[uid,revision(expected),encode(data)]);
      return Number(r.rev);
    }catch(e){
      if(e.code==='P0001'&&e.message==='revision_conflict')throw Error('revision_conflict');
      throw e;
    }
  }
  async function read(uid,rev){
    const {rows:[r]}=await pool.query(`SELECT revision,saved_at,payload FROM cloud_v1.saves
      WHERE account_id=$1 AND ($2::bigint IS NULL OR revision=$2) ORDER BY revision DESC LIMIT 1`,[uid,rev]);
    return r?{revision:Number(r.revision),savedAt:r.saved_at,profile:r.payload}:null;
  }
  return {
    async version(token,n){return read(await owner(token),revision(n))},
    async latest(token){return read(await owner(token),null)},
    async save(token,expected,data){return write(await owner(token),expected,data)},
    async history(token){
      const {rows}=await pool.query(`SELECT revision,saved_at,payload->>'name' AS name,payload->>'xp' AS xp,payload->>'wins' AS wins FROM cloud_v1.saves WHERE account_id=$1 ORDER BY revision DESC`,[await owner(token)]);
      return rows.map(r=>({revision:Number(r.revision),savedAt:r.saved_at,name:r.name,xp:Number(r.xp),wins:Number(r.wins)}));
    },
    async restore(token,expected,source){
      const uid=await owner(token);
      if(revision(source)>=revision(expected))throw Error('invalid_revision');
      const old=await read(uid,source);
      if(!old)throw Error('missing_revision');
      return write(uid,expected,old.profile);
    }
  };
};
