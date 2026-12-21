'use strict';
// Restricted stage only. Provision reviewed loadouts separately from client uploads.
const {readFileSync}=require('node:fs');
const {assembleCard}=require('../../tools/hm-authoritative-card.cjs');
const {startNetwork}=require('./hm-network-start.cjs');
function reviewedProfiles(json){
 const entries=JSON.parse(json);
 if(!Array.isArray(entries)||entries.length===1)throw Error('Provide zero or at least two reviewed HM accounts');
 const profiles=new Map();
 for(const {account,profile} of entries){
  if(typeof account!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(account)||profiles.has(account))throw Error('Invalid account binding');
  assembleCard(profile);
  profiles.set(account,profile);
 }
 return async account=>profiles.has(account)?structuredClone(profiles.get(account)):null;
}
async function main(){
 const {Pool}=require('pg');
 const pool=new Pool({host:'/var/run/postgresql',database:'hm_qa_test',user:'hm_qa_test',max:3,connectionTimeoutMillis:3000,statement_timeout:6000});
 pool.on('error',()=>console.error('HM database unavailable'));
 try{
  // Switch only on the closed stage after the migration. Uses an isolated arena schema.
  // Never fall back from server-created heroes to offline/cloud/reviewed profiles.
  const online=process.env.HM_SERVER_HEROES==='1';
  let observe=null,observeBattle=null;
  if(online&&process.env.HM_ANALYTICS==='1'){
   const version=process.env.HM_ANALYTICS_VERSION;
   if(!version||version.length>32||!/^\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?$/i.test(version))throw Error('HM analytics version required');
   const onError=code=>console.error(code);
   const {nativeHero}=require('../../tools/hm-authoritative-card.cjs');
   observe=require('./hm-analytics-observer.cjs').createObserver({pool,version,levelOf:xp=>nativeHero.levelOf(xp),onError});
   observeBattle=require('./hm-analytics-battles.cjs').createBattleObserver({pool,version,onError});
  }
  const store=online?await require('./hm-hero-store.cjs').openHeroStore(pool,{observe}):null;
  const loadTrustedProfile=online?store.loadTrustedProfile:reviewedProfiles(readFileSync('/etc/wip-hm-network/reviewed.json','utf8'));
  const heroHandler=online?require('./hm-hero-http.cjs').createHeroHandler({
   store,identify:require('./hm-network-identity.cjs').identify,origin:'https://wipgame.ru'
  }):null;
  const service=await startNetwork({pool,loadTrustedProfile,heroHandler,observeBattle});
  let stopping=false;
  async function stop(){
   if(stopping)return;
   stopping=true;
   try{await service.close();}catch{process.exitCode=1;}
   finally{await pool.end();}
  }
  for(const signal of ['SIGTERM','SIGINT'])process.on(signal,stop);
 }catch(e){await pool.end();throw e;}
}
if(require.main===module)main().catch(()=>{console.error('HM restricted service startup failed');process.exitCode=1;});
module.exports={reviewedProfiles};

