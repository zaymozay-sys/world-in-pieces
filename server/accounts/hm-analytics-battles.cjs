'use strict';
const {record}=require('./hm-analytics-events.cjs');
const {eventId}=require('./hm-analytics-observer.cjs');
function battleEvents(r){
 const s=r?.state,w=s?.result?.winner;
 if(!['left','right','draw'].includes(w))return [];
 return ['left','right'].map(side=>({account:r.players[side],eventId:eventId(r.players[side],r.matchId,'battle_end'),kind:'battle_end',source:'server',data:{mode:r.friendly?'friendly':'pvp',result:w==='draw'?'draw':w===side?'win':'loss',turns:null,level:s.fighters[side].level,faction:s.fighters[side].faction}}));
}
function createBattleObserver({pool,version,onError=()=>{}}){
 return async r=>{try{for(const e of battleEvents(r)){await pool.query('INSERT INTO hm_analytics.characters(account_id) SELECT account_id FROM hm_hero_v1.characters WHERE account_id=$1 ON CONFLICT(account_id) DO NOTHING',[e.account]);await record(pool,{...e,version})}}catch{try{onError('analytics-battle-write-failed')}catch{}}};
}
module.exports={battleEvents,createBattleObserver};
