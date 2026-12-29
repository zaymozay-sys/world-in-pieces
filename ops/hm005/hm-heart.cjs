'use strict';
const model=require('./heart-model.json');
async function report(pool){
 const {rows:[data]}=await pool.query(`
 WITH e AS (
 SELECT character_id AS id,kind,occurred_at AS t,(occurred_at AT TIME ZONE 'UTC')::date AS d,data
 FROM hm_analytics.events JOIN hm_analytics.characters USING(character_id)
 WHERE role='player' AND source='server' AND occurred_at<=now()
 ), days AS (SELECT DISTINCT id,d FROM e WHERE kind='session_start'),
 firsts AS (SELECT id,min(d) AS first FROM days GROUP BY id),
 retention AS (
 SELECT n,count(f.id)::int AS eligible,count(a.id)::int AS returned
 FROM (VALUES(1),(7),(30)) v(n)
 LEFT JOIN firsts f ON f.first+n < (now() AT TIME ZONE 'UTC')::date
 LEFT JOIN days a ON a.id=f.id AND a.d=f.first+n GROUP BY n
 ), last_seen AS (
 SELECT id,max(t) AS seen,max((data->>'level')::int) FILTER(WHERE kind='level_up' AND data->>'level' ~ '^[0-9]{1,3}$') AS level
 FROM e GROUP BY id
 ), gaps AS (SELECT level,count(*)::int AS players FROM last_seen
 WHERE seen<now()-interval '7 days' GROUP BY level),
 demand AS (SELECT left(coalesce(data->>'item',data->>'itemId'),80) AS item,count(*)::int AS purchases
 FROM e WHERE kind='economy' AND data->>'direction'='expense' AND coalesce(data->>'item',data->>'itemId','')<>''
 AND t>=now()-interval '30 days' GROUP BY 1 ORDER BY 2 DESC LIMIT 20)
 SELECT (SELECT json_agg(retention ORDER BY n) FROM retention) AS retention,
 (SELECT json_agg(gaps ORDER BY level) FROM gaps) AS gaps,
 (SELECT json_agg(demand ORDER BY purchases DESC) FROM demand) AS demand,
 (SELECT avg((data->>'seconds')::int)::float FROM e WHERE kind='session_end' AND data->>'seconds' ~ '^[0-9]{1,5}$' AND t>=now()-interval '30 days') AS seconds`);
 return {model,data};
}
module.exports={report};
