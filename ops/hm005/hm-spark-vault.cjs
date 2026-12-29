'use strict';
const levels=require('./spark-model.json');
const DAY=86400000,RED=10000;
const offers=[
 ['pack','Набор','Пробные 50 красных искр',49,50],
 ['frame','Оформление','Рамка «Созвездие»',99,-99],
 ['cloak','Оформление','Плащ Маяка',199,-199],
 ['seal','Оформление','Печать победителя',149,-149],
 ['closet','Удобство','Дополнительный шаблон экипировки',99,-99],
 ['gallery','Удобство','Дополнительная витрина трофеев',149,-149],
 ['beacon','30 дней','Благословение Маяка',299,0],
 ['claim','Подписка','Забрать накопленное',0,0]
].map(([sku,group,name,rubles,units])=>({sku,group,name,rubles,delta:units*RED}));
const providers=['ЮKassa · карты','ЮKassa · СБП','Другой провайдер'];
// No endpoint, network, secret, receipt submission or real credit path.
function paymentPlan(sku,provider){
 const product=offers.find(x=>x.sku===sku);
 if(!product||!['pack','beacon'].includes(sku)||!providers.includes(provider))throw Error('invalid-command');
 return {mode:'disabled',provider,sku,currency:'RUB',amountMinor:product.rubles*100,
   receipt:{description:product.name,quantity:1,amountMinor:product.rubles*100,tax:null},
   stages:['draft','awaiting_confirmation','verified','credited','receipt_pending','receipted','refunded']};
}
function forecast(x){
 const limits={users:1e7,conversion:100,average:1e6,costs:1e9,fees:100,tax:100,refunds:100};
 if(!x||Object.keys(x).length!==Object.keys(limits).length)throw Error('invalid-command');
 for(const [k,max] of Object.entries(limits))if(!Number.isFinite(x[k])||x[k]<0||x[k]>max)throw Error('invalid-command');
 if(!Number.isInteger(x.users)||x.fees+x.tax+x.refunds>100)throw Error('invalid-command');
 const payers=Math.round(x.users*x.conversion/100),gross=payers*x.average;
 const unit=x.average*(100-x.fees-x.tax-x.refunds)/100;
 const target=x.costs===0?0:unit>0?Math.ceil(x.costs/unit):null;
 return {payers,gross,profit:Math.round((payers*unit-x.costs)*100)/100,target,
   required:target===null||!x.users?null:target*100/x.users,
   arpu:x.users?gross/x.users:0};
}
function scenarios(){
 return levels.map(([level,faction,rate,reward,repair,scroll,cost])=>{
   const net=(reward*80-repair*20)/100;
   const battles=bonus=>bonus>=cost?0:net>0?Math.ceil((cost-bonus)/net):null;
   // Hypothesis: one small pack saves no more than five ordinary wins or 10% of a set.
   const proposed=Math.floor(Math.min(5*reward,cost/10));
   const current=50*RED*rate;
   return {level,faction,rate,reward,repair,scroll,cost,current,proposed,free:battles(0),
     paid:battles(current),limited:battles(proposed),extraScrolls:Math.floor(current/scroll)};
 });
}
function entitlement(sku,now,rows){
 const active=rows.find(r=>r.sku==='beacon');
 const end=active?new Date(active.valid_until).getTime():0;
 const start=end-30*DAY;
 const claimed=rows.filter(r=>r.sku==='claim'&&Number(r.id)>Number(active?.id||0)).reduce((a,r)=>a+Number(r.delta),0);
 const ready=end?Math.min(30,Math.max(0,Math.floor((now-start)/DAY)+1))*RED-claimed:0;
 if(sku==='beacon'){
   if(end>now||ready>0)throw Error('invalid-command');
   return {delta:0,right:sku,until:new Date(now+30*DAY)};
 }
 if(sku==='claim'){
   if(ready<=0)throw Error('invalid-command');
   return {delta:ready};
 }
 if(!sku)return {active:end>now,until:end||null,ready};
 const item=offers.find(o=>o.sku===sku);
 if(!item||rows.some(r=>r.entitlement===sku))throw Error('invalid-command');
 return {delta:item.delta,right:item.delta<0?sku:null};
}
async function transact(pool,id,cmd){
 const c=await pool.connect();
 try{
   await c.query('BEGIN');
   await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['spark-lab:'+id]);
   const {rows}=await c.query('SELECT * FROM hm_spark_lab.ledger WHERE owner=$1 ORDER BY id DESC',[id]);
   const now=Date.now();
   let balance=Number(rows[0]?.balance||0);
   if(rows.reduce((a,r)=>a+Number(r.delta),0)!==balance)throw Error('unbalanced');
   if(cmd){
     const prior=rows.find(r=>r.ref===cmd.ref);
     if(prior&&prior.sku!==cmd.sku)throw Error('invalid-command');
     if(!prior){
       const op=entitlement(cmd.sku,now,rows);
       balance+=op.delta;
       if(!Number.isSafeInteger(balance)||balance<0||balance>1e12)throw Error('invalid-command');
       const result=await c.query('INSERT INTO hm_spark_lab.ledger(owner,ref,sku,delta,balance,entitlement,valid_until) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',[id,cmd.ref,cmd.sku,op.delta,balance,op.right||null,op.until||null]);
       rows.unshift(result.rows[0]);
     }
   }
   const subscription=entitlement(null,now,rows);
   await c.query('COMMIT');
   return {balance,subscription,count:rows.length,ledger:rows.slice(0,100).map(({created,ref,sku,delta,balance})=>({created,ref,sku,delta:Number(delta),balance:Number(balance)}))};
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
async function handle(pool,id,cmd,enabled=process.env.HM_SPARK_LAB==='1'){
 if(cmd?.forecast&&Object.keys(cmd).length===1){
   const base=forecast(cmd.forecast),n=cmd.forecast.users;
   const audience=[...new Set([Math.floor(n/2),n,Math.min(1e7,n*2)])].map(users=>({
     users,...forecast({...cmd.forecast,users})
   }));
   return {forecast:base,audience};
 }
 if(cmd){
   if(!enabled)throw Error('forbidden');
   if(typeof cmd!=='object'||Object.keys(cmd).sort().join()!=='ref,sku'||!offers.some(o=>o.sku===cmd.sku)||typeof cmd.ref!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(cmd.ref))throw Error('invalid-command');
 }
 const wallet=enabled?await transact(pool,id,cmd):null;
 return {enabled,wallet,levels:scenarios(),offers,providers:providers.map(p=>paymentPlan('pack',p)),payments:false};
}
module.exports={handle,paymentPlan,forecast,entitlement,scenarios};
