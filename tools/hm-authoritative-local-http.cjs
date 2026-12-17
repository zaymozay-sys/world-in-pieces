'use strict';
// QA-only loopback transport. No external bind, real accounts or deployment.
// One pre-created match, synthetic bearer tokens, in-memory record.
const {createServer}=require('node:http'),{randomBytes}=require('node:crypto');
const {createHMCoreCandidate}=require('./hm-authoritative-core.cjs');
async function startLocalQA({profiles,seed=1,clock=Date.now}){
 const {rules,server:adapter}=createHMCoreCandidate(async id=>profiles[id]);
 let record=await adapter.create({matchId:'local-hm-qa',leftId:'qa-left',rightId:'qa-right',seed,nowMs:clock()});
 const tokens=Object.fromEntries(['qa-left','qa-right'].map(id=>[id,randomBytes(32).toString('hex')]));
 function send(res,status,data){res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));}
 function expiry(now){
  if(record.state.result||now<record.state.clock.deadlineMs)return;
  const r=rules.expireTurn(record.state,{side:record.state.turn,revision:record.state.revision},now);
  if(r.ok)record={...record,state:JSON.parse(JSON.stringify(r.state))};
 }
 const http=createServer(async(req,res)=>{
  try{
   const auth=req.headers.authorization,actor=Object.keys(tokens).find(id=>auth==='Bearer '+tokens[id]);
   if(!actor)return send(res,401,{error:'unauthorized'});
   if(req.method==='GET'&&req.url==='/qa/view'){expiry(clock());return send(res,200,{view:adapter.view(record,actor)});}
   if(req.method!=='POST'||req.url!=='/qa/command')return send(res,404,{error:'not-found'});
   const chunks=[];let size=0;
   for await(const chunk of req){size+=chunk.length;if(size>2048)return send(res,413,{error:'too-large'});chunks.push(chunk);}
   const now=clock();expiry(now);
   // No await between record read and commit: same process serializes mutations.
   const out=adapter.apply(record,actor,Buffer.concat(chunks).toString('utf8'),now);
   if(out.ok)record=out.record;
   return send(res,out.ok?200:409,{receipt:out.receipt||null,reason:out.reason||null,view:adapter.view(record,actor)});
  }catch{return send(res,500,{error:'internal'});}
 });
 await new Promise((resolve,reject)=>{http.once('error',reject);http.listen(0,'127.0.0.1',resolve);});
 return Object.freeze({url:'http://127.0.0.1:'+http.address().port,tokens,matchId:record.matchId,ruleId:rules.ruleId,stop:()=>new Promise(resolve=>http.close(resolve))});
}
module.exports={startLocalQA};
