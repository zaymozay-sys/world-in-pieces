'use strict';
const crypto=require('node:crypto');
const {promisify}=require('node:util');
const scrypt=promisify(crypto.scrypt);
const opts={N:32768,r:8,p:1,maxmem:64*1024*1024};
async function hashPassword(password){
 if(typeof password!=='string'||Buffer.byteLength(password)<16||Buffer.byteLength(password)>256)throw Error('invalid-password');
 const salt=crypto.randomBytes(16);
 const key=await scrypt(password,salt,64,opts);
 return 'scrypt-v1:'+salt.toString('hex')+':'+key.toString('hex');
}
async function verifyPassword(password,stored){
 if(typeof password!=='string'||Buffer.byteLength(password)>256||typeof stored!=='string'||!/^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored))return false;
 const [,salt,key]=stored.split(':');
 const actual=await scrypt(password,Buffer.from(salt,'hex'),64,opts);
 return crypto.timingSafeEqual(actual,Buffer.from(key,'hex'));
}
const digest=token=>crypto.createHash('sha256').update(token).digest('hex');
const cookieName='__Host-hm-admin';
function issueToken(){const token=crypto.randomBytes(32).toString('hex');return {token,hash:digest(token)}}
function readToken(headers){
 const matches=String(headers?.cookie||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(cookieName+'='));
 if(matches.length!==1)return null;
 const token=matches[0].slice(cookieName.length+1);
 return /^[a-f0-9]{64}$/.test(token)?token:null;
}
function sessionCookie(token,remember=false){if(!/^[a-f0-9]{64}$/.test(token))throw Error('invalid-token');return cookieName+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict'+(remember?'; Max-Age=604800':'')}
function clearCookie(){return cookieName+'=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0'}
function createIdentity(pool,origin){
 if(typeof origin!=='string'||!/^https:\/\/[a-z0-9.-]+$/i.test(origin))throw Error('invalid-origin');
 async function identify(req){
 const token=readToken(req.headers);if(!token)return null;
 const {rows:[r]}=await pool.query(`UPDATE hm_analytics.admin_sessions s SET last_seen=now() FROM hm_analytics.admin_users u
 WHERE s.token_hash=$1 AND s.user_id=u.id AND u.enabled AND s.expires_at>now() AND (s.remember_device OR s.last_seen>now()-interval '30 minutes')
 RETURNING u.id,u.can_manage`,[digest(token)]);
 return r?{id:r.id,canReadAnalytics:true,canManageAnalytics:r.can_manage===true}:null;
 }
 const verifyWrite=async req=>req.headers?.origin===origin&&String(req.headers?.['content-type']||'').split(';')[0].trim()==='application/json';
 return {identify,verifyWrite};
}
module.exports={hashPassword,verifyPassword,issueToken,readToken,sessionCookie,clearCookie,createIdentity};

