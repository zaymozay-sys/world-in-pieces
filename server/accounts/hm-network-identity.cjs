'use strict';
// Adapter for the existing HM identity service. No email/password or client profile.
const http=require('node:http');
function identify(token,scope){
 if(scope!=='hm'||typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return Promise.resolve(null);
 return new Promise((resolve,reject)=>{
  const req=http.request({socketPath:'/run/wip-id-hm.sock',path:'/identify',method:'POST',agent:false,signal:AbortSignal.timeout(11000)},res=>{
   let body='';res.setEncoding('utf8');
   res.on('data',chunk=>{body+=chunk;if(body.length>4096)res.destroy(Error('identity response too large'));});
   res.on('error',reject);
   res.on('end',()=>{if(res.statusCode===401)return resolve(null);if(res.statusCode!==200)return reject(Error('identity unavailable'));try{const value=JSON.parse(body).value;if(value==null)return resolve(null);if(typeof value!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(value))return reject(Error('identity format'));resolve(value);}catch(e){reject(e);}});
  });
  req.on('error',reject);req.end(JSON.stringify({token}));
 });
}
module.exports={identify};
