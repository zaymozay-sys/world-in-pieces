'use strict';
const {randomBytes}=require('node:crypto');
const error=(reason,status=409)=>({status,body:{reason}});
const pair='((sender=$1 AND recipient=$2) OR (sender=$2 AND recipient=$1))';
// Actor is supplied by the authenticated hero handler, never by the request body.
async function social(pool,actor,{action,code},paused=false){
 if(action==='overview'){
  const {rows:[stats]}=await pool.query(`SELECT
   (SELECT count(*)::int FROM hm_arena.online) AS online,
   (SELECT count(*)::int FROM hm_arena.rooms WHERE record#>>'{state,result}' IS NULL) AS battles,
   (SELECT count(*)::int FROM hm_arena.lobby l,jsonb_array_elements(l.waiting->'queue') q WHERE l.id=1 AND (q#>>'{1,expires}')::bigint>$1 AND q#>>'{1,offer}' IS NULL) AS waiting,
   count(*)::int AS played,count(*) FILTER(WHERE (a=$2 AND winner='left') OR (b=$2 AND winner='right'))::int AS wins
   FROM hm_arena.results WHERE a=$2 OR b=$2`,[Date.now(),actor]);
  const {rows:hall}=await pool.query(`SELECT q#>>'{1,ticket}' AS ticket,left(c.campaign->>'name',40) AS name,
    c.campaign->>'faction' AS faction,(q#>>'{1,profile,level}')::int AS level,
    (SELECT count(*)::int FROM hm_arena.results r WHERE (r.a=$2 AND r.b=c.account_id) OR (r.b=$2 AND r.a=c.account_id)) AS meetings
    FROM hm_arena.lobby l CROSS JOIN LATERAL jsonb_array_elements(l.waiting->'queue') q
    JOIN hm_arena.cards c ON c.account_id::text=q->>0
    WHERE l.id=1 AND c.account_id<>$2 AND q#>>'{1,ticket}' IS NOT NULL AND q#>>'{1,offer}' IS NULL
    AND (q#>>'{1,expires}')::bigint>$1 ORDER BY (q#>>'{1,since}')::bigint LIMIT 256`,[Date.now(),actor]);
  return {status:200,body:{...stats,hall}};
 }
 if(action==='leaders'){
  const {rows}=await pool.query(`WITH games AS (
   SELECT side.id,CASE WHEN winner=side.key THEN 3 WHEN winner='draw' THEN 1 ELSE 0 END points
   FROM hm_arena.results CROSS JOIN LATERAL (VALUES(a,'left'),(b,'right')) side(id,key)
   WHERE NOT friendly AND battle_no IS NOT NULL
  ), top_players AS (
   SELECT id,sum(points)::int score,count(*)::int played,count(*) FILTER(WHERE points=3)::int wins
   FROM games GROUP BY id ORDER BY score DESC,wins DESC,played,id LIMIT 50
  ) SELECT left(campaign->>'name',40) AS name,score,played,wins,id=$1 AS me
    FROM top_players JOIN hm_arena.cards ON account_id=id ORDER BY score DESC,wins DESC,played,id`,[actor]);
  return {status:200,body:{leaders:rows}};
 }
 if(action==='claim'&&typeof code==='string'&&/^[a-f0-9]{16}$/.test(code)){
  if(paused)return error('maintenance',503);
  const {rows:[gift]}=await pool.query('SELECT hm_arena.claim($1,$2) AS coins',[actor,code]);
  if(gift.coins===null)return error('hero-busy');
  return {status:200,body:gift};
 }
 if(!['list','request','accept','remove','challenge','decline'].includes(action))return error('invalid-action',400);
 if(action!=='list'&&(typeof code!=='string'||!/^[a-f0-9]{16}$/.test(code)))return error('invalid-contact',400);
 if(action==='challenge'&&paused)return error('maintenance',503);
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  const result=await perform(c,actor,action,code);
  await c.query(result.status===200?'COMMIT':'ROLLBACK');
  return result;
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
async function perform(c,actor,action,code){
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
   if(!link || (!link.accepted&&action!=='remove'))return error('invalid-contact');
   if(action==='remove')await c.query('DELETE FROM hm_arena.friendships WHERE '+pair,ids);
   if(link.accepted){
    // Same lobby lock as matchmaking. Removal also revokes outstanding private challenges.
    const {rows:[{waiting}]}=await c.query('SELECT waiting FROM hm_arena.lobby WHERE id=1 FOR UPDATE');
    const now=Date.now();
    const invites=waiting.invites.filter(([,v])=>v.expires>now);
    if(action==='challenge'){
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
   f.accepted AND o.account_id IS NOT NULL AS online,o.zone,
   CASE WHEN f.accepted THEN h.campaign->>'faction' END AS faction
   FROM hm_arena.friendships f JOIN hm_arena.contacts t
   ON t.account_id=CASE WHEN f.sender=$1 THEN f.recipient ELSE f.sender END
   LEFT JOIN hm_arena.cards h ON h.account_id=t.account_id
   LEFT JOIN hm_arena.online o ON o.account_id=t.account_id AND f.accepted
   WHERE f.sender=$1 OR f.recipient=$1 ORDER BY t.code`,[actor]);
 const {rows:inbox}=await c.query(`SELECT t.code, entry->>0 AS invitation
  FROM hm_arena.lobby l CROSS JOIN LATERAL jsonb_array_elements(l.waiting->'invites') entry
  JOIN hm_arena.contacts t ON t.account_id::text=entry#>>'{1,actor}'
  WHERE l.id=1 AND entry#>>'{1,target}'=$1 AND (entry#>>'{1,expires}')::bigint>$2`,[actor,Date.now()]);
 for(const f of friends)if(f.state==='friend')f.invitation=inbox.find(i=>i.code===f.code)?.invitation;
 const {rows:[gift]}=await c.query('SELECT coins FROM hm_arena.gift WHERE singleton');
 return {status:200,body:{code:me.code,friends,gift:gift.coins}};
}
module.exports={social};
