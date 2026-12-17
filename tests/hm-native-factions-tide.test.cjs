'use strict';
const assert=require('node:assert/strict'),{createHMCoreCandidate}=require('../tools/hm-authoritative-core.cjs'),{nativeCombat:N}=require('../tools/hm-authoritative-card.cjs'),Engine=require('../tools/vendor/hm-core/engine.cjs'),{restoreBattleRng}=require('../tools/vendor/hm-core/rng.cjs');
const clone=x=>JSON.parse(JSON.stringify(x));
(async()=>{
 let banner=0,hammer=0,growth=0,tide=0,waves=0,retained=0;
 for(let level=1;level<=100;level++)for(const faction of ['human','dwarf','elf']){
  const {rules,server}=createHMCoreCandidate(async id=>({level,faction:id==='left'?faction:'human',gear:{}}));
  let r=await server.create({matchId:faction+'-'+level,leftId:'left',rightId:'right',seed:56000+level,nowMs:1000});
  r.state.turn='left';const f=r.state.fighters.left;f.charge=15;
  const mastery=N.factionMastery(level),rng=restoreBattleRng(r.state.rng),b=r.state.board;
  const cmd={v:2,matchId:r.matchId,requestId:'ability',revision:0,kind:'faction',...(faction==='elf'?{cell:14}:{})};
  const direct=rules.factionAbility(r.state,{side:'left',revision:0,...(faction==='elf'?{cell:14}:{})},1001);
  const out=server.apply(r,'left',JSON.stringify(cmd),1001);
  assert.ok(out.ok,out.reason);assert.equal(out.record.state.turn,'left');assert.equal(out.record.state.revision,1);
  assert.equal(out.record.state.clock.deadlineMs,r.state.clock.deadlineMs);
  assert.deepEqual(out.record.state,clone(direct.state));
  assert.ok(server.apply(out.record,'left',JSON.stringify(cmd),1002).duplicate);
  const next=out.record.state,hero=next.fighters.left;
  if(faction==='human'){
   const buff=hero.buffs.find(x=>x.kind==='banner');assert.equal(buff.pct,mastery.bannerPct);assert.equal(buff.masteryRetain,mastery.bannerRetainExtra);
   const ref=clone(hero);N.finishAction(ref,true);assert.equal(ref.buffs.find(x=>x.kind==='banner')?.turns,buff.turns-(mastery.bannerRetainExtra?0:1));banner++;
  }else if(faction==='dwarf'){
   const expected=N.masteryHammer(b.typ,3,mastery,Engine.makesLine,rng.next),event=direct.events.find(x=>x.kind==='transform');
   assert.deepEqual(event.cells,Array.from(expected,p=>p.i));assert.deepEqual(event.values,Array.from(expected,p=>p.value));hammer++;
  }else{
   const expected=N.masteryGrowthPicks(b.typ,b.val,14,2,3,mastery,Engine.resolve,rng.next),event=direct.events.find(x=>x.kind==='transform');
   assert.deepEqual(event.cells,Array.from(expected));assert.equal(event.value,mastery.growthValue);
   assert.ok(hero.masteryGrowthUsed);assert.ok(hero.charge<=15);
   hero.charge=15;assert.equal(rules.factionAbility(next,{side:'left',revision:1,cell:15},1002).ok,false);
   if(!next.result){const pass=rules.expireTurn(next,{side:'left',revision:1},next.clock.deadlineMs);assert.ok(pass.ok);assert.equal(pass.state.fighters.left.masteryGrowthUsed,false);}
   growth++;
  }
 }
 for(let seed=1;seed<=256;seed++){
  const {rules,server}=createHMCoreCandidate(async()=>({level:91,faction:'human',gear:{},spells:['tide']}));
  const r=await server.create({matchId:'tide-'+seed,leftId:'left',rightId:'right',seed:68000+seed,nowMs:1000});
  const s=r.state,side=s.turn,hero=s.fighters[side];for(const k of ['ruby','sapphire','emerald'])hero.counts[k]=100;
  hero.charge=0;for(const f of Object.values(s.fighters)){f.stats.cunning=0;f.stats.venom=0;}
  const before=clone(s),cmd={side,revision:0,spell:'tide'},out=rules.cast(s,cmd,1001);assert.ok(out.ok,out.reason);
  const cost=N.spellCost(hero,'tide'),t=out.events.find(e=>e.kind==='tide');assert.ok(t.from!==t.to&&t.from!==3&&t.to!==3);
  let raw=0;for(const e of out.events.filter(e=>e.kind==='wave')){
   for(const c of e.cells)if(c.type!=='onyx'&&!c.recolored&&!c.blocked)raw+=c.value*Math.min(2,c.bonus);
   waves++;
  }
  const sum=f=>['ruby','sapphire','emerald'].reduce((n,k)=>n+f.counts[k],0),earned=sum(out.state.fighters[side])-sum(hero)+3*cost;
  assert.ok(earned>=0&&earned<=Math.min(40,Math.min(raw,24)+Math.floor(Math.max(0,raw-24)/2)));
  assert.deepEqual(s,before);assert.deepEqual(out.state.fighters[side].bag,{});
  if(out.state.turn===side&&!out.state.result){assert.equal(rules.cast(out.state,{...cmd,revision:1},1002).ok,false);retained++;}
  const directed={v:2,matchId:r.matchId,requestId:'directed',revision:0,kind:'cast',spell:'tide',from:0,to:1};
  assert.equal(server.apply(r,side,JSON.stringify(directed),1001).ok,false);
  tide++;
 }
 console.log('HM_NATIVE_FACTIONS_TIDE '+JSON.stringify({banner,hammer,growth,tide,waves,retained,levels:100,randomTide:true,cap40:true,noLoot:true}));
})().catch(e=>{console.error(e);process.exitCode=1;});
