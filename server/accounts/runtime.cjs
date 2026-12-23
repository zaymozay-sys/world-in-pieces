'use strict';
const http=require('node:http');
const {Pool}=require('pg');
const login=require('./login.cjs');
const createAPI=require('./api.cjs');
const [kind,game]=process.argv.slice(2);
if(!['id','api'].includes(kind)||!['hm','psr'].includes(game)||process.env.LISTEN_PID!==String(process.pid)||process.env.LISTEN_FDS!=='1')throw Error('invalid service');
const enabled=process.env.WIP_LOGIN==='1';
const consentRaw=process.env.WIP_CONSENT_VERSION||'';
if(consentRaw&&!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(consentRaw))throw Error('configuration');
const consentVersion=enabled&&consentRaw?consentRaw:null;
function sendMail(data){
  return new Promise((resolve,reject)=>{
    const child=require('node:child_process').spawn('/usr/bin/python3',['-I',__dirname+'/smtp.py'],
      {stdio:['pipe','ignore','ignore'],timeout:9500});
    child.on('error',reject);
    child.stdin.on('error',reject);
    child.once('close',code=>code===0?resolve({accepted:[data.to.address]}):reject(Error('delivery')));
    child.stdin.end(JSON.stringify(data));
  });
}
const role=kind==='id'?'wip_auth':'wip_'+game;
const pool=new Pool({user:role,database:role,host:'/var/run/postgresql',max:3,connectionTimeoutMillis:3000,statement_timeout:6000});
pool.on('error',()=>console.error('Database connection interrupted'));
function reply(res,status,data){
  res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(data));
}
async function check(){
  const table=kind==='id'?'identity_v1.sessions':'cloud_v1.saves';
  const {rows:[row]}=await pool.query('SELECT current_user AS u,current_database() AS d,to_regclass($1) AS t',[table]);
  if(row.u!==role||row.d!==role||!row.t)throw Error('wrong database');
}
async function identity(){
  const key=enabled?Buffer.from(JSON.parse(require('node:fs').readFileSync(process.env.CREDENTIALS_DIRECTORY+'/mail.json','utf8')).key,'hex'):require('node:crypto').randomBytes(32);
  const auth=login(pool,key,enabled?require('./mail.cjs')({sendMail}):async()=>{throw Error('disabled')},{consentVersion});
  let count=0,windowStart=Date.now(),active=0;
  return async(req,res)=>{
    if(req.method!=='POST')return reply(res,404,{});
    let body='';req.setEncoding('utf8');
    for await(const chunk of req){body+=chunk;if(body.length>4096)throw Error('invalid')}
    const {token,target,account,consent}=JSON.parse(body);
    if(req.url==='/ready'){await check();return reply(res,200,{value:game+':'+enabled})}
    if(req.url==='/config')return reply(res,200,{value:{consentVersion}});
    if(enabled&&req.url==='/request'){
      if(Date.now()-windowStart>60000){windowStart=Date.now();count=0}
      if(active>=3||count>=12)return reply(res,429,{});
      active++;count++;
      try{return reply(res,200,{value:await auth.request(token,game)})}
      catch(e){return reply(res,e.message==='limit'?429:e.message==='invalid'?400:503,{})}
      finally{active--}
    }
    if(enabled&&req.url==='/verify'){
      try{return reply(res,200,{value:await auth.verify(token,game,account,target,consent)})}
      catch(e){
        if(e.message==='consent_required')return reply(res,400,{error:'consent_required'});
        return reply(res,503,{});
      }
    }
    if(req.url==='/logout'){await auth.logout(token,game);return reply(res,200,{value:true})}
    const owner=await auth.identify(token,game);
    if(req.url==='/identify')return reply(res,200,{value:owner});
    if(!owner||owner!==account)return reply(res,401,{});
    if(req.url==='/devices')return reply(res,200,{value:await auth.devices(token,game,owner)});
    if(req.url==='/revoke')return reply(res,200,{value:await auth.revoke(token,game,owner,target)});
    reply(res,404,{});
  };
}
function rpc(method,token,scope,account,target,consent){
  if(scope!==game)throw Error('scope');
  return new Promise((resolve,reject)=>{
    const request=http.request({socketPath:'/run/wip-id-'+game+'.sock',path:'/'+method,method:'POST',
      agent:false,signal:AbortSignal.timeout(11000)},response=>{
      let text='';response.setEncoding('utf8');
      response.on('data',c=>text+=c).on('error',reject).on('end',()=>{
        let data=null;try{data=text?JSON.parse(text):null}catch{}
        if(response.statusCode!==200){
          if(response.statusCode===400&&data?.error==='consent_required')return reject(Error('consent_required'));
          return reject(Error(response.statusCode===429?'limit':response.statusCode===400?'invalid':response.statusCode===401?'unauthorized':'identity'));
        }
        resolve(data?.value);
      });
    });
    request.on('error',reject);
    const payload={token,account,target};
    if(consent!==undefined)payload.consent=consent;
    request.end(JSON.stringify(payload));
  });
}
async function api(){
  const handle=await createAPI(pool,game,{
    ...(enabled?{request:rpc.bind(null,'request'),verify:rpc.bind(null,'verify')}:{}),
    identify:rpc.bind(null,'identify'),devices:rpc.bind(null,'devices'),revoke:rpc.bind(null,'revoke'),logout:rpc.bind(null,'logout')
  });
  return async(req,res)=>{
    if(req.method==='GET'&&req.url==='/api/v1/status'){
      await check();
      if(await rpc('ready',null,game)!==game+':'+enabled)throw Error('identity');
      const config=await rpc('config',null,game);
      const status={game,ready:true,login:enabled};
      if(typeof config?.consentVersion==='string'&&config.consentVersion)status.consentVersion=config.consentVersion;
      return reply(res,200,status);
    }
    return handle(req,res);
  };
}
(async()=>{
  await check();
  const handler=await (kind==='id'?identity():api());
  const server=http.createServer({requestTimeout:20000,headersTimeout:10000},(req,res)=>{
    handler(req,res).catch(()=>{if(!res.headersSent)reply(res,503,{error:'unavailable'});else res.destroy()});
  });
  server.listen({fd:3});
  process.on('SIGTERM',()=>server.close(()=>pool.end()));
})().catch(()=>{console.error('Database service failed to start');process.exitCode=1;pool.end()});
