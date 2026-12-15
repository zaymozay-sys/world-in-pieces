'use strict';
const http=require('node:http');
const {Pool}=require('pg');
const login=require('./login.cjs');
const createAPI=require('./api.cjs');
const [kind,game]=process.argv.slice(2);
if(!['id','api'].includes(kind)||!['hm','psr'].includes(game)||process.env.LISTEN_PID!==String(process.pid)||process.env.LISTEN_FDS!=='1')throw Error('invalid service');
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
  // The public API has no request/verify handlers until SMTP is configured.
  const auth=login(pool,require('node:crypto').randomBytes(32),async()=>{throw Error('disabled')});
  return async(req,res)=>{
    if(req.method!=='POST')return reply(res,404,{});
    let body='';
    for await(const chunk of req){body+=chunk;if(body.length>2048)throw Error('invalid')}
    const {token,target,account}=JSON.parse(body);
    if(req.url==='/ready'){await check();return reply(res,200,{value:game})}
    const owner=await auth.identify(token,game);
    if(req.url==='/identify')return reply(res,200,{value:owner});
    if(!owner||owner!==account)return reply(res,401,{});
    if(req.url==='/devices')return reply(res,200,{value:await auth.devices(token,game,owner)});
    if(req.url==='/revoke')return reply(res,200,{value:await auth.revoke(token,game,owner,target)});
    reply(res,404,{});
  };
}
function rpc(method,token,scope,account,target){
  if(scope!==game)throw Error('scope');
  return new Promise((resolve,reject)=>{
    const request=http.request({socketPath:'/run/wip-id-'+game+'.sock',path:'/'+method,method:'POST',
      agent:false,signal:AbortSignal.timeout(8000)},response=>{
      let text='';
      response.on('data',c=>text+=c).on('error',reject).on('end',()=>{
        if(response.statusCode!==200)return reject(Error(response.statusCode===401?'unauthorized':'identity'));
        try{resolve(JSON.parse(text).value)}catch(e){reject(e)}
      });
    });
    request.on('error',reject);
    request.end(JSON.stringify({token,account,target}));
  });
}
async function api(){
  const handle=await createAPI(pool,game,{
    identify:rpc.bind(null,'identify'),devices:rpc.bind(null,'devices'),revoke:rpc.bind(null,'revoke')
  });
  return async(req,res)=>{
    if(req.method==='GET'&&req.url==='/api/v1/status'){
      await check();
      if(await rpc('ready',null,game)!==game)throw Error('identity');
      return reply(res,200,{game,ready:true,login:false});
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
