'use strict';
// QA-only loopback transport. No external bind, real accounts or deployment.
// One pre-created match, synthetic bearer tokens, optional QA SQLite record.
const {createServer}=require('node:http'),{randomBytes}=require('node:crypto');
const {createHMCoreCandidate}=require('./hm-authoritative-core.cjs');
const fs=require('node:fs'),path=require('node:path');
const artFiles=["art/gems/board.webp","art/gems/emerald.webp","art/gems/onyx.webp","art/gems/ruby.webp","art/gems/sapphire.webp","art/heroes/dwarf-m-portrait.webp","art/heroes/elf-m-portrait.webp","art/heroes/human-m-portrait.webp","art/heroes/lizard-m-portrait.webp","art/spells/chaos.webp","art/spells/fire.webp","art/spells/fury.webp","art/spells/heal.webp","art/spells/lightning.webp","art/spells/mirror.webp","art/spells/pierce.webp","art/spells/sacrifice.webp","art/spells/square.webp","art/spells/strike.webp","art/spells/temper.webp","art/spells/tide.webp","art/spells/transmute.webp","art/ui/bg-arena.webp"];
const browserFiles=Object.freeze({
 ...Object.fromEntries(artFiles.map(file=>['/'+file,[file,'image/webp']])) ,
 ...Object.fromEntries(['vow','resonance','wind','venom'].flatMap(id=>(id==='venom'?['.webp']:['.webp','-art.webp']).map(suffix=>{const f='art/spells/ability-'+id+suffix;return ['/'+f,[f,'image/webp']];}))),
 '/qa/browser':['tools/qa-hm-browser.html','text/html'],
 '/qa/lobby':['tools/qa-hm-browser.html','text/html'],
 '/qa/browser.css':['tools/qa-hm-browser.css','text/css'],
 '/qa/browser.js':['js/qa-hm-browser.js','text/javascript'],
 '/css/style.css':['css/style.css','text/css'],
 '/css/battle-dock.css':['css/battle-dock.css','text/css'],
 '/js/i18n.js':['js/i18n.js','text/javascript'],
 '/js/gems.js':['js/gems.js','text/javascript'],
 '/js/authoritative-live-qa.js':['js/authoritative-live-qa.js','text/javascript']
});
async function startLocalQA({profiles,seed=1,clock=Date.now,browser=false,database=null,testCommitHook=null,tacticalProfile=null,testReady=false}){
 if(tacticalProfile!==null&&(!['flat','progress'].includes(tacticalProfile)||database))throw Error('Tactical loopback fixture only, no persistent store');
 if(testReady&&(!tacticalProfile||!browser))throw Error('Ready charge only for tactical browser fixture');
 const {rules,server:adapter}=tacticalProfile?require('./hm-tactical-server.cjs').createTacticalServer(async id=>profiles[id],tacticalProfile):createHMCoreCandidate(async id=>profiles[id]);
 const store=database?require('./hm-authoritative-qa-store.cjs').openQAStore(database):null;
 let record,tokens=null,hashes=null;
 try{
  const saved=store?.load();
  if(saved){record=saved.record;hashes=saved.hashes;if(record.state.ruleId!==rules.ruleId)throw Error('QA rule version mismatch');}
  else{
   record=await adapter.create({matchId:'local-hm-qa',leftId:'qa-left',rightId:'qa-right',seed,nowMs:clock()});
   if(testReady){record.state.turn='left';record.state.fighters.left.charge=15;}
   tokens=Object.fromEntries(['qa-left','qa-right'].map(id=>[id,randomBytes(32).toString('hex')]));
   if(store){store.initialize(record,tokens);hashes=store.load().hashes;}
  }
 }catch(e){store?.close();throw e;}
 function commit(next){
  if(testCommitHook)testCommitHook('before',next.state.revision);
  if(store)store.commit(record.state.revision,next);
  if(testCommitHook)testCommitHook('after',next.state.revision);
  record=next;
 }
 function send(res,status,data){res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));}
 function expiry(now){
  if(record.state.result||now<record.state.clock.deadlineMs)return;
  const r=adapter.expire(record,now);
  if(r.ok)commit(r.record);
 }
 const http=createServer(async(req,res)=>{
  try{
   if(browser&&req.method==='GET'&&Object.hasOwn(browserFiles,req.url)){
    const [file,mime]=browserFiles[req.url];
    const data=fs.readFileSync(path.join(__dirname,'..',file));
    res.writeHead(200,{'content-type':mime.startsWith('image/')?mime:mime+'; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'"});
    return res.end(data);
   }
   const auth=req.headers.authorization,actor=store?store.actor(auth,hashes):Object.keys(tokens).find(id=>auth==='Bearer '+tokens[id]);
   if(!actor)return send(res,401,{error:'unauthorized'});
   if(req.method==='GET'&&req.url==='/qa/view'){if(store)record=store.load().record;expiry(clock());return send(res,200,{view:adapter.view(record,actor)});}
   if(req.method!=='POST'||req.url!=='/qa/command')return send(res,404,{error:'not-found'});
   const chunks=[];let size=0;
   for await(const chunk of req){size+=chunk.length;if(size>2048)return send(res,413,{error:'too-large'});chunks.push(chunk);}
   if(store)record=store.load().record;
   const now=clock();expiry(now);
   // No await between record read and commit: same process serializes mutations.
   const out=adapter.apply(record,actor,Buffer.concat(chunks).toString('utf8'),now);
   if(out.ok&&!out.duplicate)commit(out.record);
   return send(res,out.ok?200:409,{receipt:out.receipt||null,reason:out.reason||null,view:adapter.view(record,actor)});
  }catch{return send(res,500,{error:'internal'});}
 });
 try{await new Promise((resolve,reject)=>{http.once('error',reject);http.listen(0,'127.0.0.1',resolve);});}catch(e){store?.close();throw e;}
 return Object.freeze({url:'http://127.0.0.1:'+http.address().port,tokens,matchId:record.matchId,ruleId:rules.ruleId,stop:()=>new Promise((resolve,reject)=>http.close(err=>{try{store?.close();}catch(e){return reject(e);}if(err)reject(err);else resolve();}))});
}
// Separate loopback lobby fixture; no public cookies or real login.
async function startLobbyQA({profiles,clock=Date.now,tacticalProfile=null}){
 if(tacticalProfile!==null&&!['flat','progress'].includes(tacticalProfile))throw Error('Invalid tactical profile');
 const {createMatchmakingQA}=require('./hm-authoritative-matchmaking.cjs');
 const tokens=Object.fromEntries(Object.keys(profiles).map(id=>[id,randomBytes(32).toString('hex')]));
 let origin,service;
 const http=createServer(async(req,res)=>{
  function send(status,body){res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(body));}
  try{
   const pathname=new URL(req.url,origin).pathname;
   if(req.method==='GET'&&Object.hasOwn(browserFiles,pathname)&&pathname!=='/qa/browser'&&(req.url===pathname||pathname==='/qa/lobby')){
    const [file,mime]=browserFiles[pathname];
    res.writeHead(200,{'content-type':mime.startsWith('image/')?mime:mime+'; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'"});
    return res.end(fs.readFileSync(path.join(__dirname,'..',file)));
   }
   if(!req.url.startsWith('/qa/hm/'))return send(404,{reason:'route'});
   const auth=req.headers.authorization||'',key=auth.startsWith('Bearer ')?auth.slice(7):'';
   // Only synthetic fixture keys are mapped to the existing cookie-shaped boundary.
   if(!Object.values(tokens).includes(key))return send(401,{reason:'unauthorized'});
   const chunks=[];let size=0;
   for await(const chunk of req){size+=chunk.length;if(size>2048)return send(413,{reason:'size'});chunks.push(chunk);}
   const out=await service.request({method:req.method,path:req.url,headers:{cookie:'__Host-wip='+key,origin:req.headers.origin,'content-type':req.headers['content-type']},raw:Buffer.concat(chunks).toString('utf8')});
   send(out.status,out.body);
  }catch{send(500,{reason:'internal'});}
 });
 await new Promise((resolve,reject)=>{http.once('error',reject);http.listen(0,'127.0.0.1',resolve);});
 origin='http://127.0.0.1:'+http.address().port;
 service=createMatchmakingQA({origin,clock,tacticalProfile,identify:async t=>Object.keys(tokens).find(id=>tokens[id]===t),loadTrustedProfile:async id=>profiles[id]});
 return Object.freeze({url:origin,tokens,stop:()=>new Promise(resolve=>http.close(resolve))});
}
module.exports={startLocalQA,startLobbyQA,browserFiles};
