'use strict';
function createHandler({pool,identify,verifyWrite,services}){
 const svc=services||{...require('./hm-analytics-store.cjs'),...require('./hm-analytics-detail.cjs'),...require('./hm-analytics-admin.cjs'),...require('./hm-analytics-summary.cjs'),...require('./hm-analytics-trends.cjs'),...require('./hm-analytics-balance.cjs')};
 const reply=(status,body)=>({status,headers:{'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff'},body});
 return async function handle(req){
 try{
 const principal=await identify(req);
 if(!principal||principal.canReadAnalytics!==true)return reply(403,{error:'forbidden'});
 const u=new URL(req.path,'https://analytics.invalid'),q=u.searchParams;
 if(u.pathname==='/api/analytics/heart'&&req.method==='GET'){
   if(principal.canManageAnalytics!==true)return reply(403,{error:'forbidden'});
   return reply(200,await require('./hm-heart.cjs').report(pool));
 }
 if(['/api/analytics/vault','/api/analytics/faces'].includes(u.pathname)){
   if(principal.canManageAnalytics!==true||!principal.id)return reply(403,{error:'forbidden'});
   if(q.size||!['GET','POST'].includes(req.method))throw Error('invalid-command');
   let cmd=null;
   if(req.method==='POST'){
     if(!await verifyWrite(req,principal))return reply(403,{error:'forbidden'});
     if(typeof req.raw!=='string'||Buffer.byteLength(req.raw)>16384)throw Error('invalid-command');
     try{cmd=JSON.parse(req.raw)}catch{throw Error('invalid-command')}
     if(!cmd||typeof cmd!=='object'||Array.isArray(cmd))throw Error('invalid-command');
   }
   if(u.pathname==='/api/analytics/faces'){
    const data=await require('./hm-authoritative-faces.cjs').handle(pool,principal.id,cmd,true);
    return reply(data.error?400:200,data);
   }
   return reply(200,await require('./hm-spark-vault.cjs').handle(pool,principal.id,cmd));
 }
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
 if(u.pathname==='/api/analytics/visibility'){
  if(principal.canManageAnalytics!==true)return reply(403,{error:'forbidden'});
  const names=['a','b'].map(k=>(q.get(k)||'').trim());
  if(names.some(n=>!n||n.length>40)||names[0]===names[1])return reply(400,{error:'names'});
  // Unique names only. Never expose a profile, a seed, a token or the fog list.
  const {rows}=await pool.query(`WITH pair AS MATERIALIZED (
   SELECT * FROM hm_arena.map_diagnostics WHERE name IN ($1,$2) LIMIT 3
  )
  SELECT a.name,CASE WHEN a.fighting THEN 'battle' WHEN NOT a.fresh THEN 'offline'
   WHEN b.fighting THEN 'other-battle' WHEN NOT b.fresh THEN 'other-offline'
   WHEN a.area<>b.area THEN 'area'
   WHEN a.pos=b.pos OR (c.campaign->split_part(a.area,':',1)->'revealed') @> jsonb_build_array(b.pos) THEN 'visible'
   ELSE 'fog' END AS reason
  FROM pair a JOIN pair b ON a.name<>b.name LEFT JOIN hm_analytics.latest c ON c.account_id=a.actor
  WHERE (SELECT count(*) FROM pair)=2 ORDER BY a.name=$1 DESC`,names);
  return reply(200,{items:rows});
 }
 if(u.pathname==='/api/analytics/encounters'){
  if(principal.canManageAnalytics!==true)return reply(403,{error:'forbidden'});
  const name=(q.get('name')||'').trim();
  if(!name||name.length>40)return reply(400,{error:'name'});
  const {rows}=await pool.query(`SELECT r.battle_no::text AS number,r.ended,
    a.campaign->>'name' AS first,b.campaign->>'name' AS second,r.friendly,r.reason
    FROM hm_arena.results r LEFT JOIN hm_analytics.latest a ON r.a=a.account_id
    LEFT JOIN hm_analytics.latest b ON r.b=b.account_id
    WHERE r.battle_no IS NOT NULL AND (lower(a.campaign->>'name')=lower($1) OR lower(b.campaign->>'name')=lower($1))
    ORDER BY r.ended DESC LIMIT 100`,[name]);
  return reply(200,{items:rows});
 }
 if(u.pathname==='/api/analytics/matches'){
  const {rows:promo}=await pool.query(`SELECT event,sum(hits)::text AS hits FROM hm_arena.promo351
    WHERE day >= (now() AT TIME ZONE 'Europe/Moscow')::date-29 GROUP BY event ORDER BY event`);
  const density=principal.canManageAnalytics===true?(await pool.query('SELECT * FROM hm_arena.map_density')).rows:[];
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
    round(avg(queue_ms)) AS average_ms,count(queue_ms)::int AS samples,max(queue_ms) AS longest_ms,
    count(*) FILTER (WHERE queue_ms<10000)::int AS fast_matches,
    count(*) FILTER (WHERE queue_ms>=60000)::int AS over_minute,
    percentile_disc(0.5) WITHIN GROUP (ORDER BY queue_ms) AS median_ms,
    percentile_disc(0.95) WITHIN GROUP (ORDER BY queue_ms) AS p95_ms,
    count(*) FILTER (WHERE friendly)::int AS invitations,
    count(*) FILTER (WHERE winner='draw')::int AS draws,
    (SELECT count(*)::int FROM participants p WHERE p.day=d.day) AS players
   FROM days d LEFT JOIN recent r ON r.day=d.day GROUP BY d.day ORDER BY d.day DESC`);
  const {rows:[health]}=await pool.query("SELECT *,seen>now()-interval '45 seconds' AS fresh FROM hm_arena.health");
  const {rows:devices}=await pool.query(`SELECT kind,count(*) AS n,round(avg(load_ms)) AS load,round(avg(lag)) AS lag,
   sum(drops) AS drops,sum(reconnects) AS reconnects,sum(save_errors) AS save_errors,sum(errors) AS errors FROM hm_arena.devices WHERE seen>now()-interval '1 hour' GROUP BY kind`);
  const {rows:venues}=await pool.query('SELECT * FROM hm_arena.venue_counts ORDER BY heroes DESC');
  const repeats=principal.canManageAnalytics===true?(await pool.query('SELECT * FROM hm_arena.repeat_pairs')).rows:[];
  const {rows:series}=await pool.query("SELECT seen,online_count,active,p95 FROM hm_arena.load_samples WHERE seen>now()-interval '24 hours' ORDER BY seen");
  const {rows:sayings}=await pool.query('SELECT saying,uses::text FROM hm_arena.say_counts ORDER BY uses DESC');
  const {rows:locations}=await pool.query('SELECT * FROM hm_arena.map_activity ORDER BY heroes DESC');
  const {rows:challenges}=await pool.query("SELECT to_char(day,'YYYY-MM-DD') AS day,sent,from_map,accepted FROM hm_arena.challenge_totals ORDER BY day DESC LIMIT 7");
  return reply(200,{items:rows,daily,health,devices,locations,promo,density,venues,repeats,series,sayings,challenges,diagnose:principal.canManageAnalytics===true});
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
 if(u.pathname==='/api/analytics/treasury')return reply(200,await treasury(pool,days(),staff()));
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
// Generated lookup data from js/items.js and js/hero.js, checked by treasury.test.js.
const treasuryCatalog={"crown-sword":"Корона","crown-shield":"Корона","crown-head":"Корона","crown-chest":"Корона","crown-amulet":"Корона","rune-hammer":"Руна","rune-head":"Руна","rune-chest":"Руна","rune-arms":"Руна","rune-legs":"Руна","grove-bow":"Роща","grove-head":"Роща","grove-chest":"Роща","grove-legs":"Роща","grove-amulet":"Роща","scale-blade":"Чешуя","scale-shield":"Чешуя","scale-chest":"Чешуя","scale-arms":"Чешуя","scale-amulet":"Чешуя","guard-head":"Страж","guard-chest":"Страж","guard-arms":"Страж","guard-legs":"Страж","guard-shield":"Страж","berserk-axe":"Берсерк","berserk-head":"Берсерк","berserk-chest":"Берсерк","berserk-arms":"Берсерк","berserk-legs":"Берсерк","berserk-amulet":"Берсерк","mage-staff":"Чародей","mage-head":"Чародей","mage-chest":"Чародей","mage-arms":"Чародей","mage-legs":"Чародей","mage-amulet":"Чародей","wand-dagger":"Странник","wand-blade":"Странник","wand-head":"Странник","wand-chest":"Странник","wand-legs":"Странник","wand-amulet":"Странник","sea-cutlass":"Морской волк","sea-harpoon":"Морской волк","sea-buckler":"Морской волк","sea-head":"Морской волк","sea-chest":"Морской волк","sea-arms":"Морской волк","sea-legs":"Морской волк","sea-amulet":"Морской волк","crown-shoulders":"Корона","crown-gloves":"Корона","rune-shoulders":"Руна","rune-gloves":"Руна","grove-shoulders":"Роща","grove-gloves":"Роща","scale-shoulders":"Чешуя","scale-gloves":"Чешуя","crown-belt":"Корона","rune-belt":"Руна","grove-belt":"Роща","scale-belt":"Чешуя","guard-belt":"Страж","berserk-belt":"Берсерк","mage-belt":"Чародей","wand-belt":"Странник","sea-belt":"Морской волк","swift-head":"Стриж","swift-chest":"Стриж","swift-arms":"Стриж","swift-legs":"Стриж","swift-feather":"Стриж","archer-bow":"Стрелок","archer-hood":"Стрелок","archer-jacket":"Стрелок","archer-gloves":"Стрелок","archer-quiver":"Стрелок","ancient-shield":"Древний панцирь","ancient-head":"Древний панцирь","ancient-chest":"Древний панцирь","ancient-shoulders":"Древний панцирь","ancient-legs":"Древний панцирь","tracker-knife":"Следопыт","tracker-hat":"Следопыт","tracker-cloak":"Следопыт","tracker-leash":"Следопыт","tracker-compass":"Следопыт","moon-head":"Лунный","moon-chest":"Лунный","moon-arms":"Лунный","moon-legs":"Лунный","moon-amulet":"Лунный","granite-shield":"Гранитный","granite-head":"Гранитный","granite-chest":"Гранитный","granite-shoulders":"Гранитный","granite-legs":"Гранитный","hammer-weapon":"Молот","hammer-head":"Молот","hammer-chest":"Молот","hammer-arms":"Молот","hammer-legs":"Молот","bastion-shield":"Бастион","bastion-head":"Бастион","bastion-chest":"Бастион","bastion-arms":"Бастион","bastion-legs":"Бастион","legend-blade":"Легенда Подземелий","legend-crown":"Легенда Подземелий","legend-robe":"Легенда Подземелий","legend-gloves":"Легенда Подземелий","legend-amulet":"Легенда Подземелий","swift-dagger":"Стриж","swift-gloves":"Стриж","archer-shoulders":"Стрелок","archer-legs":"Стрелок","ancient-mace":"Древний панцирь","ancient-arms":"Древний панцирь","tracker-legs":"Следопыт","tracker-gloves":"Следопыт","hammer-gloves":"Молот","hammer-shoulders":"Молот","bastion-shield-r":"Бастион","bastion-shoulders":"Бастион","legend-legs":"Легенда Подземелий","legend-shoulders":"Легенда Подземелий","moon-sickle":"Лунный","moon-gloves":"Лунный","granite-mace":"Гранитный","granite-gloves":"Гранитный"};
const treasuryLevels=[0,50,130,260,430,650,910,1210,1550,1920,2320,2740,3180,3640,4130,4640,5170,5730,6310,6920,7560,8230,8930,9660,10420,11220,12050,12920,13830,14780,15780,16830,17930,19080,20280,21530,22830,24180,25580,27030,28580,30180,31830,33580,35380,37280,39230,41280,43430,45680,47980,50380,52880,55530,58280,61130,64130,67230,70480,73830,77330,80980,84780,88780,92930,97230,101730,106430,111330,116430,121730,127280,133030,139030,145330,151880,158730,165880,173330,181130,189280,197780,206630,215880,225580,235680,246280,257280,268780,280880,293480,306680,320480,334880,349880,365580,381980,399080,416980,435680];
const channels=['shop','forge','market','alchemist','stable','tavern','lighthouse','home','battle','other'];
const barriers=['prices','difficulty','controls','connection','time','other'];
const valid=n=>Number.isSafeInteger(n)&&n>=0;
function summarizeTreasury(rows,days,now){
 const day=Math.floor((now+10800000)/86400000),first=day-days+1;
 const levels=new Map(),sets=new Map(),flows=new Map(),daily=new Map(),causes=new Map();
 const balances=[];
 let observed=0,invalid=0,beginners=0,inactive=0,early=0,poor=0,answered=0,unranked=0;
 function bucket(map,key){
   if(!map.has(key))map.set(key,{key,income:0,expense:0,profiles:0});
   return map.get(key);
 }
 for(const r of rows){
   const balance=r.coins,level=valid(r.xp)?treasuryLevels.filter(x=>x<=r.xp).length:0;
   if(valid(balance))balances.push(balance);
   if(level){
     const group=bucket(levels,level);
     group.current=(group.current||0)+1;
     if(valid(balance)){group.wallet=(group.wallet||0)+balance;group.known=(group.known||0)+1;}
   }else unranked++;
   const equipped=new Map();
   for(const id of new Set(r.gear||[])){
     if(!Object.hasOwn(treasuryCatalog,id))continue;
     const name=treasuryCatalog[id];
     equipped.set(name,(equipped.get(name)||0)+1);
   }
   for(const [name,n] of equipped){
     if(!sets.has(name))sets.set(name,{name,wearers:0,parts:0,two:0});
     const set=sets.get(name);set.wearers++;set.parts+=n;if(n>=2)set.two++;
   }
   const seen=new Set();
   for(const row of Array.isArray(r.journal)?r.journal:[]){
     if(!Array.isArray(row)||row.length!==5){invalid++;continue;}
     const [date,l,tag,plus,minus]=row;
     if(!Number.isInteger(date)||date>day||!Number.isInteger(l)||l<1||l>100||
        !channels.includes(tag)||!valid(plus)||!valid(minus)||plus>1e12||minus>1e12){invalid++;continue;}
     if(date<first)continue;
     for(const b of [bucket(levels,l),bucket(flows,tag),bucket(daily,date)]){
       b.income+=plus;b.expense+=minus;
       if(!seen.has(b)){b.profiles++;seen.add(b);}
     }
   }
   if(seen.size)observed++;
   const last=new Date(r.last_seen).getTime();
   const idle=!!r.last_seen&&Number.isFinite(last)&&now-last>=7*86400000;
   const beginner=level>=1&&level<=10;
   if(beginner){
     beginners++;
     if(idle){inactive++;if(r.wins===0)early++;if(balance===0)poor++;}
   }
   if(Array.isArray(r.barrier)&&Number.isInteger(r.barrier[0])&&r.barrier[0]>=first&&r.barrier[0]<=day&&barriers.includes(r.barrier[1])){
     const key=r.barrier[1];answered++;
     if(!causes.has(key))causes.set(key,{key,all:0,newbies:0,idle:0});
     const b=causes.get(key);b.all++;if(beginner){b.newbies++;if(idle)b.idle++;}
   }
 }
 balances.sort((a,b)=>a-b);
 const pct=q=>balances.length?balances[Math.ceil(q*balances.length)-1]:null;
 const ordered=m=>[...m.values()].sort((a,b)=>a.key-b.key);
 return {days,total:rows.length,known:balances.length,unranked,observed,invalid,
   totalCoins:balances.reduce((a,b)=>a+b,0),median:pct(.5),p90:pct(.9),
   beginners,inactive,early,poor,answered,levels:ordered(levels),daily:ordered(daily),
   sets:[...sets.values()].sort((a,b)=>b.wearers-a.wearers),flows:[...flows.values()],causes:[...causes.values()]};
}
async function treasury(pool,days,staff){
 if(![1,7,30,90].includes(days))throw Error('invalid-filter');
 const now=Date.now(),start=(Math.floor((now+10800000)/86400000)-days+1)*86400000-10800000;
 const {rows}=await pool.query(`
 WITH recent AS (
   SELECT character_id,max(occurred_at) AS seen FROM hm_analytics.events
   WHERE source='server' AND kind IN ('session_start','session_end','battle_end')
   AND occurred_at BETWEEN now()-interval '7 days' AND now() GROUP BY character_id
 )
 SELECT h.campaign->'xp' AS xp,h.campaign->'coins' AS coins,h.campaign->'wins' AS wins,
 greatest(h.saved_at,r.seen) AS last_seen,
 CASE WHEN pg_column_size(h.campaign->'treasury')<=65536 THEN h.campaign->'treasury' END AS journal,
 CASE WHEN pg_column_size(h.campaign->'playBarrier')<128 THEN h.campaign->'playBarrier' END AS barrier,
 ARRAY(SELECT i->>'id' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(h.campaign->'items')='array'
 THEN h.campaign->'items' ELSE '[]'::jsonb END) i WHERE i->>'uid' IN
 (SELECT value FROM jsonb_each_text(CASE WHEN jsonb_typeof(h.campaign->'loadout')='object'
 THEN h.campaign->'loadout' ELSE '{}'::jsonb END)) LIMIT 14) AS gear
 FROM hm_analytics.latest h JOIN hm_analytics.characters c ON c.account_id=h.account_id::text
 LEFT JOIN recent r USING(character_id) WHERE ($1::boolean OR c.role='player')`,[staff]);
 const {rows:confirmed}=await pool.query(`
 SELECT e.data->>'direction' AS direction,count(*)::int AS count,sum((e.data->>'amount')::numeric)::text AS amount
 FROM hm_analytics.events e JOIN hm_analytics.characters c USING(character_id)
 WHERE e.source='server' AND e.kind='economy' AND ($1::boolean OR c.role='player')
 AND e.occurred_at BETWEEN to_timestamp($2::double precision/1000) AND now()
 AND e.data->>'direction' IN ('income','expense') AND e.data->>'amount' ~ '^[0-9]{1,15}$' GROUP BY 1`,[staff,start]);
 return {...summarizeTreasury(rows,days,now),confirmed};
}
module.exports={createHandler,summarizeTreasury,treasuryCatalog,treasuryLevels};

