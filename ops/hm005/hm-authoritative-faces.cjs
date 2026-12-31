'use strict';
const crypto=require('node:crypto');
const catalog=[
 ['sun','Паладин Солнца',10],['moon','Страж Луны',10],
 ['sea','Владыка приливов',10],['fire','Огненный рыцарь',10]
].map(([sku,name,price])=>({sku,name,price}));
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const valid=id=>typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
const invalid=()=>{throw Error('invalid-command')};
async function handle(pool,id,input,admin=false){
 const {op='list',sku,target,token,days,limit,gift}=input||{};
 const product=catalog.find(x=>x.sku===sku);
 if(!id||!(admin?['list','link','stop','grant','revoke','credit']:['list','claim','buy','wear']).includes(op))invalid();
 const c=await pool.connect();
 const rows=async(sql,...args)=>(await c.query(sql,args)).rows;
 const one=async(...args)=>(await rows(...args))[0];
 let actor=admin?null:id,secret;
 const log=(item,ref=null,delta=0)=>rows('INSERT INTO hm_arena.face_log(actor,sku,operation,gift,staff,delta) VALUES($1,$2,$3,$4,$5,$6)',actor,item,op,ref,admin?String(id):null,delta);
 try{
  await c.query('BEGIN');
  if(admin&&target){
   if(!valid(target))invalid();
   actor=(await one('SELECT actor FROM hm_arena.face_people WHERE character_id=$1',target))?.actor;
   if(!actor)invalid();
  }
  if(op==='link'){
   if(!product||!Number.isInteger(days)||days<1||days>365||!Number.isInteger(limit)||limit<1||limit>1000||(actor&&limit!==1))invalid();
   secret=crypto.randomBytes(32).toString('hex');
   const g=await one("INSERT INTO hm_arena.face_gifts(digest,sku,target,expires,remaining) VALUES($1,$2,$3,now()+$4::int*interval '1 day',$5) RETURNING id",digest(secret),sku,actor,days,limit);
   await log(sku,g.id);
  }else if(op==='stop'){
   if(!valid(gift))invalid();
   const g=await one('UPDATE hm_arena.face_gifts SET stopped=true WHERE id=$1 AND NOT stopped RETURNING sku',gift);
   if(!g)invalid();
   await log(g.sku,gift);
  }else if(op!=='list'){
   if(!actor)invalid();
   if(!admin&&!(await one('SELECT 1 FROM hm_arena.cards WHERE account_id=$1',actor)))invalid();
   await rows('INSERT INTO hm_arena.face_settings(actor) VALUES($1) ON CONFLICT DO NOTHING',actor);
   const wallet=await one('SELECT points FROM hm_arena.face_settings WHERE actor=$1 FOR UPDATE',actor);
   if(op==='credit'){
    const amount=input.amount;
    if(!Number.isInteger(amount)||amount<1||amount>1000||!valid(input.ref))invalid();
    if(!await one("SELECT 1 FROM hm_arena.face_log WHERE actor=$1 AND operation='credit' AND gift=$2",actor,input.ref)){
     await rows('UPDATE hm_arena.face_settings SET points=points+$2 WHERE actor=$1',actor,amount);
     await log(null,input.ref,amount);
    }
   }else if(op==='wear'){
    if(sku!==null&&(!product||!await one('SELECT 1 FROM hm_arena.face_items WHERE actor=$1 AND sku=$2',actor,sku)))invalid();
    await rows('UPDATE hm_arena.face_settings SET chosen=$2 WHERE actor=$1',actor,sku);
   }else if(op==='revoke'){
    if(!product||!await one('DELETE FROM hm_arena.face_items WHERE actor=$1 AND sku=$2 RETURNING sku',actor,sku))invalid();
    await rows('UPDATE hm_arena.face_settings SET chosen=NULL WHERE actor=$1 AND chosen=$2',actor,sku);
    await log(sku);
   }else{
    let item=sku,g;
    if(op==='claim'){
     if(typeof token!=='string'||!/^([a-f0-9]{64})$/.test(token))invalid();
     g=await one('SELECT id,sku FROM hm_arena.face_gifts WHERE digest=$1 AND NOT stopped AND expires>clock_timestamp() AND remaining>0 AND (target IS NULL OR target=$2) FOR UPDATE',digest(token),actor);
     if(!g||await one("SELECT 1 FROM hm_arena.face_log WHERE actor=$1 AND gift=$2 AND operation='claim'",actor,g.id))invalid();
     item=g.sku;
    }else if(!product)invalid();
    const cost=op==='buy'?product.price:0;
    if(cost>wallet.points||!await one('INSERT INTO hm_arena.face_items(actor,sku) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING sku',actor,item))invalid();
    if(g&&!await one('UPDATE hm_arena.face_gifts SET remaining=remaining-1 WHERE id=$1 AND expires>clock_timestamp() RETURNING id',g.id))invalid();
    if(cost)await rows('UPDATE hm_arena.face_settings SET points=points-$2 WHERE actor=$1',actor,cost);
    await log(item,g?.id,-cost);
   }
  }
  const result=admin?{catalog,secret,
   people:await rows("SELECT p.character_id,p.name,s.points,s.chosen,ARRAY(SELECT sku FROM hm_arena.face_items WHERE actor=p.actor) AS owned FROM hm_arena.face_people p LEFT JOIN hm_arena.face_settings s USING(actor) WHERE ($1::text IS NULL OR p.name ILIKE '%'||$1||'%' OR p.character_id::text=$1) ORDER BY p.name LIMIT 100",String(input?.search||'').slice(0,50)||null),
   links:await rows('SELECT g.id,g.sku,g.expires,g.remaining,g.stopped,p.name FROM hm_arena.face_gifts g LEFT JOIN hm_arena.face_people p ON p.actor=g.target ORDER BY expires DESC LIMIT 100'),
   events:await rows('SELECT l.id,l.operation,l.sku,l.delta,l.stamp,l.staff,p.name,p.character_id FROM hm_arena.face_log l LEFT JOIN hm_arena.face_people p USING(actor) ORDER BY l.id DESC LIMIT 200')
  }:{catalog,...await one('SELECT coalesce((SELECT points FROM hm_arena.face_settings WHERE actor=$1),0) AS points,hm_arena.equipped_face($1) AS chosen,ARRAY(SELECT sku FROM hm_arena.face_items WHERE actor=$1) AS owned',actor)};
  await c.query('COMMIT');
  return result;
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
module.exports={handle};
