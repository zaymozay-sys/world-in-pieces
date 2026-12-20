'use strict';
// HTTP bridge. Inject the existing authoritative matchmaking instance;
// do not start until trusted profiles and persistent storage are wired.
const http=require('node:http');
function createHTTP(matchmaking,{origin='https://wipgame.ru',heroHandler=null}={}){
 if(typeof matchmaking?.request!=='function'||typeof matchmaking?.tick!=='function')throw Error('matchmaking required');
 const server=http.createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
  const send=(status,body)=>{if(res.destroyed)return;res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));};
  try{
   if(req.headers.host!==new URL(origin).host)return send(403,{reason:'host'});
   if(!(heroHandler&&['/qa/hm/hero','/qa/hm/campaign'].includes(req.url))&&!/^\/qa\/hm\/(status|history|queue|invite|accept|leave|command|rematch)$/.test(req.url))return send(404,{reason:'route'});
   if(!['GET','POST'].includes(req.method))return send(405,{reason:'method'});
   let bytes=0;const chunks=[];
   for await(const chunk of req){bytes+=chunk.length;if(bytes>(req.url==='/qa/hm/campaign'?1048576:2048)){send(413,{reason:'size'});return;}chunks.push(chunk);}
   const handler=heroHandler&&['/qa/hm/hero','/qa/hm/campaign'].includes(req.url)?heroHandler:matchmaking.request;
   const result=await handler({method:req.method,path:req.url,headers:req.headers,raw:Buffer.concat(chunks).toString('utf8')});
   send(result.status,result.body?.view?{...result.body,serverTimeMs:Date.now()}:result.body);
  }catch{if(!res.headersSent)send(503,{reason:'unavailable'});else res.destroy();}
 });
 let ticking=false;
 const timer=setInterval(async()=>{if(ticking)return;ticking=true;try{await matchmaking.tick();}catch{console.error('HM matchmaking tick failed');}finally{ticking=false;}},1000);
 timer.unref();server.once('close',()=>clearInterval(timer));
 return server;
}
module.exports={createHTTP};

