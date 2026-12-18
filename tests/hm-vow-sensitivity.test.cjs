'use strict';
// Paired Vow sensitivity, isolated QA rule IDs. Same visible tactics as HM attribution PR #134.
const assert=require('node:assert/strict');
const {VARIANTS,createVowStudy}=require('../tools/hm-vow-study.cjs'),T=require('../tools/hm-tactical-rules.cjs');
const {assembleCard,nativeHero,coreConfig,nativeGear:G,nativeRunes:U}=require('../tools/hm-authoritative-card.cjs');
const E=require('../tools/vendor/hm-core/engine.cjs');
const F=['human','dwarf','elf','lizard'], {balance:B}=coreConfig();
const variant=process.argv[2]||'baseline',gearMode=process.argv[3]||'none',smoke=process.argv[4]==='--smoke';
assert.ok(VARIANTS.includes(variant)&&['none','common','faction'].includes(gearMode));
assert.ok(process.argv.length<5||smoke,'Unexpected argument');
const profile='progress',tactical=true,rules=createVowStudy(variant);
const scenario=variant+'-'+gearMode,equipped=gearMode!=='none',natural=true;
const cards=new Map(),gearAudit={},commonKeys=new Map(),outcomes=[];
const policies=['greedy','aware'],studyLevels=smoke?[1,50,51,100]:Array.from({length:100},(_,i)=>i+1);
const counters=['actions','abilities','spells','first','poisonDamage','vowGuard','vowCounter','vowCounterUses','vowExpiry','vowExpiredBank','runesMarked','runesTriggered','runesDefused','runeBonus','resonances','windUses','windNoWave','windHaste'];

