'use strict';
const assert=require('node:assert/strict'),{createHMCoreCandidate}=require('../tools/hm-authoritative-core.cjs'),{nativeCombat:N,nativeGear:G,nativeHero:H,nativeFactions:F,nativeRunes:U,assembleCard}=require('../tools/hm-authoritative-card.cjs'),E=require('../tools/vendor/hm-core/engine.cjs');
const clone=x=>JSON.parse(JSON.stringify(x)),spells=['square','transmute','pierce','mirror','sacrifice','temper','fury','chaos'],aimed=['square','transmute','pierce','temper','chaos'],factions=['human','dwarf','elf','lizard'],names=['sapphire','ruby','emerald','onyx'];
const same=(x,y)=>assert.deepEqual(clone(x),clone(y));
(async()=>{
 const results={};let equipment=0,runed=0,sets=0,invalid=0;
 for(let level=1;level<=100;level++)for(const faction of factions){
  const tier=H.tierFor(level),gear=G.emptyLoadout();
  // Prefer a consistent native set and fill missing slots with legal items.
  const catalog=G.ITEMS.filter(x=>!x.faction||x.faction===faction),preferred=catalog.find(x=>x.set&&x.type==='chest')?.set;
  for(const slot of G.SLOTS){
   const options=catalog.filter(x=>G.fits(slot,x.type)).sort((a,b)=>+(b.set===preferred)-+(a.set===preferred));
   for(const it of options){const entry={uid:'fixture-'+slot,id:it.id,tier,plus:tier>1?1:0};
    if(!G.canEquip(gear,entry,slot,faction,level).ok)continue;
    gear[slot]=entry;
    if(U.socketsFor(entry)>0){assert.ok(U.insert(entry,'rune-vitality',0,tier));runed++;}
    if(tier>=6&&slot!=='belt')entry.cut=1;
    break;
   }
  }
  const card=assembleCard({level,faction,gear,spells:[]}),expected=G.combine(G.combine(G.stats(gear),F.statsAt(faction,H.tierFloat(level))),U.bonusForGear(gear));
  same(card.stats,expected);assert.equal(card.max,H.baseHp(level)+expected.health);assert.ok(Object.values(gear).some(Boolean));assert.equal(card.hp,card.max);
  if(G.setProgress(gear).some(x=>x.active.length))sets++;
  assert.throws(()=>assembleCard({level,faction,gear:{...gear,invalid:{id:'fake'}},spells:[]}));invalid++;equipment++;
 }
 for(const spell of spells){
  const row=results[spell]={attempts:0,accepted:0,unchanged:0,retained:0,replays:0};
  for(let k=0;k<32;k++){
   const {rules,server}=createHMCoreCandidate(async()=>({level:91,faction:'human',gear:{},spells:[spell]}));
   const r=await server.create({matchId:spell+'-'+k,leftId:'left',rightId:'right',seed:97000+k,nowMs:1000});
   const s=r.state,side=s.turn,hero=s.fighters[side];
   for(const name of names.slice(0,3))hero.counts[name]=100;
   if(spell==='fury'){const gem=names[E.dominantType(s.board.typ,s.board.val)];hero.faction=factions.find(x=>F.LIST[x].gem===gem)||hero.faction;}
   const before=clone(s),cell=spell==='transmute'?s.board.typ.findIndex(t=>t>=0&&t!==3):14;
   const cmd={v:2,matchId:r.matchId,revision:0,requestId:'cast',kind:'cast',spell,...(aimed.includes(spell)?{cell}:{})};
   const direct=rules.cast(s,{side,revision:0,spell,...(aimed.includes(spell)?{cell}:{})},1001);
   const out=server.apply(r,side,JSON.stringify(cmd),1001);row.attempts++;same(s,before);
   assert.equal(out.ok,direct.ok);
   if(!out.ok){assert.ok(['unchanged-layout','wrong-dominant-color','no-target'].includes(direct.reason),spell+' '+direct.reason);row.unchanged++;continue;}
   row.accepted++;const next=out.record.state,after=next.fighters[side];same(next,direct.state);assert.equal(next.revision,1);
   assert.ok(server.apply(out.record,side,JSON.stringify(cmd),1002).duplicate);row.replays++;
   assert.ok(!('rng' in server.view(out.record,side)));if(next.turn===side&&!next.result)row.retained++;
   const near=(rad,cross=false)=>before.board.typ.flatMap((t,i)=>t>=0&&Math.abs(Math.floor(i/6)-Math.floor(cell/6))<=rad&&Math.abs(i%6-cell%6)<=rad&&(!cross||Math.floor(i/6)===Math.floor(cell/6)||i%6===cell%6)?[i]:[]);
   if(spell==='mirror')assert.equal(after.mirrorReady,true);
   if(spell==='sacrifice'){const ref=clone(hero);N.applySacrifice(ref);assert.equal(after.hp,ref.hp);assert.equal(after.tripleNext,true);}
   if(spell==='fury')assert.equal(after.doubleNext,true);
   if(spell==='temper'){const vals=before.board.val.slice();for(const i of near(1,true))if(vals[i]<5)vals[i]+=2;same(next.board.val,vals);same(next.board.typ,before.board.typ);}
   if(spell==='chaos'){const area=near(1),outside=before.board.typ.map((_,i)=>i).filter(i=>!area.includes(i));for(const i of outside){assert.equal(next.board.typ[i],before.board.typ[i]);assert.equal(next.board.val[i],before.board.val[i]);}const tiles=b=>area.map(i=>b.typ[i]+':'+b.val[i]).sort();same(tiles(next.board),tiles(before.board));assert.ok(!E.bonusMap(next.board.typ)&&E.hasMoves(next.board.typ));}
   if(spell==='square'||spell==='pierce'){const event=direct.events.find(e=>e.kind==='area');same(event.cells,spell==='pierce'?[cell]:near(1));assert.equal(event.collect,N.areaSpellRules(spell==='pierce'?'point':'square').collect);}
   if(spell==='pierce'||N.freePreparation(spell,hero)){assert.equal(next.turn,side);assert.equal(next.clock.deadlineMs,s.clock.deadlineMs);}
  }
  assert.ok(row.accepted>0,spell);
 }
 console.log('HM_EQUIPPED_AND_SPELLS '+JSON.stringify({equipment,runed,sets,invalid,results,levels:100}));
})().catch(e=>{console.error(e);process.exitCode=1;});
