'use strict';
const fs=require('node:fs'),path=require('node:path');
const {Pool}=require('pg');
// The production package keeps these modules next to hm-live.cjs under core/server/accounts;
// in the repository checkout they live in server/accounts.
function local(name){
 for(const base of [__dirname,path.join(__dirname,'../../server/accounts')]){
  const file=path.join(base,name);
  if(fs.existsSync(file))return require(file);
 }
 throw Error('Missing module '+name);
}
const {identify}=local('hm-network-identity.cjs');
const {createHTTP}=local('hm-network-http.cjs');
const {identity,battleProfile}=local('hm-hero-model.cjs');
const {nativeHero:H,coreConfig,arenaInventory}=require('../../tools/hm-authoritative-card.cjs');
const {openArenaStore}=require('../../tools/hm-authoritative-pg-rows.cjs');
const {createMatchmakingQA}=require('../../tools/hm-authoritative-matchmaking.cjs');
const origin='https://wipgame.ru';
async function finish(c,r){
 const {left,right}=r.players;
 const w=r.state.result.winner;
 const inserted=await c.query('INSERT INTO hm_arena.results(match_id,a,b,winner,friendly,reason,moves,queue_ms) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING',[r.matchId,left,right,w,!!r.friendly,r.state.result.reason||null,r.state.moves??null,r.waitMs??null]);
 if(!inserted.rowCount)return;
 await require('./hm-elo.cjs').rate(c,r);
 for(const side of ['left','right']){
  const f=r.state.fighters[side];
  const {rows:[linked]}=await c.query('SELECT hm_arena.link_player($1) AS id',[r.players[side]]);
  if(!linked?.id)continue;
  const data={mode:r.friendly?'friendly':'pvp',result:w==='draw'?'draw':w===side?'win':'loss',turns:r.state.moves??null,level:f.level,faction:f.faction};
  await c.query("INSERT INTO hm_analytics.events(event_id,character_id,kind,source,game_version,data) VALUES(gen_random_uuid(),$1,'battle_end','server','hm005',$2::jsonb)",[linked.id,JSON.stringify(data)]);
 }
}
function inspectCard(d){
 if(!d)return {card:null,blocked:null,detail:'missing-save'};
 let checked,level;
 try{checked=identity({name:d.name,gender:d.gender,faction:d.faction});}catch{return {card:null,blocked:'profile-invalid',detail:'identity'};}
 if(Number.isSafeInteger(d.xp)&&d.xp>=0)level=H.levelOf(d.xp).level;
 const profile={name:checked.name,faction:checked.faction,gender:checked.gender,level};
 // Online PvE clears the local battle flag when serializing a resumable checkpoint.
 if(d.hm304||d.battle||d.activeBattle||d.pve||d.ticket)return {card:null,blocked:'campaign-busy',detail:'campaign-marker',profile};
 if(level===undefined)return {card:null,blocked:'profile-invalid',detail:'experience',profile};
 if(!Array.isArray(d.items)||!d.loadout)return {card:null,blocked:'profile-invalid',detail:'inventory',profile};
 try{
  const unlock=coreConfig().balance.spellUnlock;
  const spells=Array.isArray(d.spells)?[...new Set(d.spells)].filter(k=>k==='lightning'||Object.hasOwn(unlock,k)&&unlock[k]<=level).slice(0,H.spellSlots(level)):undefined;
  return {card:battleProfile({...d,...checked,spells}),blocked:null,detail:null,profile};
 }catch{return {card:null,blocked:'profile-invalid',detail:'equipment-or-rules',profile};}
}
function card(d){return inspectCard(d).card;}
function heroResponse(row){
 const campaign=row?.campaign, result=inspectCard(campaign);
 return {blocked:result.blocked,detail:result.detail,character:campaign&&typeof campaign==='object'?{profile:result.profile||{name:typeof campaign.name==='string'?campaign.name:''},revision:row.revision}:null};
}
// Drain new PvP admissions without interrupting games or cloud saves.
// Read the optional deployment deadline at most once per second.
let checkedAt=0,deadline=0;
function planned(){
 const now=Date.now();
 if(now>=checkedAt){
  checkedAt=now+1000;
  try{deadline=Number(fs.readFileSync('/run/hm-arena-plan','utf8'))*1000}catch{deadline=0}
 }
 return deadline>now-900000&&deadline<=now+300000?deadline:0;
}
function draining(){return fs.existsSync('/run/hm-arena-maintenance')||!!planned()&&deadline-Date.now()<=120000}
function withMaintenance(match, paused=draining){
 return {
  tick:()=>match.tick(),
  async request(input){
   const closing=paused();
   if(closing && input.method==='POST' && ['/qa/hm/queue','/qa/hm/invite','/qa/hm/accept','/qa/hm/rematch'].includes(input.path))
    return {status:503,body:{reason:'maintenance'}};
   const response=await match.request(input);
   if(closing && input.path==='/qa/hm/status' && response.status===200)
    return {...response,body:{...response.body,maintenance:true}};
   return response;
  }
 };
}
async function main(){
 const config={host:'/var/run/postgresql',database:'wip_hm',user:'hm_arena',connectionTimeoutMillis:4000,statement_timeout:10000};
 const pool=new Pool({...config,max:6}),reads=new Pool({...config,max:5});
 for(const p of [pool,reads])p.on('error',()=>console.error('HM database unavailable'));
 const storage=await openArenaStore(pool);
 const load=async id=>(await reads.query('SELECT campaign,revision FROM hm_arena.cards WHERE account_id=$1',[id])).rows[0];
 const match=createMatchmakingQA({identify,origin,storage,tacticalProfile:'progress',restrictedStage:true,loadTrustedProfile:async id=>{
  const {rows:[row]}=await reads.query('SELECT campaign,revision,hm_arena.face(account_id,campaign) AS face FROM hm_arena.cards WHERE account_id=$1',[id]),profile=card(row?.campaign);
  return profile&&{...profile,face:row.face,inventory:arenaInventory(row.campaign,row.revision)};
 }});
 // Bounded aggregate, no identifiers or client-provided strings retained.
 const counters=new Uint32Array(25);
 let flushing=false;
 async function flushPromo(){
  if(flushing||!counters.some(Boolean))return;
  flushing=true;
  const batch=Array.from(counters);counters.fill(0);
  try{
   await reads.query(`INSERT INTO hm_arena.promo351(day,event,hits)
    SELECT (now() AT TIME ZONE 'Europe/Moscow')::date,(i-1)::smallint,n
    FROM unnest($1::bigint[]) WITH ORDINALITY t(n,i) WHERE n>0
    ON CONFLICT(day,event) DO UPDATE SET hits=hm_arena.promo351.hits+excluded.hits`,[batch]);
  }catch{batch.forEach((n,i)=>{counters[i]+=n})}finally{flushing=false}
 }
 const promoTimer=setInterval(flushPromo,10000);promoTimer.unref();
 async function heroHandler({method,path,headers,raw}){
  const reply=(status,body)=>({status,body});
  if(path!=='/qa/hm/hero')return reply(410,{reason:'use-cloud'});
  if((headers.origin&&headers.origin!==origin)||(method==='POST'&&(headers.origin!==origin||headers['content-type']?.split(';')[0]!=='application/json')))return reply(403,{reason:'origin'});
  if(method==='POST'&&typeof raw==='string'&&raw.length<40&&raw.includes('"promo351"')){
   let event;try{event=JSON.parse(raw).promo351}catch{}
   if(!Number.isInteger(event)||event<0||event>24)return reply(400,{reason:'invalid-event'});
   if(event>=13&&event<=15){
    const cookies=(headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('__Host-wip='));
    if(cookies.length!==1||!await identify(cookies[0].slice(11),'hm'))return reply(401,{reason:'unauthorized'});
   }
   counters[event]++;return reply(200,{ok:true});
  }
  const tokens=(headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('__Host-wip='));
  const id=tokens.length===1&&await identify(tokens[0].slice(11),'hm');
  if(!id)return reply(401,{reason:'unauthorized'});
  if(method==='POST'){
   let body;try{body=JSON.parse(raw)}catch{}
   if(body?.social){
    const {social}=require('../../tools/hm-authoritative-social.cjs');
    return social(pool,id,body.social,draining());
   }
   if(!['game','lobby','battle'].includes(body?.zone))return reply(400,{reason:'zone'});
   if(body.zone!=='game'||body.peek!==true)await reads.query('SELECT hm_arena.touch($1,$2)',[id,body.zone]);
   const {world}=require('../../tools/hm-authoritative-world.cjs');
   if(body.zone==='game'){
    const {rows:[r]}=await reads.query(`SELECT EXISTS(SELECT FROM hm_arena.members m JOIN hm_arena.rooms r ON m.room=r.id
      WHERE m.actor=$1 AND r.record#>>'{state,result}' IS NULL) AS active,
      count(*)::int AS pending FROM hm_arena.lobby l,
     jsonb_array_elements(l.waiting->'invites') i WHERE l.id=1 AND i#>>'{1,target}'=$1 AND (i#>>'{1,expires}')::bigint>$2`,[id,Date.now()]);
    const d=body.visible===true&&!r.active?(await load(id))?.campaign:null;
    const nearby=await world(reads,id,d,Number.isSafeInteger(d?.xp)&&d.xp>=0?H.levelOf(d.xp).level:null,
     typeof body.venue==='string'&&/^(shop|forge|hunter|home|hall|guardhouse|bank|tavern|mill|mail|junker|library|jeweler|artistWorkshop|lighthouse|kennel|alchemist|arena)$/.test(body.venue)?body.venue:null);
    // Re-evaluate visibility first. Clients may omit unchanged rows, never add actors.
    if(nearby.area&&Array.isArray(body.known)){
     const known=new Set(body.known.slice(0,64));
     const digest=p=>require('node:crypto').createHash('sha256').update(JSON.stringify(p)).digest('base64url').slice(0,16);
     nearby.order=nearby.people.map(p=>p.token);
     nearby.known=nearby.people.map(digest);
     nearby.people=nearby.people.filter((p,i)=>!known.has(nearby.known[i]));
    }
    let friends;
    if(!body.peek){
     const live=await reads.query(`SELECT t.code,left(c.campaign->>'name',40) AS name
      FROM hm_arena.friendships f JOIN hm_arena.online o ON o.account_id=CASE WHEN f.sender=$1 THEN f.recipient ELSE f.sender END
      JOIN hm_arena.contacts t ON t.account_id=o.account_id JOIN hm_arena.cards c ON c.account_id=o.account_id
      WHERE f.accepted AND (f.sender=$1 OR f.recipient=$1)`,[id]);
     friends=live.rows;
    }
    return reply(200,{...r,...nearby,friends,planned:planned()});
   }
   if(!body.peek)await world(reads,id,null,null);
   return reply(200,{ok:true,planned:planned()});
  }
  return reply(200,heroResponse(await load(id)));
 }
 const guarded=withMaintenance(match),started=new Date();
 const samples=[];let aborted=0;
 let requests=0,failures=0,tickErrors=0,latency=0;
 const server=createHTTP({...guarded,async tick(){
  try{await guarded.tick();}catch(e){tickErrors++;throw e;}
 }},{origin,heroHandler});
 server.on('request',(_req,res)=>{
  const t=Date.now();
  res.once('close',()=>{if(!res.writableFinished)aborted++});
  res.once('finish',()=>{requests++;if(res.statusCode>=500)failures++;latency=Date.now()-t;samples.push(latency);if(samples.length>256)samples.shift();});
 });
 const monitor=setInterval(()=>reads.query(`INSERT INTO hm_arena.health(singleton,seen,started,requests,failures,tick_errors,waiting,latency,aborted,p95,active,online_count,searching,watching,slow_sql,longest_sql)
  VALUES(true,now(),$1,$2,$3,$4,$5,$6,$7,$8,(SELECT count(*) FROM hm_arena.rooms WHERE record#>>'{state,result}' IS NULL),
   (SELECT count(*) FROM hm_arena.online),
   (SELECT count(*) FROM hm_arena.lobby l,jsonb_array_elements(l.waiting->'queue') q WHERE (q#>>'{1,expires}')::bigint>extract(epoch FROM now())*1000 AND q#>>'{1,offer}' IS NULL),
   (SELECT count(*) FROM hm_arena.viewers WHERE seen>now()-interval '25 seconds'),
   (SELECT count(*) FROM pg_stat_activity WHERE usename=current_user AND state='active' AND pid<>pg_backend_pid() AND query_start<now()-interval '250 milliseconds'),
   (SELECT coalesce(max(extract(epoch FROM now()-query_start)*1000),0)::int FROM pg_stat_activity WHERE usename=current_user AND state='active' AND pid<>pg_backend_pid()))
  ON CONFLICT(singleton) DO UPDATE SET seen=now(),started=$1,requests=$2,failures=$3,tick_errors=$4,waiting=$5,latency=$6,aborted=$7,p95=$8,active=excluded.active,online_count=excluded.online_count,searching=excluded.searching,watching=excluded.watching,slow_sql=excluded.slow_sql,longest_sql=excluded.longest_sql`,
  [started,requests,failures,tickErrors,pool.waitingCount+reads.waitingCount,latency,aborted,[...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1]??0]).catch(()=>console.error('HM health write failed')),15000);
 monitor.unref();
 // Keep one sample per minute in a circular 24-hour series.
 const samplesTimer=setInterval(()=>reads.query(`INSERT INTO hm_arena.load_samples
   SELECT (floor(extract(epoch FROM seen)/60)::bigint%1440)::int,seen,online_count,active,p95
   FROM hm_arena.health WHERE seen>now()-interval '45 seconds'
   ON CONFLICT(slot) DO UPDATE SET seen=excluded.seen,online_count=excluded.online_count,
   active=excluded.active,p95=excluded.p95`).catch(()=>console.error('HM sampling failed')),60000);
 samplesTimer.unref();
 const timer=setInterval(()=>reads.query('SELECT hm_arena.close_idle()').catch(()=>console.error('HM presence unavailable')),15000);
 server.listen(18144,'127.0.0.1');
 process.once('SIGTERM',()=>{clearInterval(promoTimer);clearInterval(samplesTimer);clearInterval(monitor);clearInterval(timer);server.close(async()=>{await Promise.all([pool.end(),reads.end()]);process.exit(0)})});
}
module.exports={withMaintenance,finish,card,inspectCard,heroResponse};
if(require.main===module)main().catch(()=>{console.error('HM live startup failed');process.exit(1)});
