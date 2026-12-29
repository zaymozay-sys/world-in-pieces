const {PGlite}=require('@electric-sql/pglite');
const assert=require('node:assert/strict');
const {createHandler}=require('../ops/hm005/hm-analytics-http.cjs');
(async()=>{
 const pool=new PGlite();
 try{
 await pool.exec(`CREATE SCHEMA hm_analytics;
 CREATE TABLE hm_analytics.latest(account_id uuid,campaign jsonb,saved_at timestamptz);
 CREATE TABLE hm_analytics.characters(account_id text,character_id uuid,role text);
 CREATE TABLE hm_analytics.events(character_id uuid,source text,kind text,data jsonb,occurred_at timestamptz);
 INSERT INTO hm_analytics.characters SELECT gen_random_uuid()::text,gen_random_uuid(),role FROM unnest(array['player','admin']) role;
 INSERT INTO hm_analytics.latest SELECT account_id::uuid,'{"coins":25,"xp":0,"items":[{"id":"crown-head","uid":2}],"loadout":{"head":2}}',now()-interval '10 days' FROM hm_analytics.characters;
 INSERT INTO hm_analytics.events SELECT character_id,src,'economy','{"direction":"income","amount":20}',now() FROM hm_analytics.characters CROSS JOIN unnest(array['client','server']) src;`);
 const handle=createHandler({pool:{query:(...a)=>pool.query(...a).catch(e=>{console.error(e.message);throw e})},services:{},identify:async r=>({canReadAnalytics:r.allowed})});
 const get=(q,allowed=true)=>handle({method:'GET',path:'/api/analytics/treasury?'+q,allowed});
 assert.equal((await get('',false)).status,403);
 assert.equal((await get('days=2')).status,400);
 const r=await get('days=7');
 assert.equal(r.status,200);
 assert.equal(r.body.totalCoins,25);
 assert.equal(r.body.sets[0].wearers,1);
 assert.equal(r.body.inactive,1);
 assert.equal(r.body.confirmed[0].amount,'20');
 assert.equal((await get('staff=1')).body.confirmed[0].amount,'40');
 console.log('Treasury SQL OK');
 }finally{await pool.close()}
})();
