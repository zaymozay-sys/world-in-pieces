'use strict';
const assert=require('node:assert/strict'),{Pool}=require('../server/node_modules/pg');
const {openMatchRowsQA}=require('../tools/hm-authoritative-pg-rows.cjs'),{createMatchmakingQA}=require('../tools/hm-authoritative-matchmaking.cjs'),E=require('../tools/vendor/hm-core/engine.cjs');
(async()=>{
 if(!process.env.HM_QA_DATABASE_URL)throw Error('QA DB required');
 const pool=new Pool({connectionString:process.env.HM_QA_DATABASE_URL,max:5});let held;
 try{
  const store=await openMatchRowsQA(pool);
  await pool.query('DELETE FROM hm_match_rows_qa.members; DELETE FROM hm_match_rows_qa.rooms');
  await pool.query('UPDATE hm_match_rows_qa.lobby SET waiting=$1::jsonb WHERE id=1',[JSON.stringify({queue:[],invites:[]})]);
  const ids=['a','b','c','d'],tokens=Object.fromEntries(ids.map((id,i)=>[id,(i+1).toString(16).repeat(64)]));
  const make=()=>createMatchmakingQA({storage:store,clock:()=>1000,identify:async t=>ids.find(id=>tokens[id]===t),loadTrustedProfile:async id=>({level:31,faction:'human',gear:{}})});
  const s1=make(),s2=make();
  const req=(s,id,route,input={})=>s.request({method:route==='status'?'GET':'POST',path:'/qa/hm/'+route,headers:{cookie:'__Host-wip='+tokens[id],origin:'https://wipgame.ru','content-type':'application/json'},raw:JSON.stringify(input)});
  for(const id of ids)assert.equal((await req(s1,id,'queue')).status,200);
  const A=(await req(s1,'a','status')).body.view,C=(await req(s2,'c','status')).body.view;assert.notEqual(A.matchId,C.matchId);
  held=await pool.connect();await held.query('BEGIN');await held.query('SELECT id FROM hm_match_rows_qa.rooms WHERE id=$1 FOR UPDATE',[A.matchId]);
  let firstDone=false;
  const first=req(s1,'a','status').then(x=>{firstDone=true;return x;});
  const side=C.turn===C.you?'c':'d',m=E.legalMoves(C.board.typ)[0];
  const cmd={v:2,matchId:C.matchId,revision:0,requestId:'other-room',kind:'swap',a:m.a,b:m.b};
  const second=await req(s2,side,'command',cmd);assert.equal(second.status,200);assert.equal(firstDone,false);
  await held.query('ROLLBACK');held.release();held=null;assert.equal((await first).status,200);
  const replay=await req(make(),side,'command',cmd);assert.deepEqual(replay.body.receipt,second.body.receipt);
  assert.equal((await req(s1,'a','status')).body.view.revision,0);
  assert.equal((await req(s2,'c','status')).body.view.revision,1);
  const {rows}=await pool.query('SELECT actor FROM hm_match_rows_qa.members');assert.equal(rows.length,4);
  console.log('HM_ROW_LOCK_QA '+JSON.stringify({independentRoom:true,sameRoomLock:true,reopenReplay:true,uniqueMembership:true}));
 }finally{if(held){await held.query('ROLLBACK');held.release();}await pool.end();}
})().catch(e=>{console.error(e);process.exitCode=1;});
