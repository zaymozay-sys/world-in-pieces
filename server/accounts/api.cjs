'use strict';
const cloud=require('./cloud.cjs');
const errors=new Map([
 ['unauthorized',401],['account_changed',403],['revision_conflict',409],
 ['missing_revision',404],['invalid_revision',400],['invalid_size',413],
 ['invalid_profile',422],['invalid_key',422],['battle_in_progress',422]
]);
const limit=2*1024*1024+1024;
async function body(req){
  let length=0;
  const chunks=[];
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    length+=chunk.length;
    if(length>limit){req.resume();throw Error('invalid_size')}
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}
module.exports=async function createAPI(pool,game,identify){
  if(typeof identify!=='function')throw Error('configuration');
  const store=await cloud(pool,game,async owner=>owner);
  const origin=game==='hm'?'https://wipgame.ru':'https://wiparena.ru';
  return async function handle(req,res){
    function send(status,data){
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
      res.end(JSON.stringify(data));
    }
    try{
      if(req.headers.origin && req.headers.origin!==origin)return send(403,{error:'origin'});
      if(req.method!=='GET' && req.headers.origin!==origin)return send(403,{error:'origin'});
      const token=(req.headers.cookie||'').split(/; */).find(x=>x.startsWith('__Host-wip='))?.slice(11);
      if(!token || !/^[a-f0-9]{64}$/.test(token))return send(401,{error:'unauthorized'});
      const account=await identify(token,game);
      if(!account)return send(401,{error:'unauthorized'});
      const route=req.method+' '+req.url;
      if(route==='GET /api/v1/save')return send(200,{account,save:await store.latest(account)});
      if(route==='GET /api/v1/history')return send(200,{account,history:await store.history(account)});
      if(!['PUT /api/v1/save','POST /api/v1/restore'].includes(route))return send(404,{error:'route'});
      if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(415,{error:'content_type'});
      const input=await body(req);
      if(input?.account!==account)return send(403,{error:'account_changed'});
      const revision=req.method==='PUT'
        ?await store.save(account,input.expected,input.profile)
        :await store.restore(account,input.expected,input.source);
      send(200,{account,revision});
    }catch(e){
      if(e instanceof SyntaxError)return send(400,{error:'json'});
      if(errors.has(e.message))return send(errors.get(e.message),{error:e.message});
      send(503,{error:'unavailable'});
    }
  };
};
