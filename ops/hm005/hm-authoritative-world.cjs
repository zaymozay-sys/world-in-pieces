'use strict';
// Use the saved cell index and map revision. Never accept a profile or coordinates from presence messages.
function locationOf(d){
 if(!d||d.hm304||d.battle||d.pve||d.ticket||d.activeBattle)return null;
 const loc=d.loc||'map';
 if(!['map','castle','island','tower'].includes(loc))return null;
 const s=d[loc];
 if(!Number.isSafeInteger(s?.seed)||!Number.isSafeInteger(s.pos)||s.pos<0||s.pos>100000||!Array.isArray(s.revealed))return null;
 // v8 enumerates axial coordinates in a fixed order, independently of terrain.
 const floor=loc==='tower'?s.floor||1:0;
 if(!Number.isSafeInteger(floor)||floor<0||!Number.isSafeInteger(s.ver))return null;
 const area=[loc,s.seed,s.ver,floor].join(':');
 const shared=s.ver===8?[loc,'shared',s.ver,floor].join(':'):area;
 return {area,shared,pos:s.pos,
  revealed:[s.pos,...s.revealed.filter(i=>Number.isSafeInteger(i)&&i>=0&&i<100000).slice(0,10000)]};
}
async function world(pool,id,d,level,venue=null){
 const loc=locationOf(d);
 if(!loc||!Number.isSafeInteger(level)||!['human','elf','dwarf','lizard'].includes(d.faction)){
  await pool.query("UPDATE hm_arena.world_people SET seen='-infinity' WHERE actor=$1 AND seen>now()-interval '20 seconds'",[id]);
  return {people:[]};
 }
 const profile={name:String(d.name||'Герой').slice(0,40),level,faction:d.faction,gender:d.gender==='f'?'f':'m'};
 if(d.cosmetics?.portrait==='classic')profile.cosmetics={portrait:'classic'};
 const {rows}=await pool.query(`WITH touch AS (
  INSERT INTO hm_arena.world_people(actor,area,pos,venue,profile) VALUES($1,$2,$3,$6,
   CASE WHEN hm_arena.equipped_face($1) IS NOT NULL
     THEN ($4::jsonb-'cosmetics')||jsonb_build_object('face',hm_arena.equipped_face($1))
     WHEN hm_arena.winter_figure($1,$4::jsonb)
     THEN ($4::jsonb-'cosmetics') || '{"winter":true}'::jsonb ELSE $4::jsonb-'cosmetics' END)
  ON CONFLICT(actor) DO UPDATE SET seen=now(),area=$2,pos=$3,venue=excluded.venue,profile=excluded.profile
 ), present AS MATERIALIZED (
 SELECT w.actor,w.pos,w.token,w.profile,w.saying,w.reaction,w.reacted FROM hm_arena.world_people w
 WHERE w.actor<>$1 AND w.area=$2 AND w.seen>now()-interval '20 seconds'
 AND NOT EXISTS(SELECT FROM hm_arena.members m JOIN hm_arena.rooms room ON room.id=m.room WHERE m.actor=w.actor::text AND room.record#>>'{state,result}' IS NULL)
 ), visible AS (
 SELECT CASE WHEN s.sent>now()-interval '3 minutes' THEN s.phrase END AS phrase,
 CASE WHEN s.changed>now()-interval '30 minutes' THEN s.mood END AS mood,
 w.actor::text IN (SELECT q->>0 FROM hm_arena.lobby l,jsonb_array_elements(l.waiting->'queue') q WHERE l.id=1 AND (q#>>'{1,expires}')::bigint>extract(epoch from now())*1000) AS searching,
 CASE WHEN w.reacted>now()-interval '12 seconds' AND NOT EXISTS(SELECT FROM hm_arena.silence z WHERE z.owner=$1 AND z.peer=w.actor AND z.blocked) THEN w.reaction END AS reaction,
 CASE WHEN w.reacted>now()-interval '12 seconds' AND NOT EXISTS(SELECT FROM hm_arena.silence z WHERE z.owner=$1 AND z.peer=w.actor AND z.blocked) THEN w.saying END AS saying,
 coalesce(incoming.guest=$1 AND incoming.pos=w.pos AND incoming.answer='coming',false) AS invited_route,
 CASE WHEN incoming.guest=$1 AND incoming.pos=w.pos AND incoming.answer IS NULL THEN incoming.code END AS invitation,
 CASE WHEN outgoing.guest=w.actor AND outgoing.pos=$3 THEN outgoing.answer END AS response,
 w.token,w.pos,w.profile,coalesce(r.elo,1000) AS elo,coalesce(r.wins,0) AS wins,
 coalesce(r.played,0) AS played,
 CASE WHEN f.accepted THEN 'friend' WHEN f.sender=$1 THEN 'sent' WHEN f.recipient=$1 THEN 'received' END AS link
 FROM present w LEFT JOIN hm_arena.ratings r ON r.actor=w.actor
 LEFT JOIN hm_arena.friendships f ON (f.sender=$1 AND f.recipient=w.actor) OR (f.sender=w.actor AND f.recipient=$1)
 LEFT JOIN hm_arena.signals s ON s.actor=w.actor AND f.accepted AND NOT EXISTS(SELECT FROM hm_arena.silence z WHERE z.owner=$1 AND z.peer=w.actor AND z.blocked)
 LEFT JOIN hm_arena.rendezvous incoming ON f.accepted AND incoming.host=w.actor AND incoming.area=$2
  AND incoming.created>now()-interval '60 seconds'
  AND NOT EXISTS(SELECT FROM hm_arena.silence z WHERE z.blocked AND ((z.owner=$1 AND z.peer=w.actor) OR (z.owner=w.actor AND z.peer=$1)))
  AND NOT EXISTS(SELECT FROM hm_arena.signals quiet WHERE quiet.actor=$1 AND quiet.mood=5 AND quiet.changed>now()-interval '30 minutes')
 LEFT JOIN hm_arena.rendezvous outgoing ON f.accepted AND outgoing.host=$1 AND outgoing.area=$2
  AND outgoing.created>now()-interval '60 seconds'
  AND NOT EXISTS(SELECT FROM hm_arena.silence z WHERE z.blocked AND ((z.owner=$1 AND z.peer=w.actor) OR (z.owner=w.actor AND z.peer=$1)))
 WHERE w.pos=ANY($5::int[])
 ORDER BY f.accepted DESC NULLS LAST,w.actor
 )
 SELECT hm_arena.equipped_face($1) AS equipped,(SELECT count(*)::int FROM present) AS others,visible.* FROM (VALUES(1)) AS stub(n) LEFT JOIN visible ON true`,[id,loc.shared,loc.pos,profile,loc.revealed,venue]);
 const others=rows[0]?.others||0;
 return {area:loc.area,others,...(rows[0]?.equipped?{equipped:rows[0].equipped}:{}),people:rows.filter(r=>r.token).map(({others,equipped,...person})=>person)};
}
module.exports={world,locationOf};
