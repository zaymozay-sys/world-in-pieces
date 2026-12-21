'use strict';
async function trends(pool,{days=30,includeStaff=false}={}){
 if(![1,7,30,90].includes(days)||typeof includeStaff!=='boolean')throw Error('invalid-filter');
 const {rows}=await pool.query(`SELECT to_char(e.occurred_at AT TIME ZONE 'Europe/Moscow','YYYY-MM-DD') AS day,
 count(DISTINCT e.character_id) FILTER(WHERE kind='session_start') AS active,
 count(*) FILTER(WHERE kind='session_start') AS sessions,
 count(*) FILTER(WHERE kind='battle_end') AS battles,
 count(*) FILTER(WHERE kind='level_up') AS levels,
 count(*) FILTER(WHERE kind='save_error') AS errors,
 avg(CASE WHEN kind='session_end' AND data->>'seconds' ~ '^[0-9]{1,5}$' THEN (data->>'seconds')::numeric END) AS seconds
 FROM hm_analytics.events e JOIN hm_analytics.characters c USING(character_id)
 WHERE e.source='server' AND ($2::boolean OR c.role='player') AND e.occurred_at>=now()-make_interval(days=>$1::int) AND e.occurred_at<=now()
 GROUP BY day ORDER BY day`,[days,includeStaff]);
 return {days,includeStaff,timezone:'Europe/Moscow',roleBasis:'current',points:rows.map(r=>({day:r.day,active:Number(r.active),sessions:Number(r.sessions),battles:Number(r.battles),levels:Number(r.levels),errors:Number(r.errors),seconds:r.seconds==null?null:Number(r.seconds)}))};
}
module.exports={trends};
