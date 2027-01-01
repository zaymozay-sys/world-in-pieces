'use strict';
// Unrated HM matchmaking. Cards are built by the server from authenticated campaign snapshots.
const {randomBytes}=require('node:crypto');
const {createHMCoreCandidate}=require('./hm-authoritative-core.cjs');
const {assembleCard}=require('./hm-authoritative-card.cjs');
const valid=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(id);
const clone=x=>JSON.parse(JSON.stringify(x));
const fail=(status,reason)=>({status,body:{reason}});
const ok=body=>({status:200,body});
function createMatchmakingQA({identify,loadTrustedProfile,clock=Date.now,origin='https://wipgame.ru',storage=null,tacticalProfile=null,restrictedStage=false}={}){
 const stageOrigin=restrictedStage===true&&storage&&typeof origin==='string'&&/^https:\/\/[^/]+$/.test(origin);
 if(tacticalProfile!==null&&(!['flat','progress'].includes(tacticalProfile)||(storage&&!require('./hm-authoritative-pg-rows.cjs').tacticalStoreMatches(storage,tacticalProfile))||(!stageOrigin&&!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))))throw Error('Tactical matchmaking requires loopback or restricted HTTPS stage and matching isolated QA storage');
 const candidate=load=>tacticalProfile?require('./hm-tactical-server.cjs').createTacticalServer(load,tacticalProfile,storage?.arenaItems===true):createHMCoreCandidate(load);
 if(typeof identify!=='function'||typeof loadTrustedProfile!=='function')throw Error('QA dependencies required');
 const queue=new Map(),invites=new Map(),rooms=new Map(),byAccount=new Map(),history=new Map();
 if(storage&&typeof storage.transact!=='function')throw Error('Invalid QA storage');
 const restored=candidate(async()=>{throw Error('No profile reload');});
 function snapshot(){return {version:1,queue:[...queue],invites:[...invites],rooms:[...rooms].map(([id,r])=>[id,r.record]),byAccount:[...byAccount],history:[...history]};}
 let otherRooms=0,otherActors=new Set();
 function restore(s){
  if(!s||s.version!==1||!['queue','invites','rooms','byAccount'].every(k=>Array.isArray(s[k])))throw Error('Invalid QA snapshot');
  otherRooms=s.otherRooms??0;
  otherActors=new Set(s.otherActors||[]);
  for(const m of [queue,invites,rooms,byAccount,history])m.clear();
  if(s.history!==undefined&&!Array.isArray(s.history))throw Error('Invalid history');
  for(const [id,v] of s.history||[])history.set(id,v);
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
  const q=queue.get(actor);
  if(q?.offer){
   const partner=queue.get(q.peer);
   if(partner?.offer===q.offer){delete partner.offer;delete partner.peer;delete partner.accepted;partner.expires=clock()+20000;}
  }
  queue.delete(actor);for(const [key,i] of invites)if(i.actor===actor)invites.delete(key);
 }
 function waiting(actor){
  const invite=[...invites].find(([,i])=>i.actor===actor);
  const q=queue.get(actor);
  return q?{state:'queued',...(q.confirm?{since:q.since,...(q.offer&&q.preview?{preview:q.preview}:{}),offer:q.offer||null,accepted:!!q.accepted,expiresAt:q.expires}: {})}:invite?{state:'invited',...(invite[1].target?{direct:true}:{code:invite[0]}),expiresAt:invite[1].expires}:{state:'idle'};
 }
 function expire(room,now){
  const state=room.record.state;
  if(state.result||now<state.clock.deadlineMs)return;
  const out=room.server.expire(room.record,now);
  if(out.ok)room.record=out.record;
 }
 // Retain only compact completed summaries. No raw combat state, tokens or rating.
 function summary(record){
  const s=record.state;if(!s.result)return null;
  return {id:record.matchId,players:clone(record.players),winner:s.result.winner,reason:s.result.reason,endedAt:s.clock.lastMs,moves:s.moves??s.revision,waitMs:record.waitMs,friendly:!!record.friendly,stats:record.stats,
   fighters:Object.fromEntries(['left','right'].map(side=>[side,{face:record.faces?.[side],level:s.fighters[side].level,faction:s.fighters[side].faction,name:s.fighters[side].name}]))};
 }
 function archive(record){
  if(history.has(record.matchId))return;
  const entry=summary(record);if(!entry)return;
  history.set(entry.id,entry);
  if(history.size>1000){const oldest=[...history.values()].sort((a,b)=>a.endedAt-b.endedAt||a.id.localeCompare(b.id));for(const x of oldest.slice(0,history.size-1000))history.delete(x.id);}
 }
 function personalHistory(actor,stored=history,current=rooms.values()){
  const completed=new Map(stored);
  for(const r of current){const e=summary(r.record);if(e)completed.set(e.id,e);}
  const entries=[...completed.values()].filter(e=>Object.values(e.players).includes(actor)).sort((a,b)=>b.endedAt-a.endedAt||b.id.localeCompare(a.id));
  const totals={battles:0,wins:0,losses:0,draws:0};
  const rivals=new Map();
  const items=entries.map(e=>{
   const side=e.players.left===actor?'left':'right',other=side==='left'?'right':'left';
   const result=e.winner==='draw'?'draw':e.winner===side?'win':'loss';
   totals.battles++;totals[result==='win'?'wins':result==='loss'?'losses':'draws']++;
   const key=e.players[other];
   if(!rivals.has(key))rivals.set(key,{win:0,loss:0,draw:0});
   const series=rivals.get(key);series[result]++;
   return {series,stats:e.stats?.[side],matchId:e.id,result,reason:e.reason,endedAt:e.endedAt,...(Number.isInteger(e.moves)?{moves:e.moves,friendly:e.friendly,waitMs:e.waitMs}:{}),hero:e.fighters[side],opponent:e.fighters[other]};
  });
  return {mode:'qa-unrated',totals,items:items.slice(0,50),archiveLimit:1000,displayLimit:50};
 }
 function roomFor(actor){return rooms.get(byAccount.get(actor));}
 function describe(actor,now){
  const room=roomFor(actor);
  if(!room)return waiting(actor);
  expire(room,now);
  return describeRoom(room,actor,now,id=>byAccount.get(id)===room.record.matchId);
 }
 function describeRoom(room,actor,now,isMember){
  const view=room.server.view(room.record,actor);
  if(view&&room.record.faces)view.faces=room.record.faces;
  if(!view)throw Error('Invalid room view');
  const other=room.record.players[view.you==='left'?'right':'left'];
  const offer=room.record.rematch;
  const available=!!view.result&&isMember(other);
  const rematch=available&&offer&&offer.expires>now?{mine:offer.actor===actor,opponent:offer.actor===other,expiresAt:offer.expires}:null;
  return {state:view.result?'finished':'matched',mode:'qa-unrated',view,honor:room.record.honor,...(view.result?{rematchAvailable:available,rematch}:{})};
 }
 async function profile(actor,friendly=false){
  const p=await loadTrustedProfile(actor,friendly);
  if(!p)return null;
  const safe=clone(p);assembleCard(safe);return safe;
 }
 async function pair(a,b,pa,pb,now,friendly=false,publicMatch=false){
  if(a===b||byAccount.has(a)||byAccount.has(b)||otherActors.has(a)||otherActors.has(b)||rooms.size+otherRooms>=256)return false;
  // Pin both server-owned loadouts for this match. No client card or level.
  const profiles=new Map([[a,pa],[b,pb]]);
  const {rules,server}=candidate(async id=>profiles.get(id));
  const matchId='hmqa-'+randomBytes(16).toString('hex'),seed=randomBytes(4).readUInt32BE()||1;
  const record=await server.create({matchId,leftId:a,rightId:b,seed,nowMs:now});
  if(publicMatch&&!friendly)record.publicMatch=true;
  record.faces={left:pa.face||null,right:pb.face||null};
  const since=queue.get(a)?.since;
  const metadata=friendly?{friendly:true}:Number.isSafeInteger(since)?{waitMs:Math.min(2147483647,Math.max(0,now-since))}:{};
  rooms.set(matchId,{rules,server,record:{...record,...metadata,
   ...(!friendly&&!queue.get(a)?.ticket&&!queue.get(b)?.ticket?{rankedAt:now,played:{}}:{})}});byAccount.set(a,matchId);byAccount.set(b,matchId);
  removeWaiting(a);removeWaiting(b);return true;
 }
 async function dispatch(actor,route,input,debit){
  const now=clock();clean(now);
  const room=roomFor(actor);if(room)expire(room,now);
  if(route==='GET /qa/hm/status')return ok(describe(actor,now));
  if(route==='GET /qa/hm/history')return ok(personalHistory(actor));
  if(route==='POST /qa/hm/command'){
   if(!room)return fail(409,'no-match');
   const out=room.server.apply(room.record,actor,JSON.stringify(input),now);
   if(out.ok&&!out.duplicate&&input.kind==='item'){
    const side=room.record.players.left===actor?'left':'right';
    const f=out.record.state.fighters[side];
    const revision=await debit(actor,room.record.matchId,input.revision,input.key,f.saveRevision);
    if(!revision)return {status:409,body:{reason:'inventory-changed',receipt:{...out.receipt,ok:false,reason:'inventory-changed'},view:room.server.view(room.record,actor)}};
    f.saveRevision=String(revision);
   }
   if(out.ok){
    const prev=room.record.state;
    room.record=out.record;
    if(!out.duplicate){
     const {kind,a,b,key,spell,cell,dir,from,to,cells}=input;
     const side=room.record.players.left===actor?'left':'right';
     for(const k of ['left','right']){
      const rival=k==='left'?'right':'left';
      const delta=id=>room.record.state.fighters[id].hp-prev.fighters[id].hp;
      const stats=(room.record.stats??={})[k]??={damage:0,heal:0,casts:0};
      stats.damage+=Math.max(0,-delta(rival));
      stats.heal+=Math.max(0,delta(k));
      if(k===side&&kind==='cast'){
       stats.casts++;
       if(typeof spell==='string'&&/^[a-zA-Z0-9_-]{1,50}$/.test(spell)){
        const magic=stats.magic??={};
        magic[spell]=(Number(magic[spell])||0)+1;
       }
      }
     }
     if(room.record.rankedAt&&!(kind==='swap'&&room.record.state.streaks[side].invalid))
      room.record.played={...room.record.played,[side]:true};
     room.record.lastAction={rev:out.record.state.revision,kind,a,b,key,spell,cell,dir,from,to,cells};
    }
   }
   if(out.view&&room.record.faces)out.view.faces=room.record.faces;
   return {status:out.ok?200:409,body:{receipt:out.receipt||null,reason:out.reason||null,view:out.view||room.server.view(room.record,actor)}};
  }
  const allowWatch=route==='POST /qa/hm/queue'&&input.allowWatch===true;
  const keys=Object.keys(input).filter(k=>!(k==='allowWatch'&&allowWatch));
  if(route==='POST /qa/hm/rematch'){
   if(keys.length!==1||!valid(input.matchId))return fail(400,'invalid-input');
  }else if(route==='POST /qa/hm/accept'){
   if(keys.length!==1||typeof input.code!=='string'||!/^[a-f0-9]{32}$/.test(input.code))return fail(400,'invalid-input');
  }else if(route==='POST /qa/hm/queue'&&keys.length===1&&(input.publish===true||typeof input.pick==='string'&&/^[a-f0-9]{32}$/.test(input.pick)||input.confirm===true||input.renew===true||typeof input.ready==='string'&&/^[a-f0-9]{32}$/.test(input.ready))){
   // An offer is scoped to both authenticated queue entries.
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
   const [pa,pb]=await Promise.all([profile(other,!!room.record.friendly),profile(actor,!!room.record.friendly)]);
   if(!pa||!pb||(!room.record.friendly&&Math.abs(pa.level-pb.level)>5))return fail(409,'rematch-ineligible');
   if(offer.expires<=clock())return fail(409,'rematch-expired');
   const previous=room.record.matchId;
   // Build the fresh room before dropping the old binding; failure leaves old match intact.
   const profiles=new Map([[other,pa],[actor,pb]]);
   const {rules,server}=candidate(async id=>profiles.get(id));
   const matchId='hmqa-'+randomBytes(16).toString('hex'),seed=randomBytes(4).readUInt32BE()||1;
   // Reverse the previous sides rather than giving the proposer a fixed side.
   const leftId=room.record.players.right,rightId=room.record.players.left;
   const record=await server.create({matchId,leftId,rightId,seed,nowMs:clock()});
   record.faces={left:profiles.get(leftId).face||null,right:profiles.get(rightId).face||null};
   archive(room.record);rooms.delete(previous);rooms.set(matchId,{rules,server,record:room.record.friendly?{...record,friendly:true}:record});
   byAccount.set(leftId,matchId);byAccount.set(rightId,matchId);
   removeWaiting(leftId);removeWaiting(rightId);
   return ok(describe(actor,clock()));
  }
  if(route==='POST /qa/hm/leave'){
   if(room&&!room.record.state.result)return fail(409,'active-match');
   if(room){archive(room.record);const id=byAccount.get(actor);byAccount.delete(actor);if(!Object.values(room.record.players).some(a=>byAccount.get(a)===id))rooms.delete(id);}
   removeWaiting(actor);return ok({state:'idle'});
  }
  if(room)return fail(409,'active-match');
  if(route==='POST /qa/hm/queue'){
   const current=queue.get(actor);
   if(input.renew&&!current)return ok({state:"idle"});
   if(input.ready){
    const peer=current?.peer,other=queue.get(peer);
    if(current?.offer!==input.ready||other?.offer!==input.ready||other.peer!==actor)return fail(409,'offer-expired');
    current.accepted=true;current.allowWatch=allowWatch;
    if(!other.accepted)return ok(waiting(actor));
    const a=current.since<other.since?actor:peer,b=a===actor?peer:actor;
    const pa=await profile(a),pb=await profile(b);
    if(!pa||!pb||clock()>=current.expires||Math.abs(pa.level-pb.level)>5){
     removeWaiting(a);removeWaiting(b);return fail(409,'offer-expired');
    }
    if(!await pair(a,b,pa,pb,clock(),false,allowWatch&&other.allowWatch===true))return fail(503,'capacity');
    return ok(describe(actor,clock()));
   }
   if(current?.offer)return ok(waiting(actor));
   const pick=input.pick;
   if(pick!==undefined&&(typeof pick!=='string'||!/^[a-f0-9]{32}$/.test(pick)))return fail(409,'offer-expired');
   const confirm=!!pick||!!current?.confirm||input.confirm===true;
   const p=await profile(actor);
   if(!p){removeWaiting(actor);return fail(403,'no-trusted-profile');}
   if(!pick&&(input.publish===true||current?.ticket)){
    if(!current&&queue.size>=256)return fail(503,'capacity');
    if(!current)removeWaiting(actor);
    queue.set(actor,{profile:{level:p.level},since:current?.since??now,confirm:true,ticket:current?.ticket||randomBytes(16).toString('hex'),expires:clock()+45000});
    return ok(waiting(actor));
   }
   const delta=q=>Math.abs(q.profile.level-p.level);
   const candidates=[...queue].filter(([id,q])=>id!==actor&&(pick?q.ticket===pick:!q.ticket)&&!q.offer&&!!q.confirm===confirm&&delta(q)<=5)
     .sort((a,b)=>delta(a[1])-delta(b[1])||a[1].since-b[1].since);
   for(const [id,q] of candidates){
    if(q.expires<=clock()){queue.delete(id);continue;}
    const opponent=await profile(id);
    if(!opponent||q.expires<=clock()){queue.delete(id);continue;}
    q.profile.level=opponent.level;
    if(delta(q)>5)continue;
    if(confirm){
     if(!current&&queue.size>=256)return fail(503,'capacity');
     const offer=randomBytes(16).toString('hex'),expires=clock()+30000;
     removeWaiting(actor);
     const preview=h=>({name:String(h.name||'Герой').slice(0,40),level:h.level});
     Object.assign(q,{offer,expires,preview:preview(p),peer:actor,accepted:false});
     queue.set(actor,{profile:{level:p.level},since:current?.since??now,confirm,offer,expires,preview:preview(opponent),peer:id,accepted:false});
     return ok(waiting(actor));
    }
    if(!await pair(id,actor,opponent,p,clock(),false,allowWatch&&q.allowWatch===true))return fail(503,'capacity');
    return ok(describe(actor,clock()));
   }
   if(!current&&queue.size>=256)return fail(503,'capacity');
   if(!current)removeWaiting(actor);
   if(pick)return fail(409,"offer-expired");
   queue.set(actor,{allowWatch,profile:{level:p.level},since:current?.since??now,expires:clock()+(confirm?45000:20000),...(confirm?{confirm}: {})});
   return ok(waiting(actor));
  }
  if(route==='POST /qa/hm/invite'){
   const previous=waiting(actor);if(previous.state==='invited')return ok(previous);
   const p=await profile(actor,true);if(!p)return fail(403,'no-trusted-profile');
   if(invites.size>=256)return fail(503,'capacity');
   removeWaiting(actor);const code=randomBytes(16).toString('hex'),expires=clock()+300000;
   invites.set(code,{actor,expires});return ok({state:'invited',code,expiresAt:expires});
  }
  if(route==='POST /qa/hm/accept'){
   const i=invites.get(input.code);if(!i||(i.target&&i.target!==actor)||i.actor===actor||byAccount.has(i.actor)||otherActors.has(i.actor))return fail(409,'invalid-invite');
   const p=await profile(actor,true);if(!p)return fail(403,'no-trusted-profile');
   const host=await profile(i.actor,true);if(!host)return fail(409,'no-trusted-profile');if(i.expires<=clock())return fail(409,'invalid-invite');
   // Private unrated invitations are independent of the public queue level band.
   if(!await pair(i.actor,actor,host,p,clock(),true))return fail(503,'capacity');
   return ok(describe(actor,clock()));
  }
  return fail(404,'route');
 }
 const routes=new Set(['GET /qa/hm/status','GET /qa/hm/history','POST /qa/hm/queue','POST /qa/hm/invite','POST /qa/hm/accept','POST /qa/hm/leave','POST /qa/hm/command','POST /qa/hm/rematch']);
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
   const actor=await identify(token,'hm');if(!valid(actor))return fail(401,'unauthorized');
   if(route==='GET /qa/hm/history'&&storage?.readHistory){
    const row=await storage.readHistory(actor);
    const record=row?.record;
    if(row&&(!record||record.state.result||clock()<record.state.clock.deadlineMs))
     {
      const data=personalHistory(actor,row.entries||[],record?[{record}]:[]);
      if(data.items.length&&storage.numbers){
       const ids=await storage.numbers(data.items.map(i=>i.matchId));
       for(const i of data.items)i.number=ids.get(i.matchId);
       if(storage.ratingHistory){
        const log=await storage.ratingHistory(actor,data.items.map(i=>i.matchId));
        for(const i of data.items)i.rating=log.get(i.matchId)||null;
       }
      }
      return ok(data);
     }
    // Only a due turn requires the authoritative expiry transaction.
   }
   if(route==='GET /qa/hm/status'&&storage?.readStatus){
    const {record,participants,status}=await storage.readStatus(actor,clock());
    if(status)return ok(status);
    const now=clock();
    if(!record.state.result&&now<record.state.clock.deadlineMs&&headers['x-hm-view']===
      [record.matchId,record.state.revision,record.players.left===actor?'left':'right'].join(':'))
     return ok({unchanged:true,serverTimeMs:now});
    if(record.state.result||now<record.state.clock.deadlineMs)
     return ok(describeRoom({...restored,record},actor,now,id=>participants.includes(id)));
    // Expired turns still require the authoritative transaction.
   }
   return await run(async()=>{if(!storage)return dispatch(actor,route,input);
    return storage.transact(async (saved,debit)=>{restore(saved);const response=await dispatch(actor,route,input,debit);return {response,snapshot:snapshot()};},{actor,route});});
  }catch{return fail(503,'unavailable');}
 }
 async function tick(){
  if(storage?.due&&!await storage.due(clock()))return;
  if(storage?.advanceDue){
   const now=clock();
   return storage.advanceDue(now,record=>{
    if(record.state.ruleId!==restored.rules.ruleId)throw Error('QA rule mismatch');
    const room={...restored,record};expire(room,now);return room.record;
   });
  }
  return run(async()=>{
   const advance=()=>{const now=clock();clean(now);for(const room of rooms.values())expire(room,now);};
   if(!storage){advance();return;}
   return storage.transact(async saved=>{restore(saved);advance();return {response:null,snapshot:snapshot()};});
  });
 }
 return Object.freeze({request,tick});
}
module.exports={createMatchmakingQA};

