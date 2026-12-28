'use strict';
function createHandler({pool,identify,verifyWrite,services}){
 const svc=services||{...require('./hm-analytics-store.cjs'),...require('./hm-analytics-detail.cjs'),...require('./hm-analytics-admin.cjs'),...require('./hm-analytics-summary.cjs'),...require('./hm-analytics-trends.cjs'),...require('./hm-analytics-balance.cjs')};
 const reply=(status,body)=>({status,headers:{'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff'},body});
 return async function handle(req){
 try{
 const principal=await identify(req);
 if(!principal||principal.canReadAnalytics!==true)return reply(403,{error:'forbidden'});
 const u=new URL(req.path,'https://analytics.invalid'),q=u.searchParams;
 const days=()=>q.has('days')?Number(q.get('days')):30,staff=()=>q.get('staff')==='1';
 if(req.method==='GET'){
 if(u.pathname==='/api/analytics/online'){
  const {rows}=await pool.query(`SELECT p.public_id,c.character_id,h.campaign->>'name' AS name,o.zone,o.started,o.seen
  FROM hm_arena.online o JOIN hm_analytics.players p USING(account_id)
  LEFT JOIN hm_analytics.latest h USING(account_id)
  LEFT JOIN hm_analytics.characters c ON c.account_id=o.account_id::text ORDER BY o.seen DESC`);
  return reply(200,{items:rows});
 }
 if(u.pathname==='/api/analytics/battle'){
  const n=q.get('number');
  if(!/^[0-9]{12}$/.test(n))return reply(400,{error:'number'});
  const {rows:[battle]}=await pool.query(`SELECT r.ended,r.reason,r.moves,r.winner,r.friendly,
    a.campaign->>'name' AS first,b.campaign->>'name' AS second,
    (SELECT jsonb_agg(jsonb_build_object('rev',s.rev,'at',s.at,'detail',s.detail) ORDER BY s.rev)
     FROM hm_arena.steps s WHERE s.match_id=r.match_id) AS steps
   FROM hm_arena.results r LEFT JOIN hm_analytics.latest a ON a.account_id=r.a
    LEFT JOIN hm_analytics.latest b ON b.account_id=r.b WHERE r.battle_no=$1`,[n]);
  return reply(200,{battle:battle||null});
 }
 if(u.pathname==='/api/analytics/matches'){
  const {rows}=await pool.query(`SELECT lpad(r.battle_no::text,12,'0') AS number,r.ended,r.winner,r.friendly,r.moves,r.reason,r.queue_ms,a.campaign->>'name' AS first,b.campaign->>'name' AS second
  FROM hm_arena.results r LEFT JOIN hm_analytics.latest a ON r.a=a.account_id
  LEFT JOIN hm_analytics.latest b ON r.b=b.account_id ORDER BY r.ended DESC LIMIT 100`);
  const {rows:daily}=await pool.query(`WITH days AS (
    SELECT (now() AT TIME ZONE 'Europe/Moscow')::date - i AS day FROM generate_series(0,6) AS i
   ), recent AS (
    SELECT (ended AT TIME ZONE 'Europe/Moscow')::date AS day,a,b,winner,friendly,reason,moves,queue_ms
    FROM hm_arena.results WHERE ended >= ((SELECT min(day) FROM days)::timestamp AT TIME ZONE 'Europe/Moscow')
   ), participants AS (
    SELECT day,a FROM recent UNION SELECT day,b FROM recent
   )
   SELECT to_char(d.day,'YYYY-MM-DD') AS day, count(r.a)::int AS battles,
    count(*) FILTER (WHERE reason='timeout-limit')::int AS timeouts,
    count(*) FILTER (WHERE reason='invalid-limit')::int AS invalid,
    round(avg(moves),1)::float AS avg_moves,
    count(queue_ms)::int AS samples,max(queue_ms) AS longest_ms,
    count(*) FILTER (WHERE queue_ms<10000)::int AS fast_matches,
    count(*) FILTER (WHERE queue_ms>=60000)::int AS over_minute,
    percentile_disc(0.5) WITHIN GROUP (ORDER BY queue_ms) AS median_ms,
    percentile_disc(0.95) WITHIN GROUP (ORDER BY queue_ms) AS p95_ms,
    count(*) FILTER (WHERE friendly)::int AS invitations,
    count(*) FILTER (WHERE winner='draw')::int AS draws,
    (SELECT count(*)::int FROM participants p WHERE p.day=d.day) AS players
   FROM days d LEFT JOIN recent r ON r.day=d.day GROUP BY d.day ORDER BY d.day DESC`);
  const {rows:[health]}=await pool.query("SELECT *,seen>now()-interval '45 seconds' AS fresh FROM hm_arena.health");
  return reply(200,{items:rows,daily,health});
 }
 if(u.pathname==='/api/analytics/players'){
  const after=q.get('after');
  if(after&&!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(after))return reply(400,{error:'cursor'});
  const {rows}=await pool.query(`SELECT p.public_id AS id,p.first_session,h.saved_at,h.revision,
  h.campaign->>'name' AS name,a.role,a.character_id FROM hm_analytics.players p
  LEFT JOIN hm_analytics.latest h USING(account_id)
  LEFT JOIN hm_analytics.characters a ON a.account_id=p.account_id::text
  WHERE ($1::uuid IS NULL OR p.public_id>$1) ORDER BY p.public_id LIMIT 51`,[after||null]);
  return reply(200,{players:rows.slice(0,50),next:rows.length>50?rows[49].id:null});
 }
 if(u.pathname==='/api/analytics/trends')return reply(200,await svc.trends(pool,{days:days(),includeStaff:staff()}));
 if(u.pathname==='/api/analytics/summary')return reply(200,await svc.summary(pool,{days:days(),includeStaff:staff()}));
 if(u.pathname==='/api/analytics/balance')return reply(200,await svc.balance(pool,{days:days(),includeStaff:staff(),mode:q.get('mode')||'pvp',source:q.get('source')||'server'}));
 if(u.pathname==='/api/analytics/characters')return reply(200,await svc.listCharacters(pool,{limit:q.has('limit')?Number(q.get('limit')):50,after:q.get('after'),role:q.get('role')||null,search:q.get('search')||'',faction:q.get('faction')||null,favorite:q.get('favorite')==='1'}));
 }
 const match=/^\/api\/analytics\/characters\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})(\/notes)?$/i.exec(u.pathname);
 if(match){
 const id=match[1];
 if(req.method==='GET'&&!match[2]){
 const result=await svc.getCharacter(pool,id);
 return result?reply(200,result):reply(404,{error:'not-found'});
 }
 if(req.method==='GET'&&match[2]){
 const {rows}=await pool.query('SELECT id::text,body,created_at FROM hm_analytics.notes WHERE character_id=$1 ORDER BY id DESC LIMIT 100',[id]);
 return reply(200,{notes:rows});
 }
 if(req.method==='POST'&&!match[2]){
 if(principal.canManageAnalytics!==true||!await verifyWrite(req,principal))return reply(403,{error:'forbidden'});
 if(typeof req.raw!=='string'||Buffer.byteLength(req.raw)>16384)return reply(400,{error:'invalid-body'});
 let cmd;try{cmd=JSON.parse(req.raw)}catch{return reply(400,{error:'invalid-body'})}
 return reply(200,await svc.change(pool,principal,id,cmd));
 }
 }
 return reply(404,{error:'not-found'});
 }catch(e){
 const known=['invalid-filter','invalid-limit','invalid-role','invalid-cursor','invalid-id','invalid-command'];
 return reply(known.includes(e.message)?400:e.message==='not-found'?404:e.message==='forbidden'?403:500,{error:known.includes(e.message)?e.message:e.message==='not-found'?'not-found':e.message==='forbidden'?'forbidden':'unavailable'});
 }
 };
}
module.exports={createHandler};

