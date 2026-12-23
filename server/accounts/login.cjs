'use strict';
const {randomUUID,randomInt,randomBytes,createHash,createHmac,timingSafeEqual}=require('node:crypto');
const hash=token=>createHash('sha256').update(token).digest();
const validGame=g=>g==='hm'||g==='psr';
const validToken=t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t);
const CONSENT_KIND='account_processing';
const validConsentVersion=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9._-]{0,63}$/.test(v);

module.exports=function login(pool,key,deliver,options={}) {
  if(!Buffer.isBuffer(key)||key.length<32||typeof deliver!=='function')throw Error('configuration');
  const consentVersion=options?.consentVersion??null;
  if(consentVersion!==null&&!validConsentVersion(consentVersion))throw Error('configuration');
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
  async function verify(id,game,code,userAgent='',consent){
    const ua=String(userAgent).slice(0,512);
    const device=['iPhone','iPad','Android','Windows','Macintosh','Linux'].find(d=>ua.includes(d))||null;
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
      if(consentVersion){
        if(!consent||typeof consent!=='object'||Array.isArray(consent)||consent.accepted!==true||consent.version!==consentVersion)
          throw Error('consent_required');
      }
      await c.query('UPDATE identity_v1.challenges SET used_at=now() WHERE id=$1',[id]);
      const {rows:[account]}=await c.query(`INSERT INTO identity_v1.accounts(email) VALUES($1)
        ON CONFLICT(lower(email)) DO UPDATE SET verified_at=now() RETURNING id`,[row.email]);
      if(consentVersion)await c.query(`INSERT INTO identity_v1.consents(account_id,kind,version,source)
        VALUES($1,$2,$3,$4) ON CONFLICT(account_id,kind,version) DO NOTHING`,[account.id,CONSENT_KIND,consentVersion,game+'-otp']);
      const token=randomBytes(32).toString('hex');
      await c.query(`INSERT INTO identity_v1.sessions(token_hash,account_id,game,expires_at,device)
        VALUES($1,$2,$3,now()+interval '30 days',$4)`,[hash(token),account.id,game,device]);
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
  // Expose an opaque session reference, never the cookie or the stored verifier.
  const ref="encode(sha256(s.token_hash),'hex')";
  async function devices(token,game,account){
    const {rows}=await pool.query(`SELECT a.email,${ref} AS id,s.device,s.game,s.created_at AS "createdAt",
        s.token_hash=$1 AS "current"
      FROM identity_v1.sessions s JOIN identity_v1.accounts a ON a.id=s.account_id
      WHERE s.account_id=$2 AND s.revoked_at IS NULL AND s.expires_at>now()
      ORDER BY "current" DESC,s.created_at DESC`,[hash(token),account]);
    if(!rows[0]?.current||rows[0].game!==game)throw Error('unauthorized');
    const {rows:[consent]}=await pool.query(`SELECT version,"acceptedAt" FROM (
        SELECT version,accepted_at AS "acceptedAt" FROM identity_v1.consents
        WHERE account_id=$1 AND kind=$2 ORDER BY accepted_at DESC,id DESC LIMIT 1
      ) latest`,[account,CONSENT_KIND]);
    return {email:rows[0].email,devices:rows.map(({email,...s})=>s),consent:consent?{version:consent.version,acceptedAt:consent.acceptedAt}:null};
  }
  async function revoke(token,game,account,target){
    if(!['current','others'].includes(target)&&!validToken(target))throw Error('invalid_target');
    const {rowCount}=await pool.query(`UPDATE identity_v1.sessions s SET revoked_at=now()
      WHERE s.account_id=$2 AND s.revoked_at IS NULL AND s.expires_at>now()
      AND EXISTS(SELECT 1 FROM identity_v1.sessions me WHERE me.token_hash=$1 AND me.account_id=$2
        AND me.game=$3 AND me.revoked_at IS NULL AND me.expires_at>now())
      AND CASE WHEN $4='current' THEN s.token_hash=$1
        ELSE s.token_hash<>$1 AND ($4='others' OR ${ref}=$4) END`,[hash(token),account,game,target]);
    return rowCount;
  }
  return {request,verify,identify,logout,devices,revoke,consentVersion};
};
