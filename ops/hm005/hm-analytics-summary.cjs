'use strict';
// Only confirmed server events in headline metrics. Current role filter, not historical role.
async function summary(pool,{days=30,includeStaff=false}={}){
 if(![1,7,30,90].includes(days)||typeof includeStaff!=='boolean')throw Error('invalid-filter');
 const {rows:[r]}=await pool.query(`WITH e AS (
 SELECT e.* FROM hm_analytics.events e JOIN hm_analytics.characters c USING(character_id)
 WHERE e.source='server' AND ($2::boolean OR c.role='player')
 AND e.occurred_at>=now()-make_interval(days=>GREATEST($1::int,30))
 AND e.occurred_at<=now()
 ), p AS (SELECT * FROM e WHERE occurred_at>=now()-make_interval(days=>$1::int))
 SELECT
 (SELECT count(DISTINCT character_id) FROM e WHERE kind='session_start' AND occurred_at>=now()-interval '1 day') AS dau,
 (SELECT count(DISTINCT character_id) FROM e WHERE kind='session_start' AND occurred_at>=now()-interval '7 days') AS wau,
 (SELECT count(DISTINCT character_id) FROM e WHERE kind='session_start' AND occurred_at>=now()-interval '30 days') AS mau,
 count(*) FILTER(WHERE kind='session_start') AS sessions,
 count(*) FILTER(WHERE kind='session_end') AS ended_sessions,
 avg(CASE WHEN kind='session_end' AND data->>'seconds' ~ '^[0-9]{1,5}$' THEN (data->>'seconds')::numeric END) AS avg_seconds,
 count(*) FILTER(WHERE kind='battle_end') AS battle_results,
 count(*) FILTER(WHERE kind='battle_end' AND data->>'result'='win') AS wins,
 count(*) FILTER(WHERE kind='battle_end' AND data->>'result'='loss') AS losses,
 count(*) FILTER(WHERE kind='battle_end' AND data->>'result'='draw') AS draws,
 count(*) FILTER(WHERE kind='save_error') AS save_errors,
 count(*) FILTER(WHERE kind='reconnect') AS reconnects
 FROM p`,[days,includeStaff]);
 const {rows:[population]}=await pool.query(`SELECT count(*) AS total,(SELECT count(*) FROM hm_arena.online) AS online,
 (SELECT count(*) FROM hm_analytics.players) AS players,
 (SELECT count(*) FROM hm_analytics.players p WHERE NOT EXISTS (SELECT 1 FROM hm_analytics.latest h WHERE h.account_id=p.account_id)) AS empty,
 (SELECT synced_at FROM hm_analytics.sync_clock) AS synced FROM hm_analytics.latest`);
 // online_peak is added by the 005 release schema; older 005 installations without the table report null until migrated.
 let peakOnline=null;
 const {rows:[peakTable]}=await pool.query("SELECT to_regclass('hm_arena.online_peak') IS NOT NULL AS present");
 if(peakTable?.present){const {rows:[peak]}=await pool.query('SELECT peak FROM hm_arena.online_peak WHERE id');peakOnline=peak?.peak==null?null:Number(peak.peak);}
 const n=k=>r[k]==null?null:Number.isFinite(Number(r[k]))?Number(r[k]):null;
 return {charactersTotal:Number(population.total),registeredTotal:population.synced?Number(population.players):null,withoutHero:population.synced?Number(population.empty):null,synced:population.synced,onlineTotal:Number(population.online),peakOnline,days,includeStaff,source:'server',roleBasis:'current',dau:n('dau'),wau:n('wau'),mau:n('mau'),sessions:n('sessions'),endedSessions:n('ended_sessions'),averageSeconds:r.avg_seconds==null?null:Number(r.avg_seconds),battleResults:n('battle_results'),wins:n('wins'),losses:n('losses'),draws:n('draws'),saveErrors:n('save_errors'),reconnects:n('reconnects')};
}
module.exports={summary};
