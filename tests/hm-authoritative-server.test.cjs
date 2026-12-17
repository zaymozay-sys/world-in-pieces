'use strict';
const assert=require('node:assert/strict'),{assembleCard}=require('../tools/hm-authoritative-card.cjs'),{createServerAdapter}=require('../tools/hm-authoritative-server.cjs');
const profiles=new Map([['alice',{level:21,faction:'human',gear:{},spells:['lightning','fire','square']}],['bob',{level:91,faction:'lizard',gear:{},spells:['tide','strike']}]]);
(async()=>{
 let count=0;
 for(let level=1;level<=100;level++)for(const faction of ['human','dwarf','elf','lizard']){
  const card=assembleCard({level,faction,gear:{},spells:[]});
  assert.equal(card.level,level);assert.equal(card.faction,faction);assert.equal(card.hp,card.max);assert.ok(card.max>0&&card.dmg>0);assert.equal(card.tier,Math.ceil(level/10));assert.deepEqual(card.bag,{});count++;
 }
 const low=assembleCard(profiles.get('alice')),high=assembleCard(profiles.get('bob'));assert.ok(high.max>low.max&&high.dmg>low.dmg);
 assert.throws(()=>assembleCard({level:1,faction:'human',gear:{},spells:['tide']}));
 assert.throws(()=>assembleCard({level:101,faction:'human',gear:{}}));
 assert.throws(()=>assembleCard({level:91,faction:'elf',gear:{fake:{} }}));
 const ruleId='hm-authoritative-qa-contract';
 // Deliberately fake deterministic engine; proves adapter boundary only.
 const rules={ruleId,createBattle:({left,right})=>({ruleId,revision:0,fighters:{left,right},turn:'left'})};
 const protocol={createMatch:({matchId,leftId,rightId,state})=>({matchId,players:{left:leftId,right:rightId},state}),view:(r,a)=>({v:1,matchId:r.matchId,ruleId:r.state.ruleId,you:a===r.players.left?'left':'right',revision:r.state.revision}),apply:(r,a,raw)=>{const c=JSON.parse(raw);assert.equal(c.v,1);assert.equal(a,'alice');return {ok:true,committedRevision:1,record:{...r,state:{...r.state,revision:1}}};}};
 assert.throws(()=>createServerAdapter({rules:{...rules,ruleId:'psr-equal-pvp-2'},protocol,loadProfile:()=>null}));
 const server=createServerAdapter({rules,protocol,loadProfile:async id=>profiles.get(id)});
 const record=await server.create({matchId:'m1',leftId:'alice',rightId:'bob',seed:1,nowMs:1000});
 assert.equal(record.state.fighters.left.level,21);assert.equal(record.state.fighters.right.level,91);
 assert.equal(server.view(record,'outsider'),null);
 const cmd={v:2,kind:'swap',a:0,b:1,revision:0,matchId:'m1',requestId:'r1'};
 assert.equal(server.apply(record,'outsider',JSON.stringify(cmd),1001).ok,false);
 for(const extra of [{damage:9999},{winner:'left'},{gear:{}},{side:'right'},{matchId:'other'}])assert.equal(server.apply(record,'alice',JSON.stringify({...cmd,...extra}),1001).ok,false);
 const out=server.apply(record,'alice',JSON.stringify(cmd),1001);assert.ok(out.ok);assert.equal(out.view.v,2);assert.equal(out.receipt.committedRevision,1);assert.equal(record.state.revision,0);
 console.log('HM_SERVER_CONTRACT '+JSON.stringify({cards:count,levels:100,factions:4,serverProfiles:true,invalidGear:true,wrongGame:true,outsider:true,clientStatsRejected:true,engine:'test-double'}));
})().catch(e=>{console.error(e);process.exitCode=1;});
