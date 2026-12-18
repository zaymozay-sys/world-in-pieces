'use strict';
// Equal-level comparative audit, not a human skill or production balance guarantee.
const assert=require('node:assert/strict');
const {createHMCoreCandidate}=require('../tools/hm-authoritative-core.cjs');
const {assembleCard,nativeHero,coreConfig,nativeGear:G,nativeRunes:U}=require('../tools/hm-authoritative-card.cjs');
const E=require('../tools/vendor/hm-core/engine.cjs');
const F=['human','dwarf','elf','lizard'], {balance:B}=coreConfig();
const {rules}=createHMCoreCandidate(async()=>null);
const scenario=process.argv[2]||'baseline';
assert.ok(['baseline','no-faction','no-venom','natural-first','equipped','equipped-natural'].includes(scenario),'unknown scenario');
const equipped=scenario==='equipped'||scenario==='equipped-natural',natural=scenario==='natural-first'||scenario==='equipped-natural';
const cards=new Map();
function getCard(level,faction,spells){
 const key=level+':'+faction;
 if(!cards.has(key)){
  const gear=G.emptyLoadout(),tier=nativeHero.tierFor(level);
  if(equipped){
   const catalog=G.ITEMS.filter(x=>!x.faction||x.faction===faction),preferred=catalog.find(x=>x.set&&x.type==='chest')?.set;
   for(const slot of G.SLOTS){
    const options=catalog.filter(x=>G.fits(slot,x.type)).sort((a,b)=>+(b.set===preferred)-+(a.set===preferred));
    for(const it of options){
     const entry={uid:'fixture-'+slot,id:it.id,tier,plus:tier>1?1:0};
     if(!G.canEquip(gear,entry,slot,faction,level).ok)continue;
     gear[slot]=entry;if(U.socketsFor(entry)>0)assert.ok(U.insert(entry,'rune-vitality',0,tier));if(tier>=6&&slot!=='belt')entry.cut=1;break;
    }
   }
   assert.ok(Object.values(gear).some(Boolean));
  }
  cards.set(key,assembleCard({level,faction,gear,spells}));
 }
 return JSON.parse(JSON.stringify(cards.get(key)));
}
const make=()=>({games:0,wins:0,losses:0,draws:0,capped:0,actions:0,abilities:0,spells:0,first:0,poisonDamage:0});
const groups=Object.fromEntries(['random','greedy'].map(p=>[p,Array.from({length:10},()=>Object.fromEntries(F.map(f=>[f,make()])))]));
const pairs={},levels=Array.from({length:100},()=>Object.fromEntries(F.map(f=>[f,make()])));
let battles=0,actions=0,completed=0,capped=0;
function pick(state,moves,policy,rng){
 if(policy==='random')return moves[rng()%moves.length];
 let best=-Infinity,chosen=moves[0];
 for(const m of moves){
  const t=state.board.typ.slice(),v=state.board.val.slice();
  [t[m.a],t[m.b]]=[t[m.b],t[m.a]];[v[m.a],v[m.b]]=[v[m.b],v[m.a]];
  const wave=E.matchWave(t,v,3);let score=0,n=0;
  if(wave)for(let i=0;i<36;i++)if(wave[i]){score+=v[i]*wave[i]*(t[i]===3?3:1);n=Math.max(n,wave[i]);}
  score+=n>1?12:0;
  if(score>best){best=score;chosen=m;}
 }
 return chosen;
}
function battle(level,left,right,seed,policy){
 let random=seed>>>0;
 const rng=()=>random=(Math.imul(random,1664525)+1013904223)>>>0;
 const spells=['heal','fire','tide','lightning'].filter(s=>level>=(B.spellUnlock[s]||1)).slice(0,nativeHero.spellSlots(level));
 const card=faction=>getCard(level,faction,spells);
 let state=rules.createBattle({left:card(left),right:card(right),seed,...(natural?{}:{first:'left'}),nowMs:1000});
 const counts={left:{actions:0,abilities:0,spells:0,first:Number(state.turn==='left'),poisonDamage:0},right:{actions:0,abilities:0,spells:0,first:Number(state.turn==='right'),poisonDamage:0}};
 for(let n=0;n<500&&!state.result;n++){
  const side=state.turn,hero=state.fighters[side],cmd={side,revision:state.revision},now=1001+n;
  let out,kind='swap';
  if(scenario!=='no-faction'&&!(scenario==='no-venom'&&hero.faction==='lizard')&&hero.charge>=B.faction.charge){
   let cell=state.board.typ.findIndex((t,i)=>t!==-1&&t!==2&&i>=7&&i<=28);
   if(cell<0)cell=state.board.typ.findIndex(t=>t!==-1);
   out=rules.factionAbility(state,{...cmd,...(hero.faction==='elf'?{cell}:{})},now);
   if(out.ok)kind='abilities';
  }
  if(!out?.ok){
   const choices=[...(hero.hp<hero.max*.55&&hero.spells.includes('heal')?['heal']:[]),'strike',...(hero.spells.includes('fire')?['fire']:[]),...(hero.spells.includes('tide')?['tide']:[])];
   for(const spell of choices){
    const cell=state.board.typ.findIndex(t=>t===3);
    if(spell==='fire'&&cell<0)continue;
    out=rules.cast(state,{...cmd,spell,...(spell==='fire'?{cell}:{})},now);
    if(out.ok){kind='spells';break;}
   }
  }
  if(!out?.ok){
   const moves=rules.legalMoves(state);assert.ok(moves.length,'no legal moves');
   out=rules.swap(state,{...cmd,...pick(state,moves,policy,rng)},now);kind='swap';
  }
  assert.ok(out.ok,out.reason);assert.equal(out.state.revision,state.revision+1);
  counts[side].actions++;if(kind!=='swap')counts[side][kind]++;
  for(const e of out.events||[])if(e.kind==='poison'&&['left','right'].includes(e.side)&&Number.isFinite(e.damage))counts[e.side==='left'?'right':'left'].poisonDamage+=e.damage;
  state=out.state;actions++;
  for(const f of Object.values(state.fighters)){assert.ok(Number.isFinite(f.hp)&&f.hp>=0&&f.hp<=f.max);assert.ok(Number.isFinite(f.charge)&&f.charge>=0);}
 }
 battles++;if(state.result)completed++;else capped++;
 const winner=state.result?.winner;
 for(const side of ['left','right']){
  const f=side==='left'?left:right,op=side==='left'?right:left;
  const key=policy+':'+f+':'+op;
  for(const x of [groups[policy][Math.floor((level-1)/10)][f],levels[level-1][f],pairs[key]||(pairs[key]=make())]){
   x.games++;if(!winner)x.capped++;else if(winner==='draw')x.draws++;else if(winner===side)x.wins++;else x.losses++;
   for(const k of ['actions','abilities','spells','first','poisonDamage'])x[k]+=counts[side][k];
  }
 }
}
for(let level=1;level<=100;level++){
 for(let i=0;i<F.length;i++)for(let j=i+1;j<F.length;j++)for(const [pi,policy] of ['random','greedy'].entries()){
  const seed=735000+level*100+i*8+j+pi*10000;
  battle(level,F[i],F[j],seed,policy);battle(level,F[j],F[i],seed,policy);
 }
}
assert.equal(battles,2400);assert.equal(completed+capped,battles);
assert.equal(levels.length,100);assert.ok(levels.every(l=>F.every(f=>l[f].games===12)));
console.log('HM_LEVEL_BALANCE_QA '+JSON.stringify({battles,completed,capped,actions,policies:2,levels:100,factions:4,seeded:true,mirrored:true,scenario,gear:equipped?'native-fixture':'none',naturalFirst:natural,groups,pairs}));
require('node:fs').writeFileSync('hm-level-balance-qa.json',JSON.stringify({scenario,battles,completed,capped,actions,groups,pairs,levels},null,2));
