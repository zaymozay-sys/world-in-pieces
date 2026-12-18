'use strict';
const assert=require('node:assert/strict'),{createHMCoreCandidate}=require('../tools/hm-authoritative-core.cjs');
const factions=['human','dwarf','elf','lizard'];
(async()=>{
 let games=0,completed=0,commands=0,extra=0,spells=0,replays=0;
 for(const level of [1,31,61,91])for(let a=0;a<4;a++)for(let b=a+1;b<4;b++)for(const reverse of [false,true]){
  const profiles={left:{level,faction:factions[reverse?b:a],gear:{},spells:['fire','lightning','heal']},right:{level,faction:factions[reverse?a:b],gear:{},spells:['fire','lightning','heal']}};
  const {rules,server}=createHMCoreCandidate(async id=>profiles[id]);
  let now=1000,r=await server.create({matchId:'hm-'+games,leftId:'left',rightId:'right',seed:39000+level*100+a*4+b,nowMs:now});
  assert.equal(r.state.fighters.left.level,level);assert.equal(r.state.fighters.right.faction,profiles.right.faction);
  assert.equal(server.view(r,'outsider'),null);
  for(let n=0;n<500&&!r.state.result;n++){
   const side=r.state.turn,old=r.state.revision,move=rules.legalMoves(r.state)[0];assert.ok(move);
   const base={v:2,matchId:r.matchId,requestId:'cmd-'+n,revision:old};
   let cmd={...base,kind:'cast',spell:'strike'},out=server.apply(r,side,JSON.stringify(cmd),++now);
   if(out.ok)spells++;
   else{cmd={...base,kind:'swap',...move};out=server.apply(r,side,JSON.stringify(cmd),now);}
   assert.ok(out.ok,out.reason);assert.equal(out.record.state.revision,old+1);assert.equal(r.state.revision,old);
   const duplicate=server.apply(out.record,side,JSON.stringify(cmd),now);assert.ok(duplicate.ok&&duplicate.duplicate);assert.deepEqual(duplicate.record,out.record);replays++;
   if(out.record.state.turn===side)extra++;
   r=JSON.parse(JSON.stringify(out.record));const l=server.view(r,'left'),rr=server.view(r,'right');
   assert.deepEqual(l.board,rr.board);assert.equal(l.revision,rr.revision);assert.equal(l.fighters.left.hp,rr.fighters.left.hp);assert.equal(l.fighters.right.hp,rr.fighters.right.hp);
   assert.ok(!('rng' in l)&&!('bag' in l.fighters.right)&&!('bag' in rr.fighters.left));
   commands++;
  }
  completed+=!!r.state.result;games++;
 }
 assert.ok(completed>0&&commands>100&&spells>0);
 const {rules,server}=createHMCoreCandidate(async()=>({level:41,faction:'human',gear:{},spells:['fire','lightning','heal']}));
 let r=await server.create({matchId:'timeout',leftId:'left',rightId:'right',seed:12345,nowMs:1000});
 const side=r.state.turn,m=rules.legalMoves(r.state)[0],late=server.apply(r,side,JSON.stringify({v:2,matchId:'timeout',requestId:'late',revision:0,kind:'swap',...m}),31001);assert.ok(!late.ok);
 for(let i=0;i<5&&!r.state.result;i++){
  const x=rules.expireTurn(r.state,{side:r.state.turn,revision:r.state.revision},r.state.clock.deadlineMs);assert.ok(x.ok,x.reason);r={...r,state:x.state};
 }
 assert.equal(r.state.result.reason,'timeout-limit');
 for(const spell of ['fire','lightning','heal']){
  const x=await server.create({matchId:'spell-'+spell,leftId:'left',rightId:'right',seed:54321,nowMs:1000}),side=x.state.turn,hero=x.state.fighters[side];
  for(const k of ['ruby','sapphire','emerald'])hero.counts[k]=100;
  hero.hp=Math.floor(hero.max/2);
  const cmd={v:2,matchId:x.matchId,requestId:'spell',revision:0,kind:'cast',spell,...(spell==='fire'?{cell:14}:{})};
  const out=server.apply(x,side,JSON.stringify(cmd),1001);assert.ok(out.ok,spell+': '+out.reason);assert.equal(out.record.state.revision,1);
  if(spell==='lightning')assert.equal(out.record.state.fighters[side].magic,true);
  if(spell==='heal')assert.ok(out.record.state.fighters[side].hp>hero.hp);
  assert.equal(server.apply(x,side,JSON.stringify({...cmd,spell:'tide',from:0,to:1,cell:undefined}),1001).ok,false);
 }
 console.log('HM_REAL_CORE '+JSON.stringify({games,completed,capped:games-completed,commands,extra,spells,replays,timeout:true,redaction:true,engine:'pinned game-core with HM balance'}));
})().catch(e=>{console.error(e);process.exitCode=1;});
