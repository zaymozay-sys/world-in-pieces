'use strict';
const cloud=require('./cloud.cjs');
const errors=new Map([
 ['limit',429],['invalid',400],['delivery',503],['invalid_target',400],['unauthorized',401],['account_changed',403],['revision_conflict',409],
 ['missing_revision',404],['invalid_revision',400],['invalid_size',413],['consent_required',400],
 ['invalid_profile',422],['invalid_key',422],['battle_in_progress',422]
]);
const limit=2*1024*1024+1024;
async function body(req,max=limit){
  let length=0;
  const chunks=[];
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    length+=chunk.length;
    if(length>max){req.resume();throw Error('invalid_size')}
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}
module.exports=async function createAPI(pool,game,identify,sessions){
  if(typeof identify==='object'&&identify){sessions=identify;identify=sessions.identify}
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
      if(game==='hm'&&req.method==='GET'&&req.url==='/api/v1/winter-ready'&&/^[a-f0-9]{64}$/.test(process.env.HM_WINTER_HASH||'')){
        await pool.query('SELECT nickname FROM cloud_v1.winter27 LIMIT 0');
        return send(200,{winter:true});
      }
      if(req.method==='POST'&&['/api/v1/request','/api/v1/verify'].includes(req.url)){
        if(!sessions?.request||!sessions?.verify)return send(503,{error:'unavailable'});
        if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(415,{error:'content_type'});
        const input=await body(req,2048);
        if(req.url==='/api/v1/request'){
          const challenge=await sessions.request(input?.email,game);
          return send(202,{challenge});
        }
        const secret=await sessions.verify(input?.challenge,game,input?.code,req.headers['user-agent'],input?.consent);
        if(!secret)return send(400,{error:'invalid_code'});
        res.setHeader('Set-Cookie','__Host-wip='+secret+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000');
        return send(200,{verified:true});
      }
      const token=(req.headers.cookie||'').split(/; */).find(x=>x.startsWith('__Host-wip='))?.slice(11);
      if(!token || !/^[a-f0-9]{64}$/.test(token))return send(401,{error:'unauthorized'});
      const account=await identify(token,game);
      if(!account)return send(401,{error:'unauthorized'});
      const route=req.method+' '+req.url;
      const winter=game==='hm'&&/^[a-f0-9]{64}$/.test(process.env.HM_WINTER_HASH||'');
      if(winter && route==='POST /api/v1/winter'){
        if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(415,{error:'content_type'});
        const data=await body(req,1024);
        const key=data?.key;
        if(typeof key!=='string'||require('node:crypto').createHash('sha256').update(key).digest('hex')!==process.env.HM_WINTER_HASH)return send(403,{error:'link'});
        if(Date.now()>=Date.parse('2027-02-01T00:00:00+03:00'))return send(410,{error:'expired'});
        const {gender,nickname}=data;
        if(!['m','f'].includes(gender)||typeof nickname!=='string'||!nickname.trim()||!/^[-_\p{L}\p{N} ]{1,16}$/u.test(nickname))return send(400,{error:'invalid'});
        if(await store.latest(account))return send(409,{error:'existing'});
        await pool.query('INSERT INTO cloud_v1.winter27(owner_id,gender,nickname) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[account,gender,nickname.trim()]);
        const {rows:[gift]}=await pool.query('SELECT gender,nickname FROM cloud_v1.winter27 WHERE owner_id=$1',[account]);
        if(gift?.gender!==gender)return send(409,{error:gift?'claimed':'taken'});
        return send(200,{gift});
      }
      if(route==='GET /api/v1/save'){
        const result={account,save:await store.latest(account)};
        // An expired or disabled invitation must not revoke an existing portrait.
        if(game==='hm'){
          try{
            const {rows:[gift]}=await pool.query('SELECT gender,nickname FROM cloud_v1.winter27 WHERE owner_id=$1',[account]);
            if(gift)result.winter=gift;
          }catch(err){if(err.code!=='42P01')console.error('Winter portrait unavailable')}
        }
        return send(200,result);
      }
      if(route==='GET /api/v1/history')return send(200,{account,history:await store.history(account)});
      if(route==='GET /api/v1/devices'&&sessions)return send(200,{account,...await sessions.devices(token,game,account)});
      if(route==='POST /api/v1/logout'){
        if(!sessions?.logout)return send(503,{error:'unavailable'});
        await sessions.logout(token,game);
        res.setHeader('Set-Cookie','__Host-wip=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0');
        return send(200,{loggedOut:true});
      }
      if(/^GET \/api\/v1\/history\/[1-9][0-9]*$/.test(route)){
        const save=await store.version(account,Number(req.url.split('/').pop()));
        if(!save)throw Error('missing_revision');
        return send(200,{account,save});
      }
      if(!['POST /api/v1/revoke','PUT /api/v1/save','POST /api/v1/restore'].includes(route))return send(404,{error:'route'});
      if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(415,{error:'content_type'});
      const input=await body(req);
      if(input?.account!==account)return send(403,{error:'account_changed'});
      if(route==='POST /api/v1/revoke'){
        if(!sessions)return send(503,{error:'unavailable'});
        const revoked=await sessions.revoke(token,game,account,input.target);
        if(input.target==='current')res.setHeader('Set-Cookie','__Host-wip=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0');
        return send(200,{account,revoked});
      }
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
