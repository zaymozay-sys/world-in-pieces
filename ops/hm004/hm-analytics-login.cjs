'use strict';
const auth=require('./hm-analytics-auth.cjs');
// Single-process throttle; deployment must also enforce edge rate limits.
function createLogin({pool,origin,dummyHash,clock=Date.now}){
 if(!/^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{128}$/.test(dummyHash||''))throw Error('dummy-hash-required');
 let windowStart=0,attempts=0,inFlight=0;
 const reply=(status,body,cookie)=>({status,body,headers:{'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8',...(cookie?{'Set-Cookie':cookie}:{})}});
 return async req=>{
 if(req.method!=='POST'||req.headers?.origin!==origin||String(req.headers?.['content-type']||'').split(';')[0].trim()!=='application/json')return reply(403,{error:'forbidden'});
 if(req.path==='/api/analytics/logout'){
 const token=auth.readToken(req.headers);
 if(token)await pool.query("DELETE FROM hm_analytics.admin_sessions WHERE token_hash=$1",[require('node:crypto').createHash('sha256').update(token).digest('hex')]);
 return reply(200,{ok:true},auth.clearCookie());
 }
 if(req.path!=='/api/analytics/login')return reply(404,{error:'not-found'});
 const now=clock();
 if(now-windowStart>=60000){windowStart=now;attempts=0}
 if(attempts>=12||inFlight>=2)return reply(429,{error:'try-later'});
 attempts++;inFlight++;
 try{
 if(typeof req.raw!=='string'||Buffer.byteLength(req.raw)>2048)return reply(400,{error:'invalid-body'});
 let d;try{d=JSON.parse(req.raw)}catch{return reply(400,{error:'invalid-body'})}
 if(!d||typeof d.login!=='string'||!/^[a-z0-9_.-]{3,64}$/.test(d.login)||typeof d.password!=='string'||Buffer.byteLength(d.password)>256)return reply(401,{error:'invalid-credentials'});
 const {rows:[u]}=await pool.query('SELECT id,password_hash,enabled FROM hm_analytics.admin_users WHERE login=$1',[d.login]);
 const valid=await auth.verifyPassword(d.password,u?.password_hash||dummyHash);
 if(!u||!u.enabled||!valid)return reply(401,{error:'invalid-credentials'});
 const {token,hash}=auth.issueToken();
 const c=await pool.connect();
 try{
 await c.query('BEGIN');
 await c.query("INSERT INTO hm_analytics.admin_sessions(token_hash,user_id,expires_at,remember_device) VALUES($1,$2,now()+CASE WHEN $3::boolean THEN interval '7 days' ELSE interval '8 hours' END,$3)",[hash,u.id,d.remember===true]);
 await c.query("INSERT INTO hm_analytics.admin_audit(actor_id,action) VALUES($1,'login')",[u.id]);
 await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 return reply(200,{ok:true},auth.sessionCookie(token,d.remember===true));
 }catch{return reply(503,{error:'unavailable'})}finally{inFlight--}
 };
}
module.exports={createLogin};

