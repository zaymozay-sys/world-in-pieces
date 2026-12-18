'use strict';
const assert=require('node:assert/strict'),{createHMCoreCandidate}=require('../tools/hm-authoritative-core.cjs');
(async()=>{
 const {rules,server}=createHMCoreCandidate(async id=>({level:31,faction:id==='a'?'human':'dwarf',gear:{},spells:['fire']}));
 let count=0,accepted=0;
 for(let i=0;i<100;i++){
  const r=await server.create({matchId:'security-'+i,leftId:'a',rightId:'b',seed:i+100,nowMs:1000});
  const actor=r.players[r.state.turn],enemy=actor==='a'?'b':'a',m=rules.legalMoves(r.state)[0];assert.ok(m);
  const cmd={v:2,matchId:r.matchId,requestId:'valid-1',revision:0,kind:'swap',...m};
  const before=JSON.stringify(r);
  const bad=[
   {...cmd,damage:999999},{...cmd,hp:99999},{...cmd,gear:{}},{...cmd,winner:r.state.turn},
   {...cmd,side:r.state.turn},{...cmd,seed:1},{...cmd,rng:[1,2]},{...cmd,board:r.state.board},
   {...cmd,kind:['swap']},{...cmd,kind:'constructor'},{...cmd,kind:'__proto__'},
   {...cmd,revision:-1},{...cmd,revision:1},{...cmd,revision:'0'},{...cmd,revision:1e20},
   {...cmd,a:-1},{...cmd,b:36},{...cmd,a:1.5},{...cmd,b:'1'},{...cmd,a:0,b:35},
   {...cmd,matchId:'foreign'},{...cmd,requestId:''},{...cmd,requestId:'x'.repeat(81)},
   {v:2,matchId:r.matchId,requestId:'invalid-spell',revision:0,kind:'cast',spell:'tide',from:0,to:1},
   {v:2,matchId:r.matchId,requestId:'not-equipped',revision:0,kind:'cast',spell:'heal'},
   {v:2,matchId:r.matchId,requestId:'not-funded',revision:0,kind:'cast',spell:'fire',cell:12},
   {v:2,matchId:r.matchId,requestId:'disabled-item',revision:0,kind:'item',key:'health'},
   {v:2,matchId:r.matchId,requestId:'no-charge',revision:0,kind:'faction'}
  ];
  const raw=[...bad.map(x=>JSON.stringify(x)),'null','[]','{',' '.repeat(2049),JSON.stringify(cmd).slice(0,-1)+',"__proto__":{"hp":1}}'];
  for(const x of raw){const out=server.apply(r,actor,x,1001);assert.equal(out.ok,false,x.slice(0,160));assert.equal(JSON.stringify(out.record),before);count++;}
  for(const who of [enemy,'outsider']){assert.equal(server.apply(r,who,JSON.stringify(cmd),1001).ok,false);count++;}
  assert.equal(JSON.stringify(r),before);
  const out=server.apply(r,actor,JSON.stringify(cmd),1001);assert.ok(out.ok,out.reason);accepted++;
  const after=JSON.stringify(out.record);
  const duplicate=server.apply(out.record,actor,JSON.stringify(cmd),1002);assert.ok(duplicate.ok&&duplicate.duplicate);assert.equal(JSON.stringify(duplicate.record),after);
  const conflict=server.apply(out.record,actor,JSON.stringify({...cmd,a:cmd.b,b:cmd.a}),1002);assert.equal(conflict.reason,'request-id-conflict');assert.equal(JSON.stringify(conflict.record),after);
  const stale=server.apply(out.record,actor,JSON.stringify({...cmd,requestId:'new-id'}),1002);assert.equal(stale.reason,'stale-revision');
  for(const who of ['a','b']){
   const v=server.view(out.record,who),opp=v.you==='left'?'right':'left';
   for(const k of ['rng','receipts','players','state','seed'])assert.ok(!Object.hasOwn(v,k));
   for(const k of ['bag','spells','gear','cooldowns'])assert.ok(!Object.hasOwn(v.fighters[opp],k));
  }
  assert.equal(server.view(out.record,'outsider'),null);
 }
 console.log('HM_SECURITY_QA '+JSON.stringify({matches:100,malformedAndUnauthorizedRejected:count,validCommands:accepted,duplicateSafe:true,conflictSafe:true,staleSafe:true,privateFieldsRedacted:true}));
})().catch(e=>{console.error(e);process.exitCode=1;});