function getCard(level,faction,spells){
 const key=level+':'+faction+':'+spells.join(',');
 if(!cards.has(key)){
  const gear=G.emptyLoadout(),tier=nativeHero.tierFor(level);
  if(equipped){
   const catalog=G.ITEMS.filter(x=>(!x.faction||(gearMode==='faction'&&x.faction===faction))&&!G.LOCKED_SETS.has(x.set)&&!G.isForgeOnly(x));const preferred=(gearMode==='faction'?catalog.find(x=>x.faction===faction&&x.set&&x.type==='chest')?.set:null)||catalog.find(x=>x.set&&x.type==='chest')?.set;
   for(const slot of G.SLOTS){
    const options=catalog.filter(x=>G.fits(slot,x.type)).sort((a,b)=>+(b.set===preferred)-+(a.set===preferred));
    for(const it of options){
     const entry={uid:'fixture-'+slot,id:it.id,tier,plus:tier>1?1:0};
     if(!G.canEquip(gear,entry,slot,faction,level).ok)continue;
     gear[slot]=entry;if(U.socketsFor(entry)>0)assert.ok(U.insert(entry,'rune-vitality',0,tier));if(tier>=6&&slot!=='belt')entry.cut=1;break;
    }
   }
   assert.ok(Object.values(gear).some(Boolean));
   const signature=JSON.stringify(gear);
   if(gearMode==='common'){if(commonKeys.has(level))assert.equal(signature,commonKeys.get(level),'Identical legal gear required for every faction');else commonKeys.set(level,signature);}
  }
  const card=assembleCard({level,faction,gear,spells});
  cards.set(key,card);
  if([1,11,31,51,71,91,100].includes(level))gearAudit[level+':'+faction]={level,faction,gear:Object.fromEntries(Object.entries(gear).filter(([,v])=>v).map(([k,v])=>[k,{id:v.id,tier:v.tier,plus:v.plus,cut:v.cut??0}])),max:card.max,dmg:card.dmg,stats:card.stats,innate:card.innate,weaponPerk:card.weaponPerk};

 }
 return JSON.parse(JSON.stringify(cards.get(key)));
}
const emptyCounters=()=>Object.fromEntries(counters.map(k=>[k,0]));
const make=()=>({games:0,wins:0,losses:0,draws:0,capped:0,...emptyCounters()});
const groups=Object.fromEntries(policies.map(p=>[p,Array.from({length:10},()=>Object.fromEntries(F.map(f=>[f,make()])))]));
const pairs={},levels=Array.from({length:100},()=>Object.fromEntries(F.map(f=>[f,make()])));
let battles=0,actions=0,completed=0,capped=0;
function pick(state,moves,policy,rng){
 let best=-Infinity,chosen=moves[0];
 for(const m of moves){
  const t=state.board.typ.slice(),v=state.board.val.slice();
  [t[m.a],t[m.b]]=[t[m.b],t[m.a]];[v[m.a],v[m.b]]=[v[m.b],v[m.a]];
  const wave=E.matchWave(t,v,3);let score=0,n=0;
  if(wave)for(let i=0;i<36;i++)if(wave[i]){
   score+=v[i]*wave[i]*(t[i]===3?3:1);n=Math.max(n,wave[i]);
   if(policy==='aware'){
    const source=i===m.a?m.b:i===m.b?m.a:i,mark=state.board.runes[source];
    if(mark)score+=mark.owner===state.turn?18:6;
   }
  }
  score+=n>1?12:0;
  if(policy==='aware'&&wave){const own=Array.from(wave).filter((v,i)=>v&&state.board.runes[i===m.a?m.b:i===m.b?m.a:i]?.owner===state.turn).length;if(own===2)score+=18;}
  if(score>best){best=score;chosen=m;}
 }
 return chosen;
}
function targets(s,side,policy,rng){
 const f=s.fighters[side],b=s.board;
 if(f.faction==='dwarf'&&tactical){
  const options=b.typ.flatMap((x,i)=>x===3&&!b.runes?.[i]?[i]:[]);
  if(!options.length)return [];
  // Prefer two existing obsidians collectible together by a legal next move.
  let best=[],score=-1;
  for(const {a,b:bb} of E.legalMoves(b.typ.slice())){
   const j=bb,typ=b.typ.slice(),val=b.val.slice(),ids=Array.from({length:36},(_,i)=>i);
   [typ[a],typ[j]]=[typ[j],typ[a]];[val[a],val[j]]=[val[j],val[a]];[ids[a],ids[j]]=[ids[j],ids[a]];
   const wave=E.matchWave(typ,val,3);if(!wave)continue;
   const found=ids.flatMap((id,i)=>wave[i]&&options.includes(id)?[{id,value:val[i]*wave[i]}]:[]).sort((x,y)=>y.value-x.value).slice(0,2);
   const n=found.length*100+found.reduce((sum,x)=>sum+x.value,0);
   if(n>score){score=n;best=found.map(x=>x.id);}
  }
  return [{cells:[...new Set([...best,...options.sort((i,j)=>b.val[j]-b.val[i]||i-j)])].slice(0,2)}];
 }
 if(f.faction!=='elf')return [{}];
 if(!tactical){const cells=b.typ.flatMap((v,i)=>v>=0?[i]:[]);if(!cells.length)return [];return policy==='random'?[{cell:cells[rng()%cells.length]}]:cells.map(cell=>({cell}));}
 const tiles=b.typ.map((type,i)=>type<0?null:{id:i,type,value:b.val[i],...(b.runes[i]?{rune:b.runes[i]}:{})});
 const choices=[];
 for(let cell=0;cell<30;cell++)if(cell%6!==5)for(const dir of [-1,1]){
  const w=T.wind(tiles,cell,dir);if(!w)continue;
  const tt=w.map(x=>x?.type??-1),vv=w.map(x=>x?.value??0),wave=E.matchWave(tt,vv,3);
  const score=wave?Array.from(wave).reduce((sum,v,i)=>sum+v*vv[i]*(tt[i]===3?3:1),0)+Math.max(...[0,1,2,3].map(k=>E.longestLine(tt,k)))*8:0;
  if(policy==='aware'&&!wave)continue; // wait for a visible useful rotation; no future RNG used here
  choices.push({cell,dir,score});
 }
 return choices.sort((a,b)=>b.score-a.score).slice(0,4).map(({cell,dir})=>({cell,dir}));
}
function score(before,after,side){
 const opp=side==='left'?'right':'left',a=before.fighters[side],b=before.fighters[opp],x=after.fighters[side],y=after.fighters[opp];
 if(after.result)return after.result.winner===side?1e6:after.result.winner===opp?-1e6:0;
 const mana=f=>['ruby','sapphire','emerald'].reduce((n,k)=>n+f.counts[k],0);
 return 120*((b.hp-y.hp)/b.max+(x.hp-a.hp)/a.max)+.22*(mana(x)-mana(a))+.13*(x.charge-a.charge)+(after.turn===side?5:0)+(x.haste&&!a.haste?4:0);
}
function battle(level,left,right,seed,policy){
 let random=seed>>>0;
 const rng=()=>random=(Math.imul(random,1664525)+1013904223)>>>0;
 const spells=['fire','heal','square','tide','transmute','lightning'].filter(s=>level>=(B.spellUnlock[s]||1)).slice(0,nativeHero.spellSlots(level));
 const card=faction=>getCard(level,faction,spells);
 let state=rules.createBattle({left:card(left),right:card(right),seed,...(natural?{}:{first:'left'}),nowMs:1000});
 const counts={left:{...emptyCounters(),first:Number(state.turn==='left')},right:{...emptyCounters(),first:Number(state.turn==='right')}};
 const first=state.turn;
 for(let n=0;n<500&&!state.result;n++){
  const side=state.turn,hero=state.fighters[side],cmd={side,revision:state.revision},now=1001+n;
  let out,kind='swap';
  if(hero.charge>=B.faction.charge){
   const proposals=targets(state,side,policy,rng);
   let best=-Infinity;
   for(const target of proposals){
    const q=rules.factionAbility(state,{...cmd,...target},now);if(!q.ok)continue;
    const v=score(state,q.state,side);
    if(v>best){out=q;best=v;kind='abilities';}
   }
  }
  if(!out?.ok){
   const moves=rules.legalMoves(state);assert.ok(moves.length,'no legal moves');
   out=rules.swap(state,{...cmd,...pick(state,moves,policy,rng)},now);kind='swap';
   let best=out.ok?score(state,out.state,side):-Infinity;
   const choices=[...(hero.hp<hero.max*.78&&hero.spells.includes('heal')?['heal']:[]),'strike',...['fire','square','tide','transmute'].filter(s=>hero.spells.includes(s))];
   for(const spell of choices){
    const aimed=['fire','square','transmute'].includes(spell);
    const cells=aimed?state.board.typ.flatMap((v,i)=>v>=0&&(spell!=='transmute'||v!==3)?[i]:[]):[undefined];
    if(aimed)cells.sort((i,j)=>{
     const val=k=>state.board.typ.reduce((n,t,z)=>n+(t===3&&Math.abs(Math.floor(z/6)-Math.floor(k/6))<=1&&Math.abs(z%6-k%6)<=1?state.board.val[z]:0),0);
     return val(j)-val(i)||i-j;
    });
    const chosen=aimed?cells.slice(0,3):cells;
    for(const cell of chosen){
     const q=rules.cast(state,{...cmd,spell,...(aimed?{cell}:{})},now);if(!q.ok)continue;
     const v=score(state,q.state,side);
     if(v>best){out=q;best=v;kind='spells';}
    }
   }
  }
  assert.ok(out.ok,out.reason);assert.equal(out.state.revision,state.revision+1);
  counts[side].actions++;if(kind!=='swap')counts[side][kind]++;
  const events=out.events||[];
  if(events.some(e=>e.kind==='faction'&&e.ability==='wind')){counts[side].windUses++;if(!events.some(e=>e.kind==='wave'))counts[side].windNoWave++;}
  for(const e of events){
   if(!counts[e.side])continue;
   const enemy=e.side==='left'?'right':'left';
   if(e.kind==='poison'&&Number.isFinite(e.damage))counts[enemy].poisonDamage+=e.damage;
   if(e.kind==='faction'&&e.ability==='resonance')counts[e.side].runesMarked+=e.cells.length;
   if(e.kind==='rune-wave'){counts[e.side].runesTriggered+=e.triggered;counts[enemy].runesDefused+=e.defused;counts[e.side].runeBonus+=e.bonus;if(e.resonated)counts[e.side].resonances++;}
   if(e.kind==='wind-haste')counts[e.side].windHaste++;
   if(e.kind==='hit')for(const x of e.hit?.qaEffects||[]){if(x.kind==='vow-guard')counts[e.target].vowGuard+=x.amount;if(x.kind==='vow-counter'){counts[e.side].vowCounter+=x.amount;counts[e.side].vowCounterUses++;}}
  }
  if(!out.state.result&&out.state.turn!==side&&hero.qaVow?.turns===1&&!out.state.fighters[side].qaVow&&!events.some(e=>e.kind==='hit'&&e.side===side&&e.hit?.qaEffects?.some(x=>x.kind==='vow-counter'))){counts[side].vowExpiry++;counts[side].vowExpiredBank+=hero.qaVow.bank;}
  state=out.state;actions++;
  if(tactical)assert.ok(state.board.runes.every((m,i)=>!m||state.board.typ[i]===3));
  for(const f of Object.values(state.fighters)){assert.ok(Number.isFinite(f.hp)&&f.hp>=0&&f.hp<=f.max);assert.ok(Number.isFinite(f.charge)&&f.charge>=0);}
 }
 battles++;if(state.result)completed++;else capped++;
 const winner=state.result?.winner;
 outcomes.push({id:[level,left,right,policy].join(':'),seed,level,left,right,policy,first,winner:winner==='left'?left:winner==='right'?right:winner==='draw'?'draw':'capped'});
 for(const side of ['left','right']){
  const f=side==='left'?left:right,op=side==='left'?right:left;
  const key=policy+':'+f+':'+op;
  for(const x of [groups[policy][Math.floor((level-1)/10)][f],levels[level-1][f],pairs[key]||(pairs[key]=make())]){
   x.games++;if(!winner)x.capped++;else if(winner==='draw')x.draws++;else if(winner===side)x.wins++;else x.losses++;
   for(const k of counters)x[k]+=counts[side][k];
  }
 }
}
for(const level of studyLevels){
 for(let j=1;j<F.length;j++)for(const policy of policies){const i=0; // only the three pairs containing humans; other pairs cannot be changed by Vow
  const seed=(Math.imul(2636000+level*100+j,2654435761)>>>0)||1;
  battle(level,F[i],F[j],seed,policy);battle(level,F[j],F[i],seed,policy);
 }
}
assert.equal(battles,studyLevels.length*12);assert.equal(completed+capped,battles);
assert.equal(new Set(outcomes.map(x=>x.id)).size,battles);assert.ok(studyLevels.every(l=>F.every(f=>levels[l-1][f].games===(f==='human'?12:4))));
if(gearMode==='common')assert.equal(commonKeys.size,studyLevels.length);
const totals=Object.fromEntries(policies.map(policy=>[policy,Object.fromEntries(F.map(f=>[f,groups[policy].reduce((acc,b)=>{for(const k of Object.keys(acc))acc[k]+=b[f][k];return acc;},make())]))]));
const result={scenario,profile,variant,gearMode,battles,completed,capped,actions,smoke,policies,studyLevels,naturalFirst:natural,groups,pairs,levels,gearAudit,totals,outcomes};
console.log('HM_VOW_SENSITIVITY '+JSON.stringify({scenario,battles,completed,capped,actions,totals}));
require('node:fs').writeFileSync('hm-vow-sensitivity.json',JSON.stringify(result,null,2));
