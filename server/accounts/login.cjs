'use strict';
const {randomUUID,randomInt,randomBytes,createHash,createHmac,timingSafeEqual}=require('node:crypto');
const hash=token=>createHash('sha256').update(token).digest();
const validGame=g=>g==='hm'||g==='psr';
const validToken=t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t);

module.exports=function login(pool,key,deliver) {
  if(!Buffer.isBuffer(key)||key.length<32||typeof deliver!=='function')throw Error('configuration');
  const mac=(id,game,code)=>createHmac('sha256',key).update([id,game,code].join(':')).digest();
  async function tx(fn){
    const c=await pool.connect();
    try{
      await c.query('BEGIN');
      const result=await fn(c);
      await c.query('COMMIT');
      return result;
    }catch(e){await c.query('ROLLBACK');throw e}
    finally{c.release()}
  }
  async function request(address,game){
    if(typeof address!=='string'||!validGame(game))throw Error('invalid');
    const email=address.trim().toLowerCase();
    if(email.length>254||!(/^[a-z0-9._%+-]{1,64}@[a-z0-9.-]+\.[a-z]{2,63}$/.test(email)))throw Error('invalid');
    const code=String(randomInt(1000000)).padStart(6,'0'),id=randomUUID();
    await tx(async c=>{
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[email]);
      const {rows:[r]}=await c.query(`SELECT count(*)::int AS n,
        bool_or(created_at>now()-interval '60 seconds') AS recent
        FROM identity_v1.challenges WHERE email=$1 AND created_at>now()-interval '1 hour'`,[email]);
      if(r.recent||r.n>=5)throw Error('limit');
      await c.query('UPDATE identity_v1.challenges SET used_at=now() WHERE email=$1 AND used_at IS NULL',[email]);
      await c.query(`INSERT INTO identity_v1.challenges(id,email,code_mac,expires_at)
        VALUES($1,$2,$3,now()+interval '10 minutes')`,[id,email,mac(id,game,code)]);
    });
    try{await deliver({email,game,code})}
    catch{
      await pool.query('UPDATE identity_v1.challenges SET used_at=now() WHERE id=$1',[id]);
      throw Error('delivery');
    }
    return id;
  }
  async function verify(id,game,code){
    if(!validGame(game)||typeof id!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)
        ||typeof code!=='string'||!/^\d{6}$/.test(code))return null;
    return tx(async c=>{
      const {rows:[row]}=await c.query(`SELECT email,code_mac FROM identity_v1.challenges
        WHERE id=$1 AND used_at IS NULL AND attempts<5 AND expires_at>clock_timestamp() FOR UPDATE`,[id]);
      if(!row)return null;
      if(!timingSafeEqual(row.code_mac,mac(id,game,code))){
        await c.query('UPDATE identity_v1.challenges SET attempts=attempts+1 WHERE id=$1',[id]);
        return null;
      }
      await c.query('UPDATE identity_v1.challenges SET used_at=now() WHERE id=$1',[id]);
      const {rows:[account]}=await c.query(`INSERT INTO identity_v1.accounts(email) VALUES($1)
        ON CONFLICT(lower(email)) DO UPDATE SET verified_at=now() RETURNING id`,[row.email]);
      const token=randomBytes(32).toString('hex');
      await c.query(`INSERT INTO identity_v1.sessions(token_hash,account_id,game,expires_at)
        VALUES($1,$2,$3,now()+interval '30 days')`,[hash(token),account.id,game]);
      return token;
    });
  }
  async function identify(token,game){
    if(!validToken(token)||!validGame(game))return null;
    const {rows}=await pool.query(`SELECT account_id FROM identity_v1.sessions
      WHERE token_hash=$1 AND game=$2 AND revoked_at IS NULL AND expires_at>now()`,[hash(token),game]);
    return rows[0]?.account_id??null;
  }
  async function logout(token,game){
    if(validToken(token)&&validGame(game))await pool.query(
      'UPDATE identity_v1.sessions SET revoked_at=now() WHERE token_hash=$1 AND game=$2',[hash(token),game]);
  }
  return {request,verify,identify,logout};
};
