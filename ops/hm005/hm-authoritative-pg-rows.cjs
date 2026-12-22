'use strict';
// Production HM only. Schema is provisioned by the installer.
const fs=require('node:fs'),path=require('node:path'),{isDeepStrictEqual:eq}=require('node:util');
const copy=x=>JSON.parse(JSON.stringify(x));
const tacticalStores=new WeakMap();
const tacticalStoreMatches=(store,profile)=>tacticalStores.get(store)===profile;
// Installed package: ../server/accounts/hm-live.cjs; repository checkout: ../hm-live.cjs.
function loadLive(){
 for(const file of [path.join(__dirname,'../server/accounts/hm-live.cjs'),path.join(__dirname,'../hm-live.cjs')]){
  if(fs.existsSync(file))return require(file);
 }
 throw Error('hm-live module not found');
}
async function openMatchRowsQA(pool,{tacticalProfile=null,testCommitHook=null,serverHeroes=false,observeBattle=null}={}){
 if(testCommitHook!==null&&(!tacticalProfile||typeof testCommitHook!=='function'))throw Error('Tactical crash fixture only');
 if(tacticalProfile!==null&&!['flat','progress'].includes(tacticalProfile))throw Error('Unsupported QA rule profile');
 if(serverHeroes&&tacticalProfile!=='progress')throw Error('Server heroes require progress QA rules');
 const schema='hm_arena';
 // The schema comes only from this fixed allowlist, never a request.
 const sql=q=>q.replaceAll('hm_match_rows_qa',schema);
 const {rows:[identity]}=await pool.query('SELECT current_database() AS db,current_user AS role');
 if(identity.db!=='wip_hm'||identity.role!=='hm_arena'||tacticalProfile!=='progress'||serverHeroes||testCommitHook)throw Error('Unexpected HM production configuration');
 // Serialize schema initialization across processes.
 const init=await pool.connect();
 try{await init.query('BEGIN');await init.query('SELECT pg_advisory_xact_lock(48129,7331)');await init.query('SELECT id FROM hm_arena.lobby WHERE id=1');await init.query('COMMIT');}
 catch(e){await init.query('ROLLBACK');throw e;}finally{init.release();}
 async function transaction(fn,command=false){
  const finished=[];
  const c=await pool.connect();
  try{
   await c.query('BEGIN');await c.query("SET LOCAL lock_timeout='5s'");await c.query("SET LOCAL statement_timeout='10s'");await c.query("SET LOCAL idle_in_transaction_session_timeout='15s'");
   const result=await fn(c,finished);const live=finished.length?loadLive():null;for(const r of finished)await live.finish(c,r);if(command&&testCommitHook)await testCommitHook('before');await c.query('COMMIT');if(command&&testCommitHook)await testCommitHook('after');if(typeof observeBattle==='function')for(const r of finished){try{Promise.resolve(observeBattle(r)).catch(()=>{})}catch{}}return result;
  }catch(e){try{await c.query('ROLLBACK');}catch{}throw e;}finally{c.release();}
 }
 async function updateRoom(c,row,record){
  if(eq(row.record,record))return;
  const x=await c.query(sql('UPDATE hm_match_rows_qa.rooms SET record=$1::jsonb,revision=revision+1 WHERE id=$2 AND revision=$3'),[JSON.stringify(record),row.id,row.revision]);
  if(x.rowCount!==1)throw Error('Room CAS conflict');
 }
 async function global(c,fn,finished){
  // Lock hierarchy: lobby -> rooms in ID order. Fast path never acquires lobby.
  const {rows:[lobby]}=await c.query(sql('SELECT waiting FROM hm_match_rows_qa.lobby WHERE id=1 FOR UPDATE'));
  const {rows}=await c.query(sql('SELECT id,record,revision FROM hm_match_rows_qa.rooms ORDER BY id FOR UPDATE'));
  const {rows:members}=await c.query(sql('SELECT actor,room FROM hm_match_rows_qa.members ORDER BY actor'));
  const snapshot={version:1,queue:lobby.waiting.queue,invites:lobby.waiting.invites,rooms:rows.map(r=>[r.id,r.record]),byAccount:members.map(m=>[m.actor,m.room]),history:lobby.waiting.history||[]};
  const before=copy(snapshot),originalRows=new Map(rows.map(r=>[r.id,{...r,record:copy(r.record)}]));
  const out=await fn(snapshot),next=out.snapshot;
  const oldMembers=new Map(before.byAccount),newMembers=new Map(next.byAccount),newRooms=new Map(next.rooms);
  for(const [actor,room] of oldMembers)if(newMembers.get(actor)!==room)await c.query(sql('DELETE FROM hm_match_rows_qa.members WHERE actor=$1'),[actor]);
  for(const row of originalRows.values())if(!newRooms.has(row.id))await c.query(sql('DELETE FROM hm_match_rows_qa.rooms WHERE id=$1'),[row.id]);
  for(const [id,record] of newRooms){
   if(record.state?.result&&!originalRows.get(id)?.record?.state?.result)finished.push(copy(record));
   if(originalRows.has(id))await updateRoom(c,originalRows.get(id),record);
   else await c.query(sql('INSERT INTO hm_match_rows_qa.rooms(id,record) VALUES($1,$2::jsonb)'),[id,JSON.stringify(record)]);
  }
  for(const [actor,room] of newMembers)if(oldMembers.get(actor)!==room)await c.query(sql('INSERT INTO hm_match_rows_qa.members(actor,room) VALUES($1,$2)'),[actor,room]);
  const waiting={queue:next.queue,invites:next.invites,history:next.history||[]};
  if(!eq(waiting,{queue:before.queue,invites:before.invites,history:before.history||[]}))await c.query(sql('UPDATE hm_match_rows_qa.lobby SET waiting=$1::jsonb WHERE id=1'),[JSON.stringify(waiting)]);
  return out.response;
 }
 async function transact(fn,scope={}){
  if(scope.actor&&['GET /qa/hm/status','POST /qa/hm/command'].includes(scope.route)){
   const fast=await transaction(async (c,finished)=>{
    const {rows:[binding]}=await c.query(sql('SELECT room FROM hm_match_rows_qa.members WHERE actor=$1'),[scope.actor]);
    if(!binding)return {found:false};
    const {rows:[row]}=await c.query(sql('SELECT id,record,revision FROM hm_match_rows_qa.rooms WHERE id=$1 FOR UPDATE'),[binding.room]);
    if(!row)return {found:false};
    // Check membership again after acquiring the row lock (leave/rejoin race).
    const {rows:[check]}=await c.query(sql('SELECT room FROM hm_match_rows_qa.members WHERE actor=$1'),[scope.actor]);
    if(check?.room!==row.id)return {found:false};
    const before=copy(row.record);
    const {rows:members}=await c.query(sql('SELECT actor,room FROM hm_match_rows_qa.members WHERE room=$1 ORDER BY actor'),[row.id]);
    const bindings=members.map(m=>[m.actor,m.room]);
    const out=await fn({version:1,queue:[],invites:[],rooms:[[row.id,row.record]],byAccount:bindings});
    const next=out.snapshot;
    if(next.rooms.length!==1||next.rooms[0][0]!==row.id||!eq(next.byAccount,bindings)||next.queue.length||next.invites.length||next.history?.length)throw Error('Invalid scoped mutation');
    await updateRoom(c,{...row,record:before},next.rooms[0][1]);
    if(!before.state?.result&&next.rooms[0][1].state?.result)finished.push(copy(next.rooms[0][1]));
    return {found:true,response:out.response};
   },scope.route==='POST /qa/hm/command');
   if(fast.found)return fast.response;
   // Fast transaction is fully released before taking the global lock.
  }
  return transaction((c,finished)=>global(c,fn,finished));
 }
 const store=Object.freeze({transact});if(tacticalProfile)tacticalStores.set(store,tacticalProfile);return store;
}
module.exports={openMatchRowsQA,tacticalStoreMatches};

