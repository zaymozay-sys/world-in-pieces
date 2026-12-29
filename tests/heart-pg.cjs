const {Pool}=require('pg'),assert=require('node:assert/strict');
assert.match(process.env.PGHOST||'',/^\/tmp\/hm-local\.[a-zA-Z0-9]+$/);
const db=new Pool({user:'postgres',database:'postgres'});
(async()=>{
 await db.query(`CREATE SCHEMA hm_analytics;
 CREATE TABLE hm_analytics.characters(character_id int,role text);
 CREATE TABLE hm_analytics.events(character_id int,source text,kind text,occurred_at timestamptz,data jsonb);
 INSERT INTO hm_analytics.characters VALUES (1,'player'),(2,'admin'),(3,'player');
 INSERT INTO hm_analytics.events SELECT id,'server','session_start',now()-n*interval '1 day','{}' FROM generate_series(1,2) id CROSS JOIN unnest(array[40,39,33,10]) n;
 INSERT INTO hm_analytics.events VALUES
 (3,'server','session_start',now(),'{}'),(1,'server','level_up',now()-interval '10 days','{"level":8}'),
 (1,'server','economy',now()-interval '10 days','{"direction":"expense","item":"scroll"}'),
 (1,'server','session_end',now()-interval '10 days','{"seconds":180}');`);
 const {data}=await require('../ops/hm005/hm-heart.cjs').report(db);
 assert.deepEqual(data.retention.map(r=>[r.eligible,r.returned]),[[1,1],[1,1],[1,1]]);
 assert.equal(data.seconds,180);assert.equal(data.demand[0].item,'scroll');assert.equal(data.gaps[0].level,8);
 console.log('heart SQL OK');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.end());
