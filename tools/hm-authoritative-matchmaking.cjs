'use strict';
// Isolated, in-memory, unrated QA matchmaking. No uploaded cloud saves or live routing.
const {randomBytes}=require('node:crypto');
const {createHMCoreCandidate}=require('./hm-authoritative-core.cjs');
const {assembleCard}=require('./hm-authoritative-card.cjs');
const valid=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(id);
const clone=x=>JSON.parse(JSON.stringify(x));
const fail=(status,reason)=>({status,body:{reason}});
const ok=body=>({status:200,body});
function createMatchmakingQA({identify,loadTrustedProfile,clock=Date.now,origin='https://wipgame.ru',storage=null}={}){
 if(typeof identify!=='function'||typeof loadTrustedProfile!=='function')throw Error('QA dependencies required');
 const queue=new Map(),invites=new Map(),rooms=new Map(),byAccount=new Map();
 if(storage&&typeof storage.transact!=='function')throw Error('Invalid QA storage');
 const restored=createHMCoreCandidate(async()=>{throw Error('No profile reload');});
 function snapshot(){return {version:1,queue:[...queue],invites:[...invites],rooms:[...rooms].map(([id,r])=>[id,r.record]),byAccount:[...byAccount]};}
 function restore(s){
  if(!s||s.version!==1||!['queue','invites','rooms','byAccount'].every(k=>Array.isArray(s[k])))throw Error('Invalid QA snapshot');
  for(const m of [queue,invites,rooms,byAccount])m.clear();
  for(const [id,r] of s.rooms){if(r.matchId!==id||r.state?.ruleId!==restored.rules.ruleId)throw Error('QA rule mismatch');rooms.set(id,{...restored,record:r});}
  for(const [id,v] of s.queue)queue.set(id,v);
  for(const [id,v] of s.invites)invites.set(id,v);
  for(const [id,v] of s.byAccount){const r=rooms.get(v);if(!r||!Object.values(r.record.players).includes(id))throw Error('Invalid QA account binding');byAccount.set(id,v);}
 }
 let serial=Promise.resolve();
 const run=fn=>{const p=serial.then(fn);serial=p.catch(()=>{});return p;};
 function clean(now){
  for(const [a,q] of queue)if(q.expires<=now)queue.delete(a);
  for(const [k,i] of invites)if(i.expires<=now)invites.delete(k);
 }
 function removeWaiting(actor){
  queue.delete(actor);for(const [key,i] of invites)if(i.actor===actor)invites.delete(key);
 }
 function waiting(actor){
  const invite=[...invites].find(([,i])=>i.actor===actor);
  return queue.has(actor)?{state:'queued'}:invite?{state:'invited',code:invite[0],expiresAt:invite[1].expires}:{state:'idle'};
 }
 function expire(room,now){
  const state=room.record.state;
  if(state.result||now<state.clock.deadlineMs)return;
  const out=room.rules.expireTurn(state,{side:state.turn,revision:state.revision},now);
  if(out.ok)room.record={...room.record,state:clone(out.state)};
 }
 function roomFor(actor){return rooms.get(byAccount.get(actor));}
 function describe(actor,now){
  const room=roomFor(actor);
  if(!room)return waiting(actor);
  expire(room,now);
  const view=room.server.view(room.record,actor);
  const other=room.record.players[view.you==='left'?'right':'left'];
  const offer=room.record.rematch;
  const available=!!view.result&&byAccount.get(other)===room.record.matchId;
  const rematch=available&&offer&&offer.expires>now?{mine:offer.actor===actor,opponent:offer.actor===other,expiresAt:offer.expires}:null;
  return {state:view.result?'finished':'matched',mode:'qa-unrated',view,...(view.result?{rematchAvailable:available,rematch}:{})};
 }
 async function profile(actor){
  const p=await loadTrustedProfile(actor);
  if(!p)return null;
  const safe=clone(p);assembleCard(safe);return safe;
 }
 async function pair(a,b,pa,pb,now){
  if(a===b||byAccount.has(a)||byAccount.has(b)||rooms.size>=128)return false;
  // Pin both server-owned loadouts for this match. No client card or level.
  const profiles=new Map([[a,pa],[b,pb]]);
  const {rules,server}=createHMCoreCandidate(async id=>profiles.get(id));
  const matchId='hmqa-'+randomBytes(16).toString('hex'),seed=randomBytes(4).readUInt32BE()||1;
  const record=await server.create({matchId,leftId:a,rightId:b,seed,nowMs:now});
  rooms.set(matchId,{rules,server,record});byAccount.set(a,matchId);byAccount.set(b,matchId);
  removeWaiting(a);removeWaiting(b);return true;
 }
 async function dispatch(actor,route,input){
  const now=clock();clean(now);
  const room=roomFor(actor);if(room)expire(room,now);
  if(route==='GET /qa/hm/status')return ok(describe(actor,now));
  if(route==='POST /qa/hm/command'){
   if(!room)return fail(409,'no-match');
   const out=room.server.apply(room.record,actor,JSON.stringify(input),now);
   if(out.ok)room.record=out.record;
   return {status:out.ok?200:409,body:{receipt:out.receipt||null,reason:out.reason||null,view:room.server.view(room.record,actor)}};
  }
  const keys=Object.keys(input);
  if(route==='POST /qa/hm/rematch'){
   if(keys.length!==1||!valid(input.matchId))return fail(400,'invalid-input');
  }else if(route==='POST /qa/hm/accept'){
   if(keys.length!==1||typeof input.code!=='string'||!/^[a-f0-9]{32}$/.test(input.code))return fail(400,'invalid-input');
  }else if(keys.length)return fail(400,'invalid-input');
  if(route==='POST /qa/hm/rematch'){
   if(!room||room.record.matchId!==input.matchId||!room.record.state.result)return fail(409,'rematch-unavailable');
   const other=Object.values(room.record.players).find(id=>id!==actor);
   if(byAccount.get(other)!==room.record.matchId)return fail(409,'rematch-unavailable');
   const offer=room.record.rematch;
   if(!offer||offer.expires<=now){
    room.record={...room.record,rematch:{actor,expires:now+60000}};
    return ok(describe(actor,now));
   }
   if(offer.actor===actor)return ok(describe(actor,now));
   // Both must still be eligible; profiles are loaded on the server again.
   const [pa,pb]=await Promise.all([profile(other),profile(actor)]);
   if(!pa||!pb||Math.abs(pa.level-pb.level)>5)return fail(409,'rematch-ineligible');
   if(offer.expires<=clock())return fail(409,'rematch-expired');
   const previous=room.record.matchId;
   // Build the fresh room before dropping the old binding; failure leaves old match intact.
   const profiles=new Map([[other,pa],[actor,pb]]);
   const {rules,server}=createHMCoreCandidate(async id=>profiles.get(id));
   const matchId='hmqa-'+randomBytes(16).toString('hex'),seed=randomBytes(4).readUInt32BE()||1;
   // Reverse the previous sides rather than giving the proposer a fixed side.
   const leftId=room.record.players.right,rightId=room.record.players.left;
   const record=await server.create({matchId,leftId,rightId,seed,nowMs:clock()});
   rooms.delete(previous);rooms.set(matchId,{rules,server,record});
   byAccount.set(leftId,matchId);byAccount.set(rightId,matchId);
   removeWaiting(leftId);removeWaiting(rightId);
   return ok(describe(actor,clock()));
  }
  if(route==='POST /qa/hm/leave'){
   if(room&&!room.record.state.result)return fail(409,'active-match');
   if(room){const id=byAccount.get(actor);byAccount.delete(actor);if(!Object.values(room.record.players).some(a=>byAccount.get(a)===id))rooms.delete(id);}
   removeWaiting(actor);return ok({state:'idle'});
  }
  if(room)return fail(409,'active-match');
  if(route==='POST /qa/hm/queue'){
   if(queue.has(actor))return ok(describe(actor,now));
   const p=await profile(actor);if(!p)return fail(403,'no-trusted-profile');
   // Select the closest eligible queued level, preserving arrival order on ties.
   let best=null,dist=6;
   for(const [a,q] of queue){const delta=Math.abs(q.profile.level-p.level);if(a!==actor&&delta<dist){best=[a,q];dist=delta;}}
   if(best){if(!await pair(best[0],actor,best[1].profile,p,clock()))return fail(503,'capacity');return ok(describe(actor,clock()));}
   if(queue.size>=256)return fail(503,'capacity');
   removeWaiting(actor);queue.set(actor,{profile:p,expires:clock()+20000});return ok({state:'queued'});
  }
  if(route==='POST /qa/hm/invite'){
   const previous=waiting(actor);if(previous.state==='invited')return ok(previous);
   const p=await profile(actor);if(!p)return fail(403,'no-trusted-profile');
   if(invites.size>=256)return fail(503,'capacity');
   removeWaiting(actor);const code=randomBytes(16).toString('hex'),expires=clock()+300000;
   invites.set(code,{actor,profile:p,expires});return ok({state:'invited',code,expiresAt:expires});
  }
  if(route==='POST /qa/hm/accept'){
   const i=invites.get(input.code);if(!i||i.actor===actor||byAccount.has(i.actor))return fail(409,'invalid-invite');
   const p=await profile(actor);if(!p)return fail(403,'no-trusted-profile');
   if(i.expires<=clock())return fail(409,'invalid-invite');
   if(Math.abs(i.profile.level-p.level)>5)return fail(409,'level-gap');
   if(!await pair(i.actor,actor,i.profile,p,clock()))return fail(503,'capacity');
   return ok(describe(actor,clock()));
  }
  return fail(404,'route');
 }
 const routes=new Set(['GET /qa/hm/status','POST /qa/hm/queue','POST /qa/hm/invite','POST /qa/hm/accept','POST /qa/hm/leave','POST /qa/hm/command','POST /qa/hm/rematch']);
 // Called by a future trusted HTTP router; cookies and origin come from request headers.
 async function request({method,path,headers={},raw=''}={}){
  const route=method+' '+path;if(!routes.has(route))return fail(404,'route');
  if((headers.origin&&headers.origin!==origin)||(method==='POST'&&headers.origin!==origin))return fail(403,'origin');
  if(method==='POST'&&headers['content-type']?.split(';')[0]!=='application/json')return fail(415,'content-type');
  const cookies=(typeof headers.cookie==='string'?headers.cookie:'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('__Host-wip='));
  const token=cookies.length===1?cookies[0].slice(11):null;
  if(!token||!/^[a-f0-9]{64}$/.test(token))return fail(401,'unauthorized');
  let input={};
  if(method==='POST'){if(typeof raw!=='string'||Buffer.byteLength(raw)>2048)return fail(413,'size');try{input=JSON.parse(raw);}catch{return fail(400,'json');}if(!input||Object.getPrototypeOf(input)!==Object.prototype)return fail(400,'invalid-input');}
  try{
   return await run(async()=>{const actor=await identify(token,'hm');if(!valid(actor))return fail(401,'unauthorized');if(!storage)return dispatch(actor,route,input);
    return storage.transact(async saved=>{restore(saved);const response=await dispatch(actor,route,input);return {response,snapshot:snapshot()};},{actor,route});});
  }catch{return fail(503,'unavailable');}
 }
 async function tick(){
  return run(async()=>{
   const advance=()=>{const now=clock();clean(now);for(const room of rooms.values())expire(room,now);};
   if(!storage){advance();return;}
   return storage.transact(async saved=>{restore(saved);advance();return {response:null,snapshot:snapshot()};});
  });
 }
 return Object.freeze({request,tick});
}
module.exports={createMatchmakingQA};
