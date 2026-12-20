'use strict';
// Counts are per character result, not unique matches. Keep modes and levels separate.
async function balance(pool,{days=30,includeStaff=false,mode='pvp',source='server'}={}){
 if(![1,7,30,90].includes(days)||typeof includeStaff!=='boolean'||!['pvp','pve','friendly'].includes(mode)||!['server','client'].includes(source))throw Error('invalid-filter');
 const {rows}=await pool.query(`WITH e AS (
 SELECT e.kind,e.data FROM hm_analytics.events e JOIN hm_analytics.characters c USING(character_id)
 WHERE e.source=$4 AND ($2::boolean OR c.role='player') AND e.occurred_at BETWEEN now()-make_interval(days=>$1::int) AND now()
 ), b AS (
 SELECT data->>'faction' AS faction,CASE WHEN data->>'level' ~ '^[0-9]{1,3}$' THEN (data->>'level')::int END AS level,data->>'result' AS result
 FROM e WHERE kind='battle_end' AND data->>'mode'=$3
 )
 SELECT faction,((level-1)/10+1) AS tier,count(*) AS results,count(*) FILTER(WHERE result='win') AS wins,count(*) FILTER(WHERE result='loss') AS losses,count(*) FILTER(WHERE result='draw') AS draws
 FROM b WHERE level BETWEEN 1 AND 100 AND faction IN ('human','dwarf','elf','lizard') AND result IN ('win','loss','draw') GROUP BY faction,tier ORDER BY tier,faction`,[days,includeStaff,mode,source]);
 const spells=await pool.query(`SELECT e.data->>'spell' AS spell,count(*) AS casts,count(DISTINCT e.character_id) AS users FROM hm_analytics.events e JOIN hm_analytics.characters c USING(character_id)
 WHERE e.kind='spell' AND e.source=$4 AND e.data->>'mode'=$3 AND ($2::boolean OR c.role='player') AND e.occurred_at BETWEEN now()-make_interval(days=>$1::int) AND now() GROUP BY spell ORDER BY casts DESC,spell LIMIT 100`,[days,includeStaff,mode,source]);
 const economy=await pool.query(`SELECT e.data->>'direction' AS direction,e.data->>'reason' AS reason,count(*) AS operations,sum(CASE WHEN e.data->>'amount' ~ '^[0-9]{1,16}$' THEN (e.data->>'amount')::numeric END) AS amount FROM hm_analytics.events e JOIN hm_analytics.characters c USING(character_id)
 WHERE e.kind='economy' AND e.source=$3 AND ($2::boolean OR c.role='player') AND e.occurred_at BETWEEN now()-make_interval(days=>$1::int) AND now() GROUP BY direction,reason ORDER BY direction,amount DESC NULLS LAST,reason LIMIT 200`,[days,includeStaff,source]);
 return {days,includeStaff,mode,source,roleBasis:'current',factions:rows.map(r=>({faction:r.faction,tier:Number(r.tier),results:Number(r.results),wins:Number(r.wins),losses:Number(r.losses),draws:Number(r.draws),winRate:Number(r.results)?Number(r.wins)/Number(r.results):null,smallSample:Number(r.results)<30})),spells:spells.rows.map(r=>({spell:r.spell,casts:Number(r.casts),users:Number(r.users)})),economy:economy.rows.map(r=>({direction:r.direction,reason:r.reason,operations:Number(r.operations),amount:r.amount==null?null:String(r.amount)}))};
}
module.exports={balance};
