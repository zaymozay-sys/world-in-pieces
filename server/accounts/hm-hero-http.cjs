'use strict';
// Same identity cookie, origin and size contract as the existing arena API.
function createHeroHandler({store,identify,origin}){
 if(!store||typeof identify!=='function')throw Error('configuration');
 const reply=(status,body)=>({status,body});
 return async function request({method,path,headers={},raw=''}){
  if(path!=='/qa/hm/hero'||!['GET','POST'].includes(method))return reply(404,{reason:'route'});
  if((headers.origin&&headers.origin!==origin)||(method==='POST'&&headers.origin!==origin))return reply(403,{reason:'origin'});
  if(method==='POST'&&headers['content-type']?.split(';')[0]!=='application/json')return reply(415,{reason:'content-type'});
  const cookies=(typeof headers.cookie==='string'?headers.cookie:'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('__Host-wip='));
  const token=cookies.length===1?cookies[0].slice(11):null;
  if(!token||! /^[a-f0-9]{64}$/.test(token))return reply(401,{reason:'unauthorized'});
  try{
   const account=await identify(token,'hm');
   if(typeof account!=='string'||! /^[A-Za-z0-9_-]{1,80}$/.test(account))return reply(401,{reason:'unauthorized'});
   if(method==='GET')return reply(200,{character:await store.load(account)});
   if(typeof raw!=='string'||Buffer.byteLength(raw)>2048)return reply(413,{reason:'size'});
   let input;try{input=JSON.parse(raw);}catch{return reply(400,{reason:'json'});}
   if(input&&Object.hasOwn(input,'kind'))return reply(200,await store.action(account,input));
   const result=await store.create(account,input);
   return reply(result.created?201:200,result);
  }catch(e){
   if(['hero-busy','no-hero','stale-revision','request-conflict'].includes(e.message))return reply(409,{reason:e.message});
   if(['invalid-hero','invalid-action'].includes(e.message))return reply(400,{reason:e.message});
   if(e.message==='hero-exists')return reply(409,{reason:e.message});
   return reply(503,{reason:'unavailable'});
  }
 };
}
module.exports={createHeroHandler};
