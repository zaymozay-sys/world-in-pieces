'use strict';
// Equal-level comparative audit, not a human skill or production balance guarantee.
const assert=require('node:assert/strict');
const {createHMCoreCandidate}=require('../tools/hm-authoritative-core.cjs');
const {createTacticalHM}=require('../tools/hm-tactical-offline.cjs'),T=require('../tools/hm-tactical-rules.cjs');
const {assembleCard,nativeHero,coreConfig,nativeGear:G,nativeRunes:U}=require('../tools/hm-authoritative-card.cjs');
const E=require('../tools/vendor/hm-core/engine.cjs');
const F=['human','dwarf','elf','lizard'], {balance:B}=coreConfig();
const profile=process.argv[2]||'legacy',gearMode=process.argv[3]||'none';
assert.ok(['legacy','flat','progress','wind4','wind8'].includes(profile)&&['none','fixture','alternate'].includes(gearMode));
const tactical=profile!=='legacy',rules=tactical?createTacticalHM(profile):createHMCoreCandidate(async()=>null).rules;
const scenario=profile+'-'+gearMode,equipped=gearMode!=='none',natural=true;
const cards=new Map(),gearAudit={};
function getCard(level,faction,spells){
 const key=level+':'+faction+':'+spells.join(',');
 if(!cards.has(key)){
  const gear=G.emptyLoadout(),tier=nativeHero.tierFor(level);
  if(equipped){
   const catalog=G.ITEMS.filter(x=>!x.faction||x.faction===faction);if(gearMode==='alternate')catalog.reverse();const preferred=catalog.find(x=>x.set&&x.type==='chest')?.set;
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
  const card=assembleCard({level,faction,gear,spells});
  cards.set(key,card);
  if([1,11,31,51,71,91,100].includes(level))gearAudit[level+':'+faction]={level,faction,gear:Object.fromEntries(Object.entries(gear).filter(([,v])=>v).map(([k,v])=>[k,{id:v.id,tier:v.tier,plus:v.plus,cut:v.cut??0}])),max:card.max,dmg:card.dmg,stats:card.stats,innate:card.innate,weaponPerk:card.weaponPerk};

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
const clone=x=>JSON.parse(JSON.stringify(x));
function targets(s,side,policy,rng){
 const f=s.fighters[side],b=s.board;
 if(f.faction==='dwarf'&&tactical){
  const options=b.typ.flatMap((x,i)=>x===3&&!b.runes?.[i]?[i]:[]);
  if(!options.length)return [];
  if(policy==='random'){const a=options[rng()%options.length];return [{cells:[a,...options.filter(i=>i!==a).slice(0,1)]}];}
  // Prefer two existing obsidians collectible together by a legal next move.
  let best=[],score=-1;
  for(const {a,z,b:bb} of E.legalMoves(b.typ.slice())){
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
  choices.push({cell,dir,score});
 }
 if(policy==='random')return choices.length?[(({cell,dir})=>({cell,dir}))(choices[rng()%choices.length])]:[];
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
 const spells=(policy==='random'?['heal','fire','tide','lightning','square','transmute']:['fire','heal','square','tide','transmute','lightning']).filter(s=>level>=(B.spellUnlock[s]||1)).slice(0,nativeHero.spellSlots(level));
 const card=faction=>getCard(level,faction,spells);
 let state=rules.createBattle({left:card(left),right:card(right),seed,...(natural?{}:{first:'left'}),nowMs:1000});
 const counts={left:{actions:0,abilities:0,spells:0,first:Number(state.turn==='left'),poisonDamage:0},right:{actions:0,abilities:0,spells:0,first:Number(state.turn==='right'),poisonDamage:0}};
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
    if(aimed&&policy==='greedy')cells.sort((i,j)=>{
     const val=k=>state.board.typ.reduce((n,t,z)=>n+(t===3&&Math.abs(Math.floor(z/6)-Math.floor(k/6))<=1&&Math.abs(z%6-k%6)<=1?state.board.val[z]:0),0);
     return val(j)-val(i)||i-j;
    });
    const chosen=aimed?(policy==='random'?(cells.length?[cells[rng()%cells.length]]:[]):cells.slice(0,3)):cells;
    for(const cell of chosen){
     const q=rules.cast(state,{...cmd,spell,...(aimed?{cell}:{})},now);if(!q.ok)continue;
     const v=score(state,q.state,side);
     if(v>best){out=q;best=v;kind='spells';}
    }
   }
  }
  assert.ok(out.ok,out.reason);assert.equal(out.state.revision,state.revision+1);
  counts[side].actions++;if(kind!=='swap')counts[side][kind]++;
  for(const e of out.events||[])if(e.kind==='poison'&&['left','right'].includes(e.side)&&Number.isFinite(e.damage))counts[e.side==='left'?'right':'left'].poisonDamage+=e.damage;
  state=out.state;actions++;
  if(tactical)assert.ok(state.board.runes.every((m,i)=>!m||state.board.typ[i]===3));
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
  const seed=(Math.imul((process.env.HM_WIND_STUDY==='1'?917000:817000)+level*100+i*8+j+pi*10000,2654435761)>>>0)||1;
  battle(level,F[i],F[j],seed,policy);battle(level,F[j],F[i],seed,policy);
 }
}
assert.equal(battles,2400);assert.equal(completed+capped,battles);
assert.equal(levels.length,100);assert.ok(levels.every(l=>F.every(f=>l[f].games===12)));
console.log('HM_TACTICAL_BALANCE_QA '+JSON.stringify({battles,completed,capped,actions,policies:2,levels:100,factions:4,seeded:true,mirrored:true,scenario,profile,gear:gearMode,naturalFirst:natural,groups,pairs}));
require('node:fs').writeFileSync('hm-tactical-balance-qa.json',JSON.stringify({scenario,profile,gearMode,battles,completed,capped,actions,groups,pairs,levels,gearAudit},null,2));
