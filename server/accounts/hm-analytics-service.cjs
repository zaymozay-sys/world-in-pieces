'use strict';
// Separate loopback listener. Never accept the game session as admin identity.
const http=require('node:http');
const crypto=require('node:crypto');
const auth=require('./hm-analytics-auth.cjs');
const {createLogin}=require('./hm-analytics-login.cjs');
const {createHandler}=require('./hm-analytics-http.cjs');
async function startAnalytics({pool,port=18145,origin='https://admin.wipgame.ru'}={}){
 if(!pool||!Number.isInteger(port)||port<1024||port>65535)throw Error('configuration');
 const host=new URL(origin).host;
 const dummyHash=await auth.hashPassword(crypto.randomBytes(32).toString('hex'));
 const identity=auth.createIdentity(pool,origin);
 const login=createLogin({pool,origin,dummyHash});
 const handle=createHandler({pool,...identity});
 const server=http.createServer(async(req,res)=>{
  const send=(status,body,headers={})=>{res.writeHead(status,{'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff',...headers});res.end(JSON.stringify(body))};
  try{
   if(req.headers.host!==host||req.headers.origin&&req.headers.origin!==origin)return send(403,{error:'forbidden'});
   if(!['GET','POST'].includes(req.method))return send(405,{error:'method'});
   if(!req.url.startsWith('/api/analytics/'))return send(404,{error:'not-found'});
   let raw='',size=0;
   for await(const chunk of req){size+=chunk.length;if(size>16384){send(413,{error:'size'});return}raw+=chunk.toString('utf8')}
   const input={method:req.method,path:req.url,headers:req.headers,raw};
   const result=await (['/api/analytics/login','/api/analytics/logout'].includes(req.url)?login:handle)(input);
   send(result.status,result.body,result.headers);
  }catch{if(!res.headersSent)send(503,{error:'unavailable'});else res.end()}
 });
 server.requestTimeout=10000;server.headersTimeout=5000;
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>{server.removeListener('error',reject);resolve()})});
 return {server,close:()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))};
}
async function main(){
 const {Pool}=require('pg');
 const pool=new Pool({host:'/var/run/postgresql',database:process.env.HM_ANALYTICS_DB||'hm_qa_test',user:process.env.HM_ANALYTICS_DB_USER||'hm_qa_test',max:3,connectionTimeoutMillis:3000,statement_timeout:6000});
 pool.on('error',()=>console.error('Analytics database unavailable'));
 try{
 const {rows:[r]}=await pool.query("SELECT to_regclass('hm_analytics.admin_users') AS users,to_regclass('hm_analytics.admin_sessions') AS sessions");
 if(!r?.users||!r?.sessions)throw Error('Analytics migration required');
 const service=await startAnalytics({pool});
 let stopping=false;
 for(const signal of ['SIGTERM','SIGINT'])process.on(signal,async()=>{if(stopping)return;stopping=true;try{await service.close()}finally{await pool.end()}});
 }catch(e){await pool.end();throw e}
}
if(require.main===module)main().catch(()=>{console.error('Analytics startup failed');process.exitCode=1});
module.exports={startAnalytics};
