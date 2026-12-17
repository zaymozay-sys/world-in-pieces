'use strict';
// Restricted QA stage only. Real HTTPS terminates at a separately configured reverse proxy.
// No existing account or cloud database reads; operator-assigned test identities.
const {createServer}=require('node:http'),{createHash,timingSafeEqual}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const {browserFiles}=require('./hm-authoritative-local-http.cjs');
const {createMatchmakingQA}=require('./hm-authoritative-matchmaking.cjs');
const {assembleCard}=require('./hm-authoritative-card.cjs');
const {openMatchPGQA}=require('./hm-authoritative-pg-store.cjs');
const digest=t=>createHash('sha256').update(t).digest();
async function startStageQA({pool,origin,accounts,port=0,clock=Date.now,tickMs=1000,tacticalProfile=null}){
 if(tacticalProfile!==null&&!['flat','progress'].includes(tacticalProfile))throw Error('Invalid stage rule profile');
 const base=new URL(origin);
 if(base.origin!==origin||!(base.protocol==='https:'||base.protocol==='http:'&&base.hostname==='127.0.0.1'))throw Error('Invalid QA origin');
 if(!Array.isArray(accounts)||accounts.length<2||accounts.length>32)throw Error('Invalid QA accounts');
 const ids=new Set(),hashes=new Set();
 const entries=accounts.map(a=>{
  if(!/^[A-Za-z0-9_-]{1,80}$/.test(a.id)||typeof a.id!=='string'||! /^[a-f0-9]{64}$/.test(a.tokenHash)||ids.has(a.id)||hashes.has(a.tokenHash))throw Error('Invalid QA identity');
  ids.add(a.id);hashes.add(a.tokenHash);assembleCard(a.profile);
  return {id:a.id,hash:Buffer.from(a.tokenHash,'hex'),profile:JSON.parse(JSON.stringify(a.profile))};
 });
 // Per-account token bucket is bounded by the configured QA identities.
 // Unknown tokens never enter the matchmaking/DB queue. Reverse proxy limits still required.
 const identifyToken=token=>{const candidate=digest(token);return entries.find(a=>timingSafeEqual(a.hash,candidate))?.id;};
 const buckets=new Map();
 function admit(actor){
  const now=clock(),old=buckets.get(actor)||{tokens:24,at:now};
  const at=Math.max(now,old.at),available=Math.min(24,old.tokens+(at-old.at)*8/1000);
  if(available<1){buckets.set(actor,{tokens:available,at});return false;}
  buckets.set(actor,{tokens:available-1,at});return true;
 }
 const storage=tacticalProfile?await require('./hm-authoritative-pg-rows.cjs').openMatchRowsQA(pool,{tacticalProfile}):await openMatchPGQA(pool);
 const service=createMatchmakingQA({origin,clock,storage,tacticalProfile,restrictedStage:true,identify:async token=>identifyToken(token),loadTrustedProfile:async id=>entries.find(a=>a.id===id)?.profile});
 const http=createServer({requestTimeout:10000,headersTimeout:5000,maxHeaderSize:8192},async(req,res)=>{
  const headers={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY'};
  const send=(status,body)=>{res.writeHead(status,{...headers,'content-type':'application/json'});res.end(JSON.stringify(body));};
  try{
   if(req.headers.host!==base.host)return send(403,{reason:'host'});
   if(req.method==='GET'&&req.url==='/qa/health')return send(200,{mode:'qa-unrated',...(tacticalProfile?{ruleId:'hm-tactical-offline-'+tacticalProfile+'-1'}:{})});
   if(req.method==='GET'&&Object.hasOwn(browserFiles,req.url)&&req.url!=='/qa/browser'){
    const [file,mime]=browserFiles[req.url];
    const data=fs.readFileSync(path.join(__dirname,'..',file));
    res.writeHead(200,{...headers,'content-type':mime.startsWith('image/')?mime:mime+'; charset=utf-8','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'"});
    return res.end(data);
   }
   if(!req.url.startsWith('/qa/hm/'))return send(404,{reason:'route'});
   const auth=req.headers.authorization;
   if(typeof auth!=='string'||!/^Bearer [a-f0-9]{64}$/.test(auth))return send(401,{reason:'unauthorized'});
   const actor=identifyToken(auth.slice(7));
   if(!actor)return send(401,{reason:'unauthorized'});
   if(!admit(actor)){res.setHeader('Retry-After','1');return send(429,{reason:'rate-limit'});}
   const chunks=[];let size=0;
   for await(const chunk of req){size+=chunk.length;if(size>2048)return send(413,{reason:'size'});chunks.push(chunk);}
   const out=await service.request({method:req.method,path:req.url,headers:{cookie:'__Host-wip='+auth.slice(7),origin:req.headers.origin,'content-type':req.headers['content-type']},raw:Buffer.concat(chunks).toString('utf8')});
   return send(out.status,out.body);
  }catch{if(!res.headersSent)send(503,{reason:'unavailable'});else res.destroy();}
 });
 await new Promise((resolve,reject)=>{http.once('error',reject);http.listen(port,'127.0.0.1',resolve);});
 let pending=null;
 const timer=tickMs>0?setInterval(()=>{if(!pending)pending=service.tick().catch(()=>console.error('HM QA timer failed')).finally(()=>pending=null);},tickMs):null;
 return Object.freeze({url:'http://127.0.0.1:'+http.address().port,stop:async()=>{
  if(timer)clearInterval(timer);await new Promise((resolve,reject)=>http.close(e=>e?reject(e):resolve()));if(pending)await pending;
 }});
}
async function main(){
 const origin=process.env.HM_QA_ORIGIN,port=Number(process.env.HM_QA_PORT);
 if(!origin?.startsWith('https://')||!Number.isInteger(port)||port<1024||port>65535||!process.env.HM_QA_ACCOUNTS_FILE||!process.env.HM_QA_DATABASE_URL)throw Error('QA stage configuration required');
 const filename=process.env.HM_QA_ACCOUNTS_FILE,stat=fs.statSync(filename);
 if(!stat.isFile()||(stat.mode&0o077)!==0)throw Error('Private accounts file required');
 const accounts=JSON.parse(fs.readFileSync(filename,'utf8'));
 const {Pool}=require('../server/node_modules/pg'),pool=new Pool({connectionString:process.env.HM_QA_DATABASE_URL,max:3,connectionTimeoutMillis:3000});
 pool.on('error',()=>console.error('HM QA database connection lost'));
 try{
  const tacticalProfile=process.env.HM_QA_TACTICAL_PROFILE||null;
  const stage=await startStageQA({pool,origin,port,accounts,tacticalProfile});
  console.log('HM restricted QA stage listening on loopback');
  let stopping=false;const stop=async()=>{if(stopping)return;stopping=true;try{await stage.stop();}finally{await pool.end();}};
  process.on('SIGTERM',()=>void stop().catch(()=>{process.exitCode=1;}));process.on('SIGINT',()=>void stop().catch(()=>{process.exitCode=1;}));
 }catch(e){await pool.end();throw e;}
}
if(require.main===module)main().catch(()=>{console.error('HM QA stage startup failed');process.exitCode=1;});
module.exports={startStageQA};
