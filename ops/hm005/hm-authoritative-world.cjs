'use strict';
// Use the saved cell index and map revision. Never accept a profile or coordinates from presence messages.
function locationOf(d){
 if(!d||d.hm304||d.battle||d.pve||d.ticket||d.activeBattle)return null;
 const loc=d.loc||'map';
 if(!['map','castle','island','tower'].includes(loc))return null;
 const s=d[loc];
 if(!Number.isSafeInteger(s?.seed)||!Number.isSafeInteger(s.pos)||s.pos<0||s.pos>100000||!Array.isArray(s.revealed))return null;
 return {area:[loc,s.seed,s.ver,loc==='tower'?s.floor||1:0].join(':'),pos:s.pos,
  revealed:s.revealed.filter(i=>Number.isSafeInteger(i)&&i>=0&&i<100000).slice(0,10000)};
}
// Mainland v8 uses the same axial cell order and village layout for all seeds.
const village=[];
for(let q=-30,index=0;q<=30;q++){
 for(let r=Math.max(-30,-q-30);r<=Math.min(30,-q+30);r++,index++)
  if(Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r))<=9)village.push(index);
}
function sameWorld(a,b,cells){
 return `(${a}.area=${b}.area OR (
  ${a}.area LIKE 'map:%:8:0' AND ${b}.area LIKE 'map:%:8:0'
  AND ${a}.pos=ANY(${cells}::int[]) AND ${b}.pos=ANY(${cells}::int[])))`;
}
async function world(pool,id,d,level){
 const loc=locationOf(d);
 if(!loc||!Number.isSafeInteger(level)||!['human','elf','dwarf','lizard'].includes(d.faction)){
  await pool.query("UPDATE hm_arena.world_people SET seen='-infinity' WHERE actor=$1 AND seen>now()-interval '20 seconds'",[id]);
  return {people:[]};
 }
 const profile={name:String(d.name||'Герой').slice(0,40),level,faction:d.faction,gender:d.gender==='f'?'f':'m'};
 const {rows}=await pool.query(`WITH touch AS (
  INSERT INTO hm_arena.world_people(actor,area,pos,profile) VALUES($1,$2,$3,$4)
  ON CONFLICT(actor) DO UPDATE SET seen=now(),area=$2,pos=$3,profile=$4
 )
 SELECT CASE WHEN s.sent>now()-interval '3 minutes' THEN s.phrase END AS phrase,
 CASE WHEN s.changed>now()-interval '30 minutes' THEN s.mood END AS mood,
 w.actor::text IN (SELECT q->>0 FROM hm_arena.lobby l,jsonb_array_elements(l.waiting->'queue') q WHERE l.id=1 AND (q#>>'{1,expires}')::bigint>extract(epoch from now())*1000) AS searching,
 w.token,w.pos,w.profile,coalesce(r.elo,1000) AS elo,coalesce(r.wins,0) AS wins,
 coalesce(r.played,0) AS played,
 CASE WHEN f.accepted THEN 'friend' WHEN f.sender=$1 THEN 'sent' WHEN f.recipient=$1 THEN 'received' END AS link
 FROM hm_arena.world_people w CROSS JOIN (SELECT $2::text AS area,$3::int AS pos) me LEFT JOIN hm_arena.ratings r ON r.actor=w.actor
 LEFT JOIN hm_arena.friendships f ON (f.sender=$1 AND f.recipient=w.actor) OR (f.sender=w.actor AND f.recipient=$1)
 LEFT JOIN hm_arena.signals s ON s.actor=w.actor AND f.accepted AND NOT EXISTS(SELECT FROM hm_arena.silence z WHERE z.owner=$1 AND z.peer=w.actor AND z.blocked)
 WHERE w.actor<>$1 AND ${sameWorld('me','w','$6')} AND w.seen>now()-interval '20 seconds' AND w.pos=ANY($5::int[])
 AND NOT EXISTS(SELECT FROM hm_arena.members m WHERE m.actor=w.actor::text)
 ORDER BY f.accepted DESC NULLS LAST,w.actor LIMIT 20`,[id,loc.area,loc.pos,profile,loc.revealed,village]);
 return {area:loc.area,people:rows};
}
module.exports={world,locationOf,sameWorld,village};
