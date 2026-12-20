'use strict';
// Authorization is supplied by the trusted server, never by request JSON.
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
async function change(pool,principal,target,cmd){
 if(!principal||principal.canManageAnalytics!==true||!uuid(principal.id))throw Error('forbidden');
 if(!uuid(target)||!cmd||Object.getPrototypeOf(cmd)!==Object.prototype||Object.keys(cmd).sort().join(',')!=='kind,value')throw Error('invalid-command');
 const {kind,value}=cmd;
 if(!(kind==='role_change'&&['player','tester','admin'].includes(value)||
 kind==='favorite_change'&&typeof value==='boolean'||
 kind==='tags_change'&&Array.isArray(value)&&value.length<=20&&value.every(v=>typeof v==='string'&&v.trim().length>0&&v.length<=60)||
 kind==='note_add'&&typeof value==='string'&&value.trim().length>0&&value.length<=2000))throw Error('invalid-command');
 const c=await pool.connect();
 try{
 await c.query('BEGIN');
 const {rows:[old]}=await c.query('SELECT role,favorite,tags FROM hm_analytics.characters WHERE character_id=$1 FOR UPDATE',[target]);
 if(!old)throw Error('not-found');
 let detail={};
 if(kind==='note_add'){
 const {rows:[note]}=await c.query('INSERT INTO hm_analytics.notes(character_id,author_id,body) VALUES($1,$2,$3) RETURNING id',[target,principal.id,value.trim()]);
 detail={noteId:note.id};
 }else{
 const column={role_change:'role',favorite_change:'favorite',tags_change:'tags'}[kind];
 const next=kind==='tags_change'?[...new Set(value.map(v=>v.trim()))]:value;
 await c.query('UPDATE hm_analytics.characters SET '+column+'=$2,updated_at=now() WHERE character_id=$1',[target,next]);
 detail={before:old[column],after:next};
 }
 await c.query('INSERT INTO hm_analytics.admin_audit(actor_id,target_id,action,detail) VALUES($1,$2,$3,$4::jsonb)',[principal.id,target,kind,JSON.stringify(detail)]);
 await c.query('COMMIT');return {ok:true};
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
module.exports={change};
