'use strict';
// Production HM only. Schema is provisioned by the installer.
const fs=require('node:fs'),path=require('node:path'),{isDeepStrictEqual:eq}=require('node:util');
const {frame}=require('./hm-authoritative-chronicle.cjs');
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
async function openArenaStore(pool){
 const tacticalProfile='progress';
 const {rows:[identity]}=await pool.query('SELECT current_database() AS db,current_user AS role');
 if(identity.db!=='wip_hm'||identity.role!=='hm_arena')throw Error('Unexpected HM production configuration');
 // Serialize schema initialization across processes.
 const init=await pool.connect();
 try{await init.query('BEGIN');await init.query('SELECT pg_advisory_xact_lock(48129,7331)');await init.query('SELECT id FROM hm_arena.lobby WHERE id=1');await init.query('COMMIT');}
 catch(e){await init.query('ROLLBACK');throw e;}finally{init.release();}
 async function transaction(fn){
  const finished=[];
  const c=await pool.connect();
  try{
   await c.query('BEGIN');await c.query("SELECT set_config('lock_timeout','5s',true),set_config('statement_timeout','10s',true),set_config('idle_in_transaction_session_timeout','15s',true)");
   const result=await fn(c,finished);const live=finished.length?loadLive():null;for(const r of finished)await live.finish(c,r);await c.query('COMMIT');return result;
  }catch(e){try{await c.query('ROLLBACK');}catch{}throw e;}finally{c.release();}
 }
 async function updateRoom(c,row,record){
  if(eq(row.record,record))return;
  const x=await c.query('UPDATE hm_arena.rooms SET record=$1::jsonb,revision=revision+1 WHERE id=$2 AND revision=$3',[JSON.stringify(record),row.id,row.revision]);
  if(x.rowCount!==1)throw Error('Room CAS conflict');
  const s=record.state;
  if(s.revision!==row.record.state.revision){
   const detail=frame(record,row.record);
   await c.query('INSERT INTO hm_arena.steps(match_id,rev,detail) VALUES($1,$2,$3)',[row.id,s.revision,JSON.stringify(detail)]);
  }
 }
 // Runs under the existing room lock and commits only with its new revision.
 const debit=c=>async(actor,match,revision,key,expected)=>{
  const {rows:[r]}=await c.query('SELECT hm_arena.consume_item($1,$2,$3,$4,$5) AS revision',[actor,match,revision,key,expected]);
  return r.revision;
 };
 async function global(c,fn,finished,actor){
  // Lock hierarchy: lobby -> rooms in ID order. Fast path never acquires lobby.
  const {rows:[lobby]}=await c.query('SELECT waiting FROM hm_arena.lobby WHERE id=1 FOR UPDATE');
  // All membership changes hold the lobby lock. Battle commands never move members.
  // Retain capacity and occupancy checks without locking or cloning unrelated boards.
  const {rows:bindings}=await c.query('SELECT actor,room FROM hm_arena.members ORDER BY actor');
  const id=actor&&bindings.find(m=>m.actor===actor)?.room;
  const members=actor?bindings.filter(m=>m.room===id):bindings;
  const rows=actor
   ? id?(await c.query('SELECT id,record,revision FROM hm_arena.rooms WHERE id=$1 FOR UPDATE',[id])).rows:[]
   :(await c.query('SELECT id,record,revision FROM hm_arena.rooms ORDER BY id FOR UPDATE')).rows;
  if(id&&!rows.length)throw Error('Missing bound room');
  const snapshot={version:1,queue:lobby.waiting.queue,invites:lobby.waiting.invites,rooms:rows.map(r=>[r.id,r.record]),byAccount:members.map(m=>[m.actor,m.room]),history:lobby.waiting.history||[]};
  if(actor){
   snapshot.otherActors=bindings.filter(m=>m.room!==id).map(m=>m.actor);
   const {rows:[counts]}=await c.query('SELECT count(*)::int AS total FROM hm_arena.rooms');
   snapshot.otherRooms=counts.total-rows.length;
  }
  const before=copy(snapshot),originalRows=new Map(rows.map(r=>[r.id,{...r,record:copy(r.record)}]));
  const out=await fn(snapshot,debit(c)),next=out.snapshot;
  const oldMembers=new Map(before.byAccount),newMembers=new Map(next.byAccount),newRooms=new Map(next.rooms);
  for(const [actor,room] of oldMembers)if(newMembers.get(actor)!==room)await c.query('DELETE FROM hm_arena.members WHERE actor=$1',[actor]);
  for(const row of originalRows.values())if(!newRooms.has(row.id))await c.query('DELETE FROM hm_arena.rooms WHERE id=$1',[row.id]);
  for(const [id,record] of newRooms){
   if(record.state?.result&&!originalRows.get(id)?.record?.state?.result)finished.push(copy(record));
   if(originalRows.has(id))await updateRoom(c,originalRows.get(id),record);
   else {
    const {rows}=await c.query('SELECT actor,elo FROM hm_arena.ratings WHERE actor=ANY($1::uuid[])',[Object.values(record.players)]);
    if(record.friendly&&before.invites.some(([,v])=>v.target&&Object.values(record.players).includes(v.actor)&&Object.values(record.players).includes(v.target))){
     await c.query(`INSERT INTO hm_arena.challenge_totals(day,accepted) VALUES((now() AT TIME ZONE 'Europe/Moscow')::date,1)
      ON CONFLICT(day) DO UPDATE SET accepted=hm_arena.challenge_totals.accepted+1`);
    }
    record.honor=Object.fromEntries(['left','right'].map(k=>[k,rows.find(x=>x.actor===record.players[k])?.elo??1000]));
    await c.query(`WITH room AS (INSERT INTO hm_arena.rooms(id,record) VALUES($1,$2::jsonb))
    INSERT INTO hm_arena.steps(match_id,rev,detail) VALUES($1,0,$3::jsonb)`,[id,JSON.stringify(record),JSON.stringify(frame(record))]);
   }
  }
  for(const [actor,room] of newMembers)if(oldMembers.get(actor)!==room)await c.query('INSERT INTO hm_arena.members(actor,room) VALUES($1,$2)',[actor,room]);
  const waiting={queue:next.queue,invites:next.invites,history:next.history||[]};
  if(!eq(waiting,{queue:before.queue,invites:before.invites,history:before.history||[]}))await c.query('UPDATE hm_arena.lobby SET waiting=$1::jsonb WHERE id=1',[JSON.stringify(waiting)]);
  return out.response;
 }
 async function transact(fn,scope={}){
  if(scope.actor&&['GET /qa/hm/status','POST /qa/hm/command'].includes(scope.route)){
   const fast=await transaction(async (c,finished)=>{
    const {rows:[row]}=await c.query(`SELECT id,record,revision FROM hm_arena.rooms
     WHERE id=(SELECT room FROM hm_arena.members WHERE actor=$1) FOR UPDATE`,[scope.actor]);
    if(!row)return {found:false};
    // Fresh snapshot after acquiring the room lock covers leave/rejoin races.
    const {rows:members}=await c.query('SELECT actor,room FROM hm_arena.members WHERE room=$1 ORDER BY actor',[row.id]);
    if(!members.some(m=>m.actor===scope.actor))return {found:false};
    const before=copy(row.record);
    const bindings=members.map(m=>[m.actor,m.room]);
    const out=await fn({version:1,queue:[],invites:[],rooms:[[row.id,row.record]],byAccount:bindings},debit(c));
    const next=out.snapshot;
    if(next.rooms.length!==1||next.rooms[0][0]!==row.id||!eq(next.byAccount,bindings)||next.queue.length||next.invites.length||next.history?.length)throw Error('Invalid scoped mutation');
    await updateRoom(c,{...row,record:before},next.rooms[0][1]);
    if(!before.state?.result&&next.rooms[0][1].state?.result)finished.push(copy(next.rooms[0][1]));
    return {found:true,response:out.response};
   });
   if(fast.found)return fast.response;
   // Fast transaction is fully released before taking the global lock.
  }
  return transaction((c,finished)=>global(c,fn,finished,scope.actor));
 }
 // MVCC snapshot of one active room, without locks or the lobby transaction.
 // One consistent snapshot. A finished match is archived on the first leave or rematch.
 async function readHistory(actor){
  const {rows:[row]}=await pool.query(`SELECT r.record,
    (SELECT jsonb_agg(entry) FROM jsonb_array_elements(l.waiting->'history') entry
      WHERE entry#>>'{1,players,left}'=$1 OR entry#>>'{1,players,right}'=$1) AS entries
    FROM hm_arena.lobby l LEFT JOIN hm_arena.members m ON m.actor=$1
    LEFT JOIN hm_arena.rooms r ON r.id=m.room WHERE l.id=1`,[actor]);
  return row;
 }
 // One MVCC snapshot for the player's room, rematch eligibility and waiting state.
 // Only look inside the lobby for unbound players. Never return other players' codes.
 async function readStatus(actor,now){
  const {rows:[row]}=await pool.query(`SELECT r.record,
    CASE WHEN r.record#>>'{state,result}' IS NOT NULL THEN
      ARRAY(SELECT actor FROM hm_arena.members WHERE room=r.id)
    END AS participants,
    CASE WHEN m.room IS NULL THEN (
      SELECT jsonb_build_object(
        'queued',(SELECT q->1 FROM jsonb_array_elements(waiting->'queue') q
          WHERE q->>0=$1 AND (q#>>'{1,expires}')::bigint>$2),
        'invite',(SELECT i FROM jsonb_array_elements(waiting->'invites') i
          WHERE i#>>'{1,actor}'=$1 AND (i#>>'{1,expires}')::bigint>$2 LIMIT 1))
      FROM hm_arena.lobby WHERE id=1)
    END AS waiting
   FROM (VALUES ($1::text)) AS player(id)
   LEFT JOIN hm_arena.members m ON m.actor=player.id
   LEFT JOIN hm_arena.rooms r ON r.id=m.room`,[actor,now]);
  if(row.record)return {record:row.record,participants:row.participants};
  if(!row.waiting)throw Error('Missing arena lobby or room');
  const {queued,invite}=row.waiting;
  if(queued)return {status:{state:'queued',...(queued.confirm?{since:queued.since,...(queued.offer&&queued.preview?{preview:queued.preview}:{}),offer:queued.offer||null,accepted:!!queued.accepted,expiresAt:queued.expires}:{})}};
  return {status:invite?{state:'invited',...(invite[1].target?{direct:true}:{code:invite[0]}),expiresAt:invite[1].expires}:{state:'idle'}};
 }
 // Avoid taking every room lock on a timer tick that has no work.
 async function due(now){
  const {rows:[r]}=await pool.query(`SELECT
   EXISTS (SELECT FROM hm_arena.rooms WHERE record#>>'{state,result}' IS NULL
    AND (record#>>'{state,clock,deadlineMs}')::bigint <= $1)
   OR EXISTS (SELECT FROM hm_arena.lobby l,
    jsonb_array_elements((l.waiting->'queue') || (l.waiting->'invites')) entry
    WHERE (entry#>>'{1,expires}')::bigint <= $1) AS due`,[now]);
  return r.due;
 }
 // Timer work must never lock unrelated battles. Always acquire the lobby before rooms.
 async function advanceDue(now,advance){
  return transaction(async(c,finished)=>{
   const {rows:[lobby]}=await c.query(`SELECT waiting FROM hm_arena.lobby l WHERE id=1
    AND EXISTS (SELECT 1 FROM jsonb_array_elements((l.waiting->'queue') || (l.waiting->'invites')) entry
      WHERE (entry#>>'{1,expires}')::bigint <= $1) FOR UPDATE SKIP LOCKED`,[now]);
   if(lobby){
    const waiting=lobby.waiting;
    for(const key of ['queue','invites'])waiting[key]=waiting[key].filter(([,v])=>v.expires>now);
    await c.query('UPDATE hm_arena.lobby SET waiting=$1::jsonb WHERE id=1',[JSON.stringify(waiting)]);
   }
   const {rows}=await c.query(`SELECT id,record,revision FROM hm_arena.rooms
    WHERE record#>>'{state,result}' IS NULL AND (record#>>'{state,clock,deadlineMs}')::bigint <= $1
    ORDER BY (record#>>'{state,clock,deadlineMs}')::bigint,id LIMIT 32 FOR UPDATE SKIP LOCKED`,[now]);
   for(const row of rows){
    const next=advance(copy(row.record));
    await updateRoom(c,row,next);
    if(next.state.result)finished.push(next);
   }
  });
 }
 async function numbers(ids){
  const {rows}=await pool.query("SELECT match_id,lpad(battle_no::text,12,'0') AS number FROM hm_arena.results WHERE match_id=ANY($1::text[])",[ids]);
  return new Map(rows.map(r=>[r.match_id,r.number]));
 }
 async function ratingHistory(actor,ids){
  const {rows}=await pool.query(`SELECT match_id,CASE WHEN a=$1 THEN delta ELSE -delta END AS delta,
   CASE WHEN a=$1 THEN after_a ELSE after_b END AS elo FROM hm_arena.rating_log
   WHERE (a=$1 OR b=$1) AND match_id=ANY($2::text[])`,[actor,ids]);
  return new Map(rows.map(({match_id,delta,elo})=>[match_id,{delta,elo}]));
 }
 const store=Object.freeze({ratingHistory,numbers,transact,advanceDue,arenaItems:true,readStatus,readHistory,due});if(tacticalProfile)tacticalStores.set(store,tacticalProfile);return store;
}
module.exports={openArenaStore,tacticalStoreMatches};

