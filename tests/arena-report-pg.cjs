// Run with the isolated PGlite dependency used by pvp-items-pg.cjs.
const {PGlite}=require('@electric-sql/pglite');
const assert=require('node:assert/strict');
const {createHandler}=require('../ops/hm005/hm-analytics-http.cjs');
(async()=>{
 const db=new PGlite();
 try {
  await db.exec(`CREATE SCHEMA hm_arena; CREATE SCHEMA hm_analytics; CREATE TABLE hm_arena.health(seen timestamptz);
   CREATE TABLE hm_arena.results(a int,b int,ended timestamptz,winner text,friendly boolean);
   CREATE TABLE hm_analytics.latest(account_id int,campaign jsonb);
   INSERT INTO hm_arena.results VALUES
   (1,2,now(),'left',false),(2,1,now(),'draw',true),(2,3,now(),'right',false),
   (1,2,now()-interval '10 days','right',false);`);
  await db.exec("ALTER TABLE hm_arena.results ADD battle_no bigint, ADD reason text, ADD moves int, ADD queue_ms int; UPDATE hm_arena.results SET moves=12,queue_ms=2500,reason='timeout-limit' WHERE a=1 AND ended>now()-interval '1 hour'");
  let allowed=false;
  const api=createHandler({pool:db,services:{},identify:async()=>({canReadAnalytics:allowed})});
  const request=()=>api({method:'GET',path:'/api/analytics/matches'});
  assert.equal((await request()).status,403);
  allowed=true;
  const response=await request();
  assert.equal(response.status,200);
  const {daily,items}=response.body;
  assert.equal(items.length,4);assert.equal(daily.length,7);
  assert.deepEqual(daily[0],{day:daily[0].day,battles:3,players:3,invitations:1,draws:1,timeouts:1,invalid:0,samples:1,avg_moves:12,median_ms:2500,p95_ms:2500});
  assert.ok(daily.slice(1).every(x=>x.players===0 && x.battles===0));
  console.log('PASS: restricted seven-day arena report, unique players, invitations, empty dates');
 }finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
