'use strict';
const {randomBytes}=require('node:crypto');
const error=(reason,status=409)=>({status,body:{reason}});
const pair='((sender=$1 AND recipient=$2) OR (sender=$2 AND recipient=$1))';
// Actor is supplied by the authenticated hero handler, never by the request body.
// Use the Arena's own profile validation and equipment calculation. Never send the card itself.
function publicStats(d){
 const live=require('node:fs').existsSync(require('node:path').join(__dirname,'hm-live.cjs'));
 const {card}=live?require('./hm-live.cjs'):require('../server/accounts/hm-live.cjs');
 const {assembleCard}=live?require('../../tools/hm-authoritative-card.cjs'):require('./hm-authoritative-card.cjs');
 try{
  const profile=card(d);
  if(!profile)return null;
  const {level,max,stats}=assembleCard(profile);
  const {power,defense,initiative,block,ricochet,fury,cunning,venom}=stats;
  return {level,max,power,defense,initiative,block,ricochet,fury,cunning,venom};
 }catch{return null}
}
async function social(pool,actor,{action,code},paused=false){
 if(action==='faces'){
  if(paused)return error('maintenance',503);
  try{return {status:200,body:await require('./hm-authoritative-faces.cjs').handle(pool,actor,code)}}
  catch(e){if(e.message==='invalid-command')return error('face-unavailable');throw e}
 }
 if(['replay','watch','broadcasts'].includes(action))return require('./hm-authoritative-chronicle.cjs').chronicle(pool,actor,action,code);
 if(action==='say'){
  if(!Number.isInteger(code)||code<1||code>120)return error('invalid-saying',400);
  if(paused)return error('maintenance',503);
  const result=await pool.query(`WITH sent AS (
   UPDATE hm_arena.world_people SET reaction=NULL,saying=$2,reacted=now()
   WHERE actor=$1 AND seen>now()-interval '20 seconds' AND (reacted IS NULL OR reacted<=now()-interval '12 seconds')
   RETURNING saying)
   INSERT INTO hm_arena.say_counts SELECT saying,1 FROM sent
   ON CONFLICT(saying) DO UPDATE SET uses=hm_arena.say_counts.uses+1`,[actor,code]);
  return result.rowCount?{status:200,body:{ok:true}}:error('reaction-wait');
 }
 if(action==='reaction'){
  if(!Number.isInteger(code)||code<1||code>24)return error('invalid-reaction',400);
  if(paused)return error('maintenance',503);
  const updated=await pool.query(`UPDATE hm_arena.world_people SET saying=NULL,reaction=$2,reacted=now()
   WHERE actor=$1 AND seen>now()-interval '20 seconds' AND (reacted IS NULL OR reacted<=now()-interval '12 seconds')`,[actor,code]);
  return updated.rowCount?{status:200,body:{ok:true}}:error('reaction-wait');
 }
 if(action==='banner'){
  if(!Number.isInteger(code)||code<0||code>=1920)return error('invalid-banner',400);
  await pool.query('INSERT INTO hm_arena.banners VALUES($1,$2) ON CONFLICT(actor) DO UPDATE SET style=$2',[actor,code]);
  return {status:200,body:{ok:true}};
 }
 if(action==='highlights'){
  const {rows:[day]}=await pool.query(`SELECT lpad(battle_no::text,12,'0') AS number,moves,
    s.detail#>>'{fighters,left,name}' AS first,s.detail#>>'{fighters,right,name}' AS second
    FROM hm_arena.results r JOIN hm_arena.steps s ON r.match_id=s.match_id AND s.rev=0
    WHERE NOT friendly AND s.detail ? 'watch' AND battle_no IS NOT NULL
    AND ended>=now()-interval '24 hours' AND reason='hp' ORDER BY moves DESC NULLS LAST,ended DESC LIMIT 1`);
  const {rows:[card]}=await pool.query(`SELECT coalesce((SELECT style FROM hm_arena.banners WHERE actor=$1),0) AS style,
    count(*) FILTER(WHERE (a=$1 AND winner='right') OR (b=$1 AND winner='left'))::int AS losses,count(*)::int AS played,count(*) FILTER(WHERE (a=$1 AND winner='left') OR (b=$1 AND winner='right'))::int AS wins
    FROM hm_arena.results WHERE a=$1 OR b=$1`,[actor]);
  return {status:200,body:{day,card}};
 }
 if(action==='rival'){
  if(typeof code!=='string'||!/^\d{12}$/.test(code))return error('invalid-battle',400);
  const {rows}=await pool.query(`SELECT lpad(r.battle_no::text,12,'0') AS number,r.ended,r.friendly,
   CASE WHEN r.winner='draw' THEN 'draw' WHEN (r.a=$1 AND r.winner='left') OR (r.b=$1 AND r.winner='right') THEN 'win' ELSE 'loss' END AS outcome
   FROM hm_arena.results t JOIN hm_arena.results r ON (r.a=t.a AND r.b=t.b) OR (r.a=t.b AND r.b=t.a)
   WHERE t.battle_no=$2 AND (t.a=$1 OR t.b=$1) AND r.battle_no IS NOT NULL ORDER BY r.ended DESC LIMIT 50`,[actor,code]);
  return {status:200,body:{items:rows}};
 }
 if(action==='device'){
  if(!Array.isArray(code)||![5,7].includes(code.length)||!['phone','tablet','desktop'].includes(code[0])||
     !code.slice(1).every(v=>Number.isInteger(v)&&v>=0&&v<=600000))return error('invalid-device',400);
  await pool.query(`INSERT INTO hm_arena.devices(actor,kind,load_ms,lag,drops,errors,seen,reconnects,save_errors) VALUES($1,$2,$3,$4,$5,$6,now(),$7,$8)
   ON CONFLICT(actor) DO UPDATE SET kind=$2,load_ms=$3,lag=$4,drops=$5,errors=$6,reconnects=$7,save_errors=$8,seen=now()
   WHERE hm_arena.devices.seen<now()-interval '30 seconds'`,[actor,...code.slice(0,5),code[5]||0,code[6]||0]);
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
   (SELECT round(avg(q)/1000)::int FROM (SELECT queue_ms q FROM hm_arena.results
     WHERE queue_ms IS NOT NULL AND NOT friendly ORDER BY battle_no DESC LIMIT 50) recent) AS wait_seconds,
   ARRAY(SELECT CASE WHEN a=$2 THEN after_a ELSE after_b END FROM hm_arena.rating_log
     WHERE a=$2 OR b=$2 ORDER BY at_time DESC LIMIT 20) AS trend,
   (SELECT json_agg(t) FROM (SELECT left(c.campaign->>'name',40) AS name,coalesce(r.elo,1000) AS elo
     FROM hm_arena.friendships f JOIN hm_arena.cards c ON c.account_id=CASE WHEN f.sender=$2 THEN f.recipient ELSE f.sender END
     LEFT JOIN hm_arena.ratings r ON r.actor=c.account_id
     WHERE f.accepted AND (f.sender=$2 OR f.recipient=$2) ORDER BY elo DESC LIMIT 50) t) AS friends_rank,
   (SELECT hm_arena.face(account_id,campaign) FROM hm_arena.cards WHERE account_id=$2) AS face,
   (SELECT hm_arena.winter_figure(account_id,campaign) FROM hm_arena.cards WHERE account_id=$2) AS winter,
   coalesce((SELECT elo FROM hm_arena.ratings WHERE actor=$2),1000) AS elo,
   (SELECT count(*)::int FROM hm_arena.rooms WHERE record#>>'{state,result}' IS NULL) AS battles,
   (SELECT count(*)::int FROM hm_arena.lobby l,jsonb_array_elements(l.waiting->'queue') q WHERE l.id=1 AND (q#>>'{1,expires}')::bigint>$1 AND q#>>'{1,offer}' IS NULL) AS waiting,
   count(*)::int AS played,count(*) FILTER(WHERE (a=$2 AND winner='left') OR (b=$2 AND winner='right'))::int AS wins
   FROM hm_arena.results WHERE a=$2 OR b=$2`,[Date.now(),actor]);
  const {rows:hall}=await pool.query(`SELECT q#>>'{1,ticket}' AS ticket,left(c.campaign->>'name',40) AS name,
    coalesce((SELECT elo FROM hm_arena.ratings WHERE actor=c.account_id),1000) AS elo,(SELECT style FROM hm_arena.banners WHERE actor=c.account_id) AS banner, c.campaign->>'faction' AS faction,c.campaign->>'gender' AS gender,hm_arena.face(c.account_id,c.campaign) AS face,hm_arena.winter_figure(c.account_id,c.campaign) AS winter,(q#>>'{1,profile,level}')::int AS level,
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
   ) SELECT count(*) FILTER(WHERE won AND date_trunc('month',at_time AT TIME ZONE 'Europe/Moscow')=date_trunc('month',now() AT TIME ZONE 'Europe/Moscow'))::int AS "seasonWins",greatest(1000,max(elo)) AS peak,greatest(0,max(gain)) AS best,
    coalesce((SELECT n FROM streaks ORDER BY streak_group DESC LIMIT 1),0) AS current,
    coalesce((SELECT max(n) FROM streaks),0) AS streak,
    (SELECT json_build_object('id',match_id,'elo',elo,'gain',gain) FROM games ORDER BY at_time DESC,match_id DESC LIMIT 1) AS latest
    FROM games`,[actor]);
  const {rows:[forecast]}=await pool.query(`SELECT
   (SELECT percentile_disc(0.5) WITHIN GROUP(ORDER BY queue_ms) FROM (SELECT queue_ms FROM hm_arena.results WHERE NOT friendly AND queue_ms>0 ORDER BY ended DESC LIMIT 100) s) AS median,
   (SELECT count(*)::int FROM hm_arena.lobby l,jsonb_array_elements(l.waiting->'queue') q
    WHERE q->>0<>$1 AND q#>>'{1,offer}' IS NULL AND q#>>'{1,ticket}' IS NULL AND q#>>'{1,confirm}'='true'
     AND (q#>>'{1,expires}')::bigint>$2 AND abs((q#>>'{1,profile,level}')::int-$3::int)<=5) AS candidates`,
    [actor,Date.now(),Number.isInteger(code)&&code>0&&code<=10000?code:null]);
  return {status:200,body:{...stats,hall,records,forecast}};
 }
 if(action==='leaders'){
  const {rows}=await pool.query(`SELECT left(c.campaign->>'name',40) AS name,
    hm_arena.face(c.account_id,c.campaign) AS face,r.elo,r.played,r.wins,r.actor=$1 AS me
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
   , yesterday AS (
    SELECT v.actor,row_number() OVER(ORDER BY sum(v.gain) DESC,count(*) FILTER(WHERE v.side=r.winner) DESC,count(*),v.actor)::int AS old
    FROM hm_arena.rating_log l JOIN hm_arena.results r USING(match_id)
    CROSS JOIN LATERAL (VALUES(l.a,l.delta,'left'),(l.b,-l.delta,'right')) v(actor,gain,side)
    WHERE (at_time AT TIME ZONE 'Europe/Moscow')>=date_trunc('month',now() AT TIME ZONE 'Europe/Moscow')
      AND (at_time AT TIME ZONE 'Europe/Moscow')<date_trunc('day',now() AT TIME ZONE 'Europe/Moscow') GROUP BY v.actor
   ), ranked AS (SELECT *,lag(gain) OVER(PARTITION BY season ORDER BY place)-gain AS gap FROM board)
   SELECT season,place,gain,played,wins,gap,old-place AS movement,actor=$1 AS me,left(c.campaign->>'name',40) AS name,
    hm_arena.face(c.account_id,c.campaign) AS face,season=current_month AS active
   FROM ranked LEFT JOIN yesterday USING(actor) LEFT JOIN hm_arena.cards c ON c.account_id=actor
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
 if(!['list','block','unblock','request','accept','remove','challenge','decline','world-duel','world-request','world-accept','world-inspect','world-block','world-meet','world-coming','world-later'].includes(action))return error('invalid-action',400);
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
 if(['world-coming','world-later','world-meet'].includes(action)){
  const invite=action==='world-meet';
  const {rows:[pairing]}=await c.query(`SELECT me.area,me.pos,them.actor,them.pos AS destination
   FROM hm_arena.world_people me JOIN hm_arena.world_people them ON them.area=me.area AND them.actor<>me.actor
   JOIN hm_arena.friendships f ON f.accepted AND ((f.sender=me.actor AND f.recipient=them.actor) OR (f.sender=them.actor AND f.recipient=me.actor))
   JOIN hm_arena.cards a ON a.account_id=me.actor JOIN hm_arena.cards b ON b.account_id=them.actor
   WHERE me.actor=$1 AND (${invite?'them.token=$2':'them.actor=(SELECT host FROM hm_arena.rendezvous WHERE guest=$1 AND code=$2)'})
   AND least(me.seen,them.seen)>now()-interval '20 seconds'
   AND (me.pos=them.pos OR ((a.campaign->split_part(me.area,':',1)->'revealed') @> jsonb_build_array(them.pos)
      AND (b.campaign->split_part(me.area,':',1)->'revealed') @> jsonb_build_array(me.pos)))
   AND NOT EXISTS(SELECT FROM hm_arena.silence z WHERE z.blocked AND ((z.owner=me.actor AND z.peer=them.actor) OR (z.owner=them.actor AND z.peer=me.actor)))
   AND NOT EXISTS(SELECT FROM hm_arena.signals WHERE actor=them.actor AND mood=5 AND changed>now()-interval '30 minutes')
   AND NOT EXISTS(SELECT FROM hm_arena.members m JOIN hm_arena.rooms r ON m.room=r.id WHERE m.actor IN (me.actor::text,them.actor::text) AND r.record#>>'{state,result}' IS NULL)
   FOR UPDATE OF f`,[actor,code]);
  if(!pairing)return error('meeting-unavailable');
  if(invite){
   const sent=await c.query(`INSERT INTO hm_arena.rendezvous(host,guest,code,area,pos) VALUES($1,$2,$3,$4,$5)
    ON CONFLICT(host) DO UPDATE SET guest=$2,code=$3,area=$4,pos=$5,answer=NULL,created=now()
    WHERE hm_arena.rendezvous.created<=now()-interval '60 seconds'`,[actor,pairing.actor,randomBytes(8).toString('hex'),pairing.area,pairing.pos]);
   return sent.rowCount?{status:200,body:{ok:true}}:error('meeting-wait');
  }
  const answer=await c.query(`UPDATE hm_arena.rendezvous SET answer=$3 WHERE guest=$1 AND code=$2 AND answer IS NULL
   AND created>now()-interval '60 seconds' AND area=$4 AND pos=$5`,[actor,code,action.slice(6),pairing.area,pairing.destination]);
  return answer.rowCount?{status:200,body:{ok:true}}:error('meeting-unavailable');
 }
 if(fromMap){
  const {rows:[peer]}=await c.query(`SELECT them.actor FROM hm_arena.world_people me
   JOIN hm_arena.world_people them ON me.area=them.area AND me.actor<>them.actor
   JOIN hm_arena.cards card ON card.account_id=me.actor
   WHERE me.actor=$1 AND them.token=$2 AND least(me.seen,them.seen)>now()-interval '20 seconds'
   AND (me.pos=them.pos OR (card.campaign->split_part(me.area,':',1)->'revealed') @> jsonb_build_array(them.pos))
   AND NOT EXISTS(SELECT FROM hm_arena.members m JOIN hm_arena.rooms r ON r.id=m.room WHERE m.actor=them.actor::text AND r.record#>>'{state,result}' IS NULL)`,[actor,code]);
  if(!peer)return error('player-gone');
  if(action==='world-inspect'){
   const {rows:[hero]}=await c.query('SELECT a.campaign,b.campaign AS own FROM hm_arena.cards a JOIN hm_arena.cards b ON b.account_id=$2 WHERE a.account_id=$1',[peer.actor,actor]);
   const comparison={self:publicStats(hero?.own),other:publicStats(hero?.campaign)};
   const d=hero?.campaign||{},worn=new Set(Object.values(d.loadout||{}).filter(v=>typeof v==='string'));
   const gear=(Array.isArray(d.items)?d.items:[]).filter(i=>worn.has(i?.uid)&&typeof i.id==='string').slice(0,24).map(i=>i.id.slice(0,64));
   const {rows:history}=await c.query(`SELECT battle_no::text AS number,CASE WHEN winner='draw' THEN 'draw' WHEN (a=$1 AND winner='left') OR (b=$1 AND winner='right') THEN 'win' ELSE 'loss' END AS outcome
    FROM hm_arena.results WHERE ((a=$1 AND b=$2) OR (a=$2 AND b=$1)) AND battle_no IS NOT NULL ORDER BY ended DESC LIMIT 5`,[actor,peer.actor]);
   return {status:200,body:{gear,history,comparison,medals:Array.isArray(d.medals?.earned)?d.medals.earned.length:0,explorer:d.explored100===true}};
  }
  if(action==='world-duel'){
   const gate=await c.query("UPDATE hm_arena.world_people SET challenged=now() WHERE actor=$1 AND (challenged IS NULL OR challenged<now()-interval '30 seconds')",[actor]);
   if(!gate.rowCount)return error('cooldown');
  }
  await c.query('INSERT INTO hm_arena.contacts(account_id) SELECT account_id FROM hm_arena.cards WHERE account_id=ANY($1::uuid[]) ORDER BY account_id ON CONFLICT DO NOTHING',[[actor,peer.actor]]);
  code=(await c.query('SELECT code FROM hm_arena.contacts WHERE account_id=$1',[peer.actor])).rows[0]?.code;
  action={'world-block':'block','world-duel':'challenge','world-request':'request','world-accept':'accept'}[action];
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
  if(action==='block'||action==='unblock'){
   const allowed=await c.query(`SELECT 1 FROM hm_arena.friendships WHERE ${pair}
    UNION ALL SELECT 1 FROM hm_arena.lobby l,jsonb_array_elements(l.waiting->'invites') i
    WHERE i#>>'{1,actor}'=$2::uuid::text AND i#>>'{1,target}'=$1::uuid::text`,ids);
   if(!fromMap&&!allowed.rowCount&&action==='block')return error('invalid-contact');
   if(action==='block'){
    await c.query("INSERT INTO hm_arena.silence(owner,peer,blocked) VALUES($1,$2,true) ON CONFLICT(owner,peer) DO UPDATE SET blocked=true",ids);
    const {rows:[{waiting}]}=await c.query('SELECT waiting FROM hm_arena.lobby WHERE id=1 FOR UPDATE');
    waiting.invites=waiting.invites.filter(([,v])=>!(v.actor===other&&v.target===actor));
    await c.query('UPDATE hm_arena.lobby SET waiting=$1 WHERE id=1',[waiting]);
   }else await c.query('UPDATE hm_arena.silence SET blocked=false WHERE owner=$1 AND peer=$2',ids);
  }else
  if(action==='request'){
   if((await c.query('SELECT 1 FROM hm_arena.silence WHERE owner=$2 AND peer=$1 AND blocked',ids)).rowCount)return error('quiet');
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
    if(action==='decline'&&invites.some(([,v])=>v.actor===other&&v.target===actor)){
     await c.query(`INSERT INTO hm_arena.silence AS s(owner,peer,refusals,until_time) VALUES($1,$2,1,now()+interval '30 seconds')
      ON CONFLICT(owner,peer) DO UPDATE SET refusals=CASE WHEN s.until_time<now()-interval '1 day' THEN 1 ELSE least(s.refusals+1,6) END,
      until_time=now()+interval '30 seconds'*power(2,CASE WHEN s.until_time<now()-interval '1 day' THEN 0 ELSE least(s.refusals,5) END)`,ids);
    }
    if(action==='challenge'){
     if((await c.query('SELECT 1 FROM hm_arena.silence WHERE owner=$2 AND peer=$1 AND (blocked OR until_time>now())',ids)).rowCount)return error('quiet');
     if((await c.query("SELECT 1 FROM hm_arena.signals WHERE actor=$1 AND mood=5 AND changed>now()-interval '30 minutes'",[other])).rowCount)return error('quiet');
     if(fromMap&&invites.filter(([,v])=>v.target===other).length>=3)return error('already-waiting');
     if(invites.length>=256||invites.some(([,v])=>v.actor===actor)||
        waiting.queue.some(([a,q])=>a===actor&&q.expires>now)||
        (await c.query('SELECT 1 FROM hm_arena.members WHERE actor=$1',[actor])).rows.length)return error('already-waiting');
     await c.query(`INSERT INTO hm_arena.challenge_totals(day,sent,from_map) VALUES((now() AT TIME ZONE 'Europe/Moscow')::date,1,$1)
      ON CONFLICT(day) DO UPDATE SET sent=hm_arena.challenge_totals.sent+1,from_map=hm_arena.challenge_totals.from_map+excluded.from_map`,[fromMap?1:0]);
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
 const {rows:friends}=await c.query(`SELECT t.code,h.campaign->>'gender' AS gender, left(h.campaign->>'name',40) AS name,
   CASE WHEN f.accepted THEN 'friend' WHEN f.sender=$1 THEN 'sent' ELSE 'received' END AS state,
   f.accepted AND o.account_id IS NOT NULL AS online,
   CASE WHEN f.accepted AND t.account_id::text IN (SELECT q->>0 FROM hm_arena.lobby l,jsonb_array_elements(l.waiting->'queue') q WHERE l.id=1 AND (q#>>'{1,expires}')::bigint>extract(epoch from now())*1000) THEN 'queue' ELSE o.zone END AS zone,
   CASE WHEN s.sent>now()-interval '3 minutes' THEN s.phrase END AS phrase,
   CASE WHEN o.account_id IS NOT NULL AND s.changed>now()-interval '30 minutes' THEN s.mood END AS mood,
   CASE WHEN f.accepted THEN h.campaign->>'faction' END AS faction
   FROM hm_arena.friendships f JOIN hm_arena.contacts t
   ON t.account_id=CASE WHEN f.sender=$1 THEN f.recipient ELSE f.sender END
   LEFT JOIN hm_arena.cards h ON h.account_id=t.account_id
   LEFT JOIN hm_arena.signals s ON s.actor=t.account_id AND f.accepted AND NOT EXISTS(SELECT FROM hm_arena.silence z WHERE z.owner=$1 AND z.peer=t.account_id AND z.blocked)
   LEFT JOIN hm_arena.online o ON o.account_id=t.account_id AND f.accepted
   WHERE f.sender=$1 OR f.recipient=$1 ORDER BY (NOT f.accepted AND f.recipient=$1) DESC,
    (o.account_id IS NOT NULL) DESC, t.code`,[actor]);
 const {rows:inbox}=await c.query(`SELECT t.code,h.campaign->>'faction' AS faction,h.campaign->>'gender' AS gender,left(h.campaign->>'name',40) AS name, entry->>0 AS invitation
  FROM hm_arena.lobby l CROSS JOIN LATERAL jsonb_array_elements(l.waiting->'invites') entry
  JOIN hm_arena.contacts t ON t.account_id::text=entry#>>'{1,actor}'
  LEFT JOIN hm_arena.cards h ON h.account_id=t.account_id
  WHERE l.id=1 AND entry#>>'{1,target}'=$1 AND (entry#>>'{1,expires}')::bigint>$2`,[actor,Date.now()]);
 for(const f of friends)if(f.state==='friend')f.invitation=inbox.find(i=>i.code===f.code)?.invitation;
 for(const i of inbox)if(!friends.some(f=>f.code===i.code))friends.push({...i,state:'guest'});
 const {rows:blocked}=await c.query(`SELECT t.code,left(h.campaign->>'name',40) AS name FROM hm_arena.silence z JOIN hm_arena.contacts t ON t.account_id=z.peer LEFT JOIN hm_arena.cards h ON h.account_id=z.peer WHERE z.owner=$1 AND z.blocked`,[actor]);
 const {rows:[gift]}=await c.query('SELECT coins FROM hm_arena.gift WHERE singleton');
 return {status:200,body:{code:me.code,friends,blocked,gift:gift.coins}};
}
module.exports={social};
