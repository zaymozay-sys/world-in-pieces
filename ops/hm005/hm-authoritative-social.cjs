'use strict';
const {randomBytes}=require('node:crypto');
const error=(reason,status=409)=>({status,body:{reason}});
const pair='((sender=$1 AND recipient=$2) OR (sender=$2 AND recipient=$1))';
// Actor is supplied by the authenticated hero handler, never by the request body.
async function social(pool,actor,{action,code},paused=false){
 if(['replay','watch','broadcasts'].includes(action))return require('./hm-authoritative-chronicle.cjs').chronicle(pool,actor,action,code);
 if(action==='device'){
  if(!Array.isArray(code)||code.length!==5||!['phone','tablet','desktop'].includes(code[0])||
     !code.slice(1).every(v=>Number.isInteger(v)&&v>=0&&v<=600000))return error('invalid-device',400);
  await pool.query(`INSERT INTO hm_arena.devices VALUES($1,$2,$3,$4,$5,$6,now())
   ON CONFLICT(actor) DO UPDATE SET kind=$2,load_ms=$3,lag=$4,drops=$5,errors=$6,seen=now()
   WHERE hm_arena.devices.seen<now()-interval '30 seconds'`,[actor,...code]);
  return {status:200,body:{ok:true}};
 }
 if(['salute','star','unstar'].includes(action)){
  const m=typeof code==='string'&&/^(\d{12})(?::([123]))?$/.exec(code);
  if(!m||!!m[2]!== (action==='salute'))return error('invalid-code',400);
  const {rows:[r]}=await pool.query('SELECT CASE WHEN a=$1 THEN b ELSE a END AS peer FROM hm_arena.results WHERE battle_no=$2 AND (a=$1 OR b=$1)',[actor,m[1]]);
  if(!r)return error('unavailable',404);
  if(m[2]){
   const saved=await pool.query('INSERT INTO hm_arena.salutes VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[m[1],actor,r.peer,m[2]]);
   if(!saved.rowCount)return error('already-sent');
  }else await pool.query(action==='star'?'INSERT INTO hm_arena.favorites VALUES($1,$2) ON CONFLICT DO NOTHING':'DELETE FROM hm_arena.favorites WHERE owner=$1 AND peer=$2',[actor,r.peer]);
  return {status:200,body:{ok:true}};
 }
 if(action==='career'){
  const {rows:curve}=await pool.query(`SELECT CASE WHEN a=$1 THEN after_a ELSE after_b END AS elo FROM hm_arena.rating_log WHERE a=$1 OR b=$1 ORDER BY at_time DESC,match_id DESC LIMIT 100`,[actor]);
  const {rows:rivals}=await pool.query(`WITH duels AS (
   SELECT CASE WHEN a=$1 THEN b ELSE a END AS peer,count(*)::int AS games,max(battle_no) AS num
   FROM hm_arena.results WHERE (a=$1 OR b=$1) AND battle_no IS NOT NULL GROUP BY 1)
   SELECT games,lpad(num::text,12,'0') AS number,left(c.campaign->>'name',40) AS name,f.peer IS NOT NULL AS star
   FROM duels d LEFT JOIN hm_arena.cards c ON c.account_id=d.peer LEFT JOIN hm_arena.favorites f ON f.peer=d.peer AND f.owner=$1
   ORDER BY star DESC,games DESC,num DESC LIMIT 50`,[actor]);
  const {rows:thanks}=await pool.query("SELECT lpad(battle::text,12,'0') AS number,seal FROM hm_arena.salutes WHERE recipient=$1 ORDER BY battle DESC LIMIT 10",[actor]);
  return {status:200,body:{curve:curve.map(r=>r.elo),rivals,thanks}};
 }
 if(action==='overview'){
  const {rows:[stats]}=await pool.query(`SELECT
   (SELECT count(*)::int FROM hm_arena.online) AS online,
   coalesce((SELECT elo FROM hm_arena.ratings WHERE actor=$2),1000) AS elo,
   (SELECT count(*)::int FROM hm_arena.rooms WHERE record#>>'{state,result}' IS NULL) AS battles,
   (SELECT count(*)::int FROM hm_arena.lobby l,jsonb_array_elements(l.waiting->'queue') q WHERE l.id=1 AND (q#>>'{1,expires}')::bigint>$1 AND q#>>'{1,offer}' IS NULL) AS waiting,
   count(*)::int AS played,count(*) FILTER(WHERE (a=$2 AND winner='left') OR (b=$2 AND winner='right'))::int AS wins
   FROM hm_arena.results WHERE a=$2 OR b=$2`,[Date.now(),actor]);
  const {rows:hall}=await pool.query(`SELECT q#>>'{1,ticket}' AS ticket,left(c.campaign->>'name',40) AS name,
    coalesce((SELECT elo FROM hm_arena.ratings WHERE actor=c.account_id),1000) AS elo, c.campaign->>'faction' AS faction,c.campaign->>'gender' AS gender,(q#>>'{1,profile,level}')::int AS level,
    (SELECT count(*)::int FROM hm_arena.results r WHERE (r.a=$2 AND r.b=c.account_id) OR (r.b=$2 AND r.a=c.account_id)) AS meetings
    FROM hm_arena.lobby l CROSS JOIN LATERAL jsonb_array_elements(l.waiting->'queue') q
    JOIN hm_arena.cards c ON c.account_id::text=q->>0
    WHERE l.id=1 AND c.account_id<>$2 AND q#>>'{1,ticket}' IS NOT NULL AND q#>>'{1,offer}' IS NULL
    AND (q#>>'{1,expires}')::bigint>$1 ORDER BY (q#>>'{1,since}')::bigint LIMIT 256`,[Date.now(),actor]);
  const {rows:[records]}=await pool.query(`WITH games AS (
    SELECT l.at_time,l.match_id, r.winner=CASE WHEN l.a=$1 THEN 'left' ELSE 'right' END AS won,
     CASE WHEN l.a=$1 THEN after_a ELSE after_b END AS elo,
     CASE WHEN l.a=$1 THEN delta ELSE -delta END AS gain
    FROM hm_arena.rating_log l JOIN hm_arena.results r USING(match_id)
    WHERE l.a=$1 OR l.b=$1
   ), runs AS (
    SELECT *,count(*) FILTER(WHERE NOT won) OVER (ORDER BY at_time,match_id) AS streak_group FROM games
   ), streaks AS (
    SELECT streak_group,count(*) FILTER(WHERE won)::int AS n FROM runs GROUP BY streak_group
   ) SELECT greatest(1000,max(elo)) AS peak,greatest(0,max(gain)) AS best,
    coalesce((SELECT max(n) FROM streaks),0) AS streak,
    (SELECT json_build_object('id',match_id,'elo',elo,'gain',gain) FROM games ORDER BY at_time DESC,match_id DESC LIMIT 1) AS latest
    FROM games`,[actor]);
  return {status:200,body:{...stats,hall,records}};
 }
 if(action==='leaders'){
  const {rows}=await pool.query(`SELECT left(c.campaign->>'name',40) AS name,
    r.elo,r.played,r.wins,r.actor=$1 AS me
    FROM hm_arena.ratings r JOIN hm_arena.cards c ON c.account_id=r.actor
    WHERE r.played>0 ORDER BY r.elo DESC,r.wins DESC,r.played,r.actor LIMIT 50`,[actor]);
  // Monthly net Elo change, with no reset or modification of player ratings.
  const {rows:places}=await pool.query(`WITH months AS (
    SELECT to_char(l.at_time AT TIME ZONE 'Europe/Moscow','YYYY-MM') AS season,
     v.actor,sum(v.gain)::int AS gain,count(*)::int AS played,
     count(*) FILTER(WHERE v.side=r.winner)::int AS wins
    FROM hm_arena.rating_log l JOIN hm_arena.results r USING(match_id)
    CROSS JOIN LATERAL (VALUES(l.a,l.delta,'left'),(l.b,-l.delta,'right')) v(actor,gain,side)
    GROUP BY 1,2
   ), board AS (
    SELECT *,row_number() OVER(PARTITION BY season ORDER BY gain DESC,wins DESC,played,actor)::int AS place,
     to_char(now() AT TIME ZONE 'Europe/Moscow','YYYY-MM') AS current_month FROM months
   )
   SELECT season,place,gain,played,wins,actor=$1 AS me,left(c.campaign->>'name',40) AS name,
    season=current_month AS active
   FROM board LEFT JOIN hm_arena.cards c ON c.account_id=actor
   WHERE (season=current_month AND place<=50) OR (season<current_month AND place<=3)
   ORDER BY season DESC,place`,[actor]);
  return {status:200,body:{leaders:rows,season:places.filter(x=>x.active),archive:places.filter(x=>!x.active)}};
 }
 if(action==='claim'&&typeof code==='string'&&/^[a-f0-9]{16}$/.test(code)){
  if(paused)return error('maintenance',503);
  const {rows:[gift]}=await pool.query('SELECT hm_arena.claim($1,$2) AS coins',[actor,code]);
  if(gift.coins===null)return error('hero-busy');
  return {status:200,body:gift};
 }
 if(action==='signal'||action==='mood'){
  if(!Number.isInteger(code)||code<0||code>(action==='signal'?90:5))return error('invalid-signal',400);
  if(paused)return error('maintenance');
  const [field,stamp]=action==='signal'?['phrase','sent']:['mood','changed'];
  await pool.query('INSERT INTO hm_arena.contacts(account_id) SELECT account_id FROM hm_arena.cards WHERE account_id=$1 ON CONFLICT DO NOTHING',[actor]);
  const saved=await pool.query(`INSERT INTO hm_arena.signals(actor,${field},${stamp})
   SELECT account_id,$2::smallint,now() FROM hm_arena.contacts WHERE account_id=$1
   ON CONFLICT(actor) DO UPDATE SET ${field}=$2,${stamp}=now()
   WHERE $2=0 OR hm_arena.signals.${stamp} IS NULL OR hm_arena.signals.${stamp}<=now()-interval '10 seconds'`,[actor,code]);
  if(!saved.rowCount)return error('signal-wait');
  return {status:200,body:{ok:true}};
 }
 if(!['list','request','accept','remove','challenge','decline','world-duel','world-request','world-accept'].includes(action))return error('invalid-action',400);
 if(action!=='list'&&(typeof code!=='string'||!/^[a-f0-9]{16}$/.test(code)))return error('invalid-contact',400);
 if((action==='challenge'||action==='world-duel')&&paused)return error('maintenance',503);
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  const result=await perform(c,actor,action,code);
  await c.query(result.status===200?'COMMIT':'ROLLBACK');
  return result;
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
async function perform(c,actor,action,code){
 const fromMap=action.startsWith('world-');
 if(fromMap){
  const {rows:[peer]}=await c.query(`SELECT them.actor FROM hm_arena.world_people me
   JOIN hm_arena.world_people them ON me.area=them.area AND me.actor<>them.actor
   JOIN hm_arena.cards card ON card.account_id=me.actor
   WHERE me.actor=$1 AND them.token=$2 AND least(me.seen,them.seen)>now()-interval '20 seconds'
   AND (card.campaign->split_part(me.area,':',1)->'revealed') @> jsonb_build_array(them.pos)
   AND NOT EXISTS(SELECT FROM hm_arena.members WHERE actor=them.actor::text)`,[actor,code]);
  if(!peer)return error('player-gone');
  if(action==='world-duel'){
   const gate=await c.query("UPDATE hm_arena.world_people SET challenged=now() WHERE actor=$1 AND (challenged IS NULL OR challenged<now()-interval '30 seconds')",[actor]);
   if(!gate.rowCount)return error('cooldown');
  }
  await c.query('INSERT INTO hm_arena.contacts(account_id) SELECT account_id FROM hm_arena.cards WHERE account_id=ANY($1::uuid[]) ORDER BY account_id ON CONFLICT DO NOTHING',[[actor,peer.actor]]);
  code=(await c.query('SELECT code FROM hm_arena.contacts WHERE account_id=$1',[peer.actor])).rows[0]?.code;
  action={'world-duel':'challenge','world-request':'request','world-accept':'accept'}[action];
 }
 const {rows:[self]}=await c.query('SELECT code FROM hm_arena.contacts WHERE account_id=$1',[actor]);
 if(!self){
  await c.query(`INSERT INTO hm_arena.contacts(account_id) SELECT account_id FROM hm_arena.cards
   WHERE account_id=$1 ON CONFLICT(account_id) DO NOTHING`,[actor]);
 }
 const {rows:[me]}=self?{rows:[self]}:await c.query('SELECT code FROM hm_arena.contacts WHERE account_id=$1',[actor]);
 if(!me)return error('no-trusted-profile',403);
 if(action!=='list'){
  // Serialize mutations of a pair in a deterministic order. Only accepted friends see presence.
  const {rows}=await c.query('SELECT account_id,code FROM hm_arena.contacts WHERE code=$1 OR account_id=$2 ORDER BY account_id FOR UPDATE',[code,actor]);
  const other=rows.find(x=>x.account_id!==actor)?.account_id;
  if(!other)return error('invalid-contact');
  const ids=[actor,other];
  if(action==='request'){
   const full=await c.query('SELECT sender,recipient FROM hm_arena.friendships WHERE sender=ANY($1::uuid[]) OR recipient=ANY($1::uuid[])',[ids]);
   if(ids.some(id=>full.rows.filter(x=>x.sender===id||x.recipient===id).length>=100))return error('contact-limit');
   await c.query('INSERT INTO hm_arena.friendships(sender,recipient) VALUES($1,$2) ON CONFLICT DO NOTHING',ids);
  }else if(action==='accept'){
   if(!(await c.query('UPDATE hm_arena.friendships SET accepted=true WHERE sender=$2 AND recipient=$1',ids)).rowCount)return error('invalid-contact');
  }else{
   const {rows:[link]}=await c.query('SELECT accepted FROM hm_arena.friendships WHERE '+pair,ids);
   if(!link?.accepted&&!fromMap&&action!=='decline'&&!(action==='remove'&&link))return error('invalid-contact');
   if(action==='remove')await c.query('DELETE FROM hm_arena.friendships WHERE '+pair,ids);
   if(link?.accepted||fromMap||action==='decline'){
    // Same lobby lock as matchmaking. Removal also revokes outstanding private challenges.
    const {rows:[{waiting}]}=await c.query('SELECT waiting FROM hm_arena.lobby WHERE id=1 FOR UPDATE');
    const now=Date.now();
    const invites=waiting.invites.filter(([,v])=>v.expires>now);
    if(action==='challenge'){
     if((await c.query("SELECT 1 FROM hm_arena.signals WHERE actor=$1 AND mood=5 AND changed>now()-interval '30 minutes'",[other])).rowCount)return error('quiet');
     if(fromMap&&invites.filter(([,v])=>v.target===other).length>=3)return error('already-waiting');
     if(invites.length>=256||invites.some(([,v])=>v.actor===actor)||
        waiting.queue.some(([a,q])=>a===actor&&q.expires>now)||
        (await c.query('SELECT 1 FROM hm_arena.members WHERE actor=$1',[actor])).rows.length)return error('already-waiting');
     invites.push([randomBytes(16).toString('hex'),{actor,target:other,expires:now+300000}]);
     waiting.invites=invites;
    }else{
     waiting.invites=invites.filter(([,v])=>!(v.actor===other&&v.target===actor)&&
       !(action==='remove'&&v.actor===actor&&v.target===other));
    }
    await c.query('UPDATE hm_arena.lobby SET waiting=$1::jsonb WHERE id=1',[JSON.stringify(waiting)]);
   }
  }
 }
 const {rows:friends}=await c.query(`SELECT t.code, left(h.campaign->>'name',40) AS name,
   CASE WHEN f.accepted THEN 'friend' WHEN f.sender=$1 THEN 'sent' ELSE 'received' END AS state,
   f.accepted AND o.account_id IS NOT NULL AS online,
   CASE WHEN f.accepted AND t.account_id::text IN (SELECT q->>0 FROM hm_arena.lobby l,jsonb_array_elements(l.waiting->'queue') q WHERE l.id=1 AND (q#>>'{1,expires}')::bigint>extract(epoch from now())*1000) THEN 'queue' ELSE o.zone END AS zone,
   CASE WHEN s.sent>now()-interval '3 minutes' THEN s.phrase END AS phrase,
   CASE WHEN o.account_id IS NOT NULL AND s.changed>now()-interval '30 minutes' THEN s.mood END AS mood,
   CASE WHEN f.accepted THEN h.campaign->>'faction' END AS faction
   FROM hm_arena.friendships f JOIN hm_arena.contacts t
   ON t.account_id=CASE WHEN f.sender=$1 THEN f.recipient ELSE f.sender END
   LEFT JOIN hm_arena.cards h ON h.account_id=t.account_id
   LEFT JOIN hm_arena.signals s ON s.actor=t.account_id AND f.accepted
   LEFT JOIN hm_arena.online o ON o.account_id=t.account_id AND f.accepted
   WHERE f.sender=$1 OR f.recipient=$1 ORDER BY (NOT f.accepted AND f.recipient=$1) DESC,
    (o.account_id IS NOT NULL) DESC, t.code`,[actor]);
 const {rows:inbox}=await c.query(`SELECT t.code,left(h.campaign->>'name',40) AS name, entry->>0 AS invitation
  FROM hm_arena.lobby l CROSS JOIN LATERAL jsonb_array_elements(l.waiting->'invites') entry
  JOIN hm_arena.contacts t ON t.account_id::text=entry#>>'{1,actor}'
  LEFT JOIN hm_arena.cards h ON h.account_id=t.account_id
  WHERE l.id=1 AND entry#>>'{1,target}'=$1 AND (entry#>>'{1,expires}')::bigint>$2`,[actor,Date.now()]);
 for(const f of friends)if(f.state==='friend')f.invitation=inbox.find(i=>i.code===f.code)?.invitation;
 for(const i of inbox)if(!friends.some(f=>f.code===i.code))friends.push({...i,state:'guest'});
 const {rows:[gift]}=await c.query('SELECT coins FROM hm_arena.gift WHERE singleton');
 return {status:200,body:{code:me.code,friends,gift:gift.coins}};
}
module.exports={social};
