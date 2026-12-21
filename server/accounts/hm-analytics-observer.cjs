'use strict';
const {createHash}=require('node:crypto');
const {record}=require('./hm-analytics-events.cjs');
function eventId(account,requestId,kind){const h=createHash('sha256').update(JSON.stringify([account,requestId,kind])).digest('hex');return h.slice(0,8)+'-'+h.slice(8,12)+'-5'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20,32)}
function createObserver({pool,version,levelOf,onError=()=>{}}){
 if(!pool||typeof levelOf!=='function'||typeof version!=='string')throw Error('configuration');
 return async ({account,requestId,kind,before,after})=>{
  try{
   await pool.query('INSERT INTO hm_analytics.characters(account_id) SELECT account_id FROM hm_hero_v1.characters WHERE account_id=$1 ON CONFLICT(account_id) DO NOTHING',[account]);
   const emit=(type,data)=>record(pool,{account,eventId:eventId(account,requestId,type),kind:type,source:'server',version,data});
   const delta=after.coins-before.coins;
   if(Number.isSafeInteger(delta)&&delta!==0)await emit('economy',{direction:delta>0?'income':'expense',amount:Math.abs(delta),reason:/^[a-z0-9_-]{1,64}$/i.test(kind)?kind:'other'});
   if(Number.isSafeInteger(before.xp)&&Number.isSafeInteger(after.xp)&&after.xp>before.xp){const old=levelOf(before.xp).level,next=levelOf(after.xp).level;if(next>old)await emit('level_up',{level:next})}
  }catch{try{onError('analytics-write-failed')}catch{}}
 };
}
module.exports={createObserver,eventId};
