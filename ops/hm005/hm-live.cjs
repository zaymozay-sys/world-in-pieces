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
const {nativeHero:H,coreConfig}=require('../../tools/hm-authoritative-card.cjs');
const {openMatchRowsQA}=require('../../tools/hm-authoritative-pg-rows.cjs');
const {createMatchmakingQA}=require('../../tools/hm-authoritative-matchmaking.cjs');
const origin='https://wipgame.ru';
async function finish(c,r){
 const {left,right}=r.players;
 const w=r.state.result.winner;
 const inserted=await c.query('INSERT INTO hm_arena.results(match_id,a,b,winner,friendly) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[r.matchId,left,right,w,!!r.friendly]);
 if(!inserted.rowCount)return;
 for(const side of ['left','right']){
  const f=r.state.fighters[side];
  const {rows:[linked]}=await c.query('SELECT hm_arena.link_player($1) AS id',[r.players[side]]);
  if(!linked?.id)continue;
  const data={mode:r.friendly?'friendly':'pvp',result:w==='draw'?'draw':w===side?'win':'loss',turns:null,level:f.level,faction:f.faction};
  await c.query("INSERT INTO hm_analytics.events(event_id,character_id,kind,source,game_version,data) VALUES(gen_random_uuid(),$1,'battle_end','server','hm005',$2::jsonb)",[linked.id,JSON.stringify(data)]);
 }
}
function card(d){
 if(!d||d.battle||d.activeBattle||d.pve||d.ticket)return null;
 try{
  const checked=identity({name:d.name,gender:d.gender,faction:d.faction});
  const lvl=H.levelOf(d.xp).level,unlock=coreConfig().balance.spellUnlock;
  const spells=Array.isArray(d.spells)?[...new Set(d.spells)].filter(k=>k==='lightning'||Object.hasOwn(unlock,k)&&unlock[k]<=lvl).slice(0,H.spellSlots(lvl)):undefined;
  return battleProfile({...d,...checked,spells});
 }catch{return null}
}
// Most intervals require no lock. tick rechecks deadlines inside the room transaction.
function deadlineWorker(reads,match){
 let running=false;
 return async function advance(){
  if(running)return;
  running=true;
  try{
   const due=await reads.query(`SELECT 1 FROM hm_arena.rooms
    WHERE record #>> '{state,result}' IS NULL
    AND (record #>> '{state,clock,deadlineMs}')::bigint <= $1 LIMIT 1`,[Date.now()]);
   if(due.rows.length)await match.tick();
  }finally{running=false}
 };
}
async function main(){
 const config={host:'/var/run/postgresql',database:'wip_hm',user:'hm_arena',connectionTimeoutMillis:4000,statement_timeout:10000};
 const pool=new Pool({...config,max:6}),reads=new Pool({...config,max:5});
 for(const p of [pool,reads])p.on('error',()=>console.error('HM database unavailable'));
 const storage=await openMatchRowsQA(pool,{tacticalProfile:'progress'});
 const load=async id=>(await reads.query('SELECT campaign,revision FROM hm_arena.cards WHERE account_id=$1',[id])).rows[0];
 const match=createMatchmakingQA({identify,origin,storage,tacticalProfile:'progress',restrictedStage:true,loadTrustedProfile:async id=>card((await load(id))?.campaign)});
 async function heroHandler({method,path,headers,raw}){
  const reply=(status,body)=>({status,body});
  if(path!=='/qa/hm/hero')return reply(410,{reason:'use-cloud'});
  if((headers.origin&&headers.origin!==origin)||(method==='POST'&&(headers.origin!==origin||headers['content-type']?.split(';')[0]!=='application/json')))return reply(403,{reason:'origin'});
  const tokens=(headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('__Host-wip='));
  const id=tokens.length===1&&await identify(tokens[0].slice(11),'hm');
  if(!id)return reply(401,{reason:'unauthorized'});
  if(method==='POST'){
   let body;try{body=JSON.parse(raw)}catch{}
   if(!['game','lobby','battle'].includes(body?.zone))return reply(400,{reason:'zone'});
   await reads.query('SELECT hm_arena.touch($1,$2)',[id,body.zone]);
   return reply(200,{ok:true});
  }
  const row=await load(id);
  const campaign=row?.campaign;
  const ready=card(campaign);
  const blocked=campaign&&!ready?(campaign.battle||campaign.activeBattle||campaign.pve||campaign.ticket?'campaign-busy':'profile-invalid'):null;
  return reply(200,{blocked,character:campaign&&typeof campaign==='object'?{profile:{level:ready?.level,faction:ready?.faction,name:typeof campaign.name==='string'?campaign.name:''},revision:row.revision}:null});
 }
 const server=createHTTP(match,{origin,heroHandler});
 const advance=deadlineWorker(reads,match);
 const deadlines=setInterval(()=>advance().catch(()=>console.error('HM deadline update failed')),1000);
 const timer=setInterval(()=>reads.query('SELECT hm_arena.close_idle()').catch(()=>console.error('HM presence unavailable')),15000);
 server.listen(18144,'127.0.0.1');
 process.once('SIGTERM',()=>{clearInterval(timer);clearInterval(deadlines);server.close(async()=>{await Promise.all([pool.end(),reads.end()]);process.exit(0)})});
}
module.exports={finish,card,deadlineWorker};
if(require.main===module)main().catch(()=>{console.error('HM live startup failed');process.exit(1)});
