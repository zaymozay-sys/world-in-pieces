'use strict';
const assert=require('node:assert/strict'),{Pool}=require('../server/node_modules/pg'),{openMatchRowsQA}=require('../tools/hm-authoritative-pg-rows.cjs'),{createMatchmakingQA}=require('../tools/hm-authoritative-matchmaking.cjs'),E=require('../tools/vendor/hm-core/engine.cjs'),T=require('../tools/hm-tactical-rules.cjs');
(async()=>{
 if(!process.env.HM_QA_DATABASE_URL)throw Error('QA DB required');
 const pools=[new Pool({connectionString:process.env.HM_QA_DATABASE_URL}),new Pool({connectionString:process.env.HM_QA_DATABASE_URL})];
 const origin='http://127.0.0.1:18143',ids=['a','b','c','d'],tokens=Object.fromEntries(ids.map((x,i)=>[x,(i+1).toString(16).repeat(64)]));let now=1000;
 const deps={origin,clock:()=>now,identify:async t=>ids.find(id=>tokens[id]===t),loadTrustedProfile:async id=>({level:51,faction:{a:'dwarf',b:'elf',c:'human',d:'lizard'}[id],gear:{},spells:[]})};
 const make=(storage,tacticalProfile='progress')=>createMatchmakingQA({...deps,storage,tacticalProfile});
 const req=(s,id,route,input={})=>s.request({method:['status','history'].includes(route)?'GET':'POST',path:'/qa/hm/'+route,headers:{cookie:'__Host-wip='+tokens[id],origin,'content-type':'application/json'},raw:JSON.stringify(input)});
 try{
  const legacy=await openMatchRowsQA(pools[0]),flat=await openMatchRowsQA(pools[0],{tacticalProfile:'flat'}),stores=await Promise.all(pools.map(p=>openMatchRowsQA(p,{tacticalProfile:'progress'})));
  assert.throws(()=>make(legacy));assert.throws(()=>make(flat));assert.throws(()=>make(stores[0],'flat'));assert.throws(()=>make(stores[0],'wind8'));
  const beforeLegacy=await pools[0].query('SELECT * FROM hm_match_rows_qa.lobby');const beforeFlat=await pools[0].query('SELECT * FROM hm_tactical_flat_qa.lobby');
  const services=stores.map(s=>make(s));const [a,b]=services;
  assert.equal((await req(a,'a','queue')).body.state,'queued');assert.equal((await req(b,'b','queue')).body.state,'matched');
  const invite=await req(a,'c','invite');assert.equal((await req(b,'d','accept',{code:invite.body.code})).body.state,'matched');
  let commands=0,replays=0,abilities=0;const exercised=new Set();
  for(const [x,y] of [['a','b'],['c','d']]){
   const first=(await req(a,x,'status')).body.view;assert.equal(first.ruleId,'hm-tactical-offline-progress-1');
   for(let step=0;step<100;step++){
    const v=(await req(a,x,'status')).body.view;if(v.result)break;
    const id=v.turn===v.you?x:y,f=v.fighters[v.turn];
    const base={v:2,matchId:v.matchId,revision:v.revision,requestId:'r'+v.revision};let cmd=null;
    if(f.charge>=15&&!f.factionUsed&&!(f.faction==='human'&&f.vow)&&!(f.faction==='dwarf'&&v.board.runes.some(r=>r?.owner===v.turn))){
     if(f.faction==='dwarf'){const cells=v.board.typ.flatMap((t,i)=>t===3&&!v.board.runes[i]?[i]:[]).slice(0,2);if(cells.length)cmd={...base,kind:'faction',cells};}
     else if(f.faction==='elf'){const tiles=v.board.typ.map((type,i)=>type<0?null:{id:i,type,value:v.board.val[i],...(v.board.runes[i]?{rune:v.board.runes[i]}:{})});for(let cell=0;cell<30;cell++)if(cell%6!==5&&T.wind(tiles,cell,1)){cmd={...base,kind:'faction',cell,dir:1};break;}}
     else cmd={...base,kind:'faction'};
    }
    if(!cmd){
     const home={human:0,dwarf:3,elf:2,lizard:1}[f.faction];
     const moves=E.legalMoves(v.board.typ.slice()).map(m=>{const t=v.board.typ.slice(),val=v.board.val.slice();[t[m.a],t[m.b]]=[t[m.b],t[m.a]];[val[m.a],val[m.b]]=[val[m.b],val[m.a]];const w=E.matchWave(t,val,3);return {m,score:w?Array.from(w).reduce((n,b,i)=>n+b*val[i]*(t[i]===home?5:1),0):0};}).sort((a,b)=>b.score-a.score);
     assert.ok(moves.length);cmd={...base,kind:'swap',...moves[0].m};
    }
    const out=await Promise.all([req(a,id,'command',cmd),req(b,id,'command',cmd)]);assert.ok(out.every(r=>r.status===200),JSON.stringify(out.map(r=>({status:r.status,reason:r.body.reason}))));
    assert.deepEqual(out[0].body.receipt,out[1].body.receipt);assert.equal(out[0].body.view.revision,v.revision+1);
    commands++;replays++;
    const restored=make(await openMatchRowsQA(pools[1],{tacticalProfile:'progress'}));
    const after=(await req(restored,id,'status')).body.view;assert.deepEqual(after,out[0].body.view);
    assert.deepEqual((await req(restored,id,'command',cmd)).body.view,after);replays++;
    const other=(await req(restored,id===x?y:x,'status')).body.view;assert.deepEqual(other.board,after.board);
    if(cmd.kind==='faction'){abilities++;exercised.add(f.faction);break;}
   }
   assert.ok((await req(a,x,'status')).body.view.revision>0);
  }
  assert.ok(abilities>=1);
  assert.deepEqual((await pools[0].query('SELECT * FROM hm_match_rows_qa.lobby')).rows,beforeLegacy.rows);assert.deepEqual((await pools[0].query('SELECT * FROM hm_tactical_flat_qa.lobby')).rows,beforeFlat.rows);
  assert.equal((await pools[0].query('SELECT count(*)::int AS n FROM hm_tactical_progress_qa.rooms')).rows[0].n,2);
  console.log('HM_TACTICAL_POSTGRES_QA '+JSON.stringify({commands,replays,abilities,exercised:[...exercised],workers:2,rooms:2,restore:true,isolatedSchemas:true,wrongStoreRejected:true}));
 }finally{await Promise.all(pools.map(p=>p.end()));}
})().catch(e=>{console.error(e);process.exitCode=1;});
