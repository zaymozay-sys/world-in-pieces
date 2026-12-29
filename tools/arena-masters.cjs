'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {hero,wind,rules}=require('./nation-balance.cjs');
const engine=require('./vendor/hm-core/engine.cjs');
const {assembleCard,arenaInventory,nativeGear:G,nativeElixirs:E,nativeHero:H}=require('./hm-authoritative-card.cjs');
const styles={human:[0,4,1],dwarf:[3,3,.7],elf:[2,5,.9],lizard:[1,7,.8]};
function jsScore(board,{a,b},home,weight,magic){
 const t=board.typ.slice(),v=board.val.slice();
 [t[a],t[b]]=[t[b],t[a]];[v[a],v[b]]=[v[b],v[a]];
 const bon=engine.bonusMap(t);
 let sum=0,extra=0;
 for(let i=0;i<36;i++)if(bon?.[i]){
   if(bon[i]>1)extra=35;
   sum+=v[i]*((t[i]===3||magic?8:2)+(t[i]===home?weight:0));
 }
 return sum+extra;
}
function wasmScore(path){
 const mod=new WebAssembly.Module(fs.readFileSync(path));
 const w=new WebAssembly.Instance(mod).exports;
 const data=new Uint8Array(w.memory.buffer,w.board(),72);
 const prepare=board=>{
   data.set(board.typ);data.set(board.val,36);
 };
 const fast=(_board,{a,b},home,weight,magic)=>w.score(a,b,home,weight,+magic);
 const score=(board,...args)=>{prepare(board);return fast(board,...args);};
 return Object.assign(score,{fast,prepare});
}
function rank(s,score){
 const f=s.fighters[s.turn],[home,weight]=styles[f.faction];
 if(score.prepare){score.prepare(s.board);score=score.fast;}
 return rules.legalMoves(s).map(move=>({move,value:score(s.board,move,home,weight,!!f.magic)})).sort((a,b)=>b.value-a.value);
}
function search(s,score){
 const me=s.turn,candidates=rank(s,score).slice(0,2);
 let best=-Infinity,move;
 for(const c of candidates){
   const r=rules.swap(s,{side:me,revision:s.revision,...c.move});
   assert.ok(r.ok);
   const after=r.state;
   if(after.result?.winner===me)return c.move;
   const next=after.result?0:rank(after,score)[0]?.value||0;
   const delta=side=>(s.fighters[side].hp-after.fighters[side].hp)/s.fighters[side].max;
   const margin=delta(me==='left'?'right':'left')-delta(me);
   const v=after.result?-1e6:c.value+200*margin+next*(after.turn===me?1:-styles[s.fighters[me].faction][2]);
   if(v>best){best=v;move=c.move;}
 }
 return move;
}
function card(f,t,spells,supplies){
 const p=assembleCard({...hero(f,t).card,spells});
 if(supplies)Object.assign(p,arenaInventory({backpack:{scroll:1},elixirs:{bag:{[E.key('health',t)]:1}}},1));
 return p;
}
function duel(left,right,seed,first,score,deep=true){
 let s=rules.createBattle({left,right,seed,first}),actions=0;
 const usage={heal:0,scroll:0,casts:0};
 while(!s.result&&actions<400){
   const side=s.turn,f=s.fighters[side],foe=s.fighters[side==='left'?'right':'left'];
   const play=(fn,params,metric)=>{
     const r=fn(s,{revision:s.revision,side,...params});
     if(!r.ok)return false;
     if(metric)usage[metric]++;
     s=r.state;actions++;return true;
   };
   const hp=f.hp/f.max,key=E.key('health',f.tier);
   if(hp<.45&&f.bag[key]&&play(rules.useItem,{key},'heal'))continue;
   if(f.bag.scroll&&!f.haste&&(hp<.35||foe.hp<foe.max*.3)&&play(rules.useItem,{key:'scroll'},'scroll'))continue;
   if(f.charge>=15&&!f.qaUsed){
     const cells=s.board.typ.flatMap((v,i)=>v===3&&!s.board.runes[i]?[i]:[]).sort((a,b)=>s.board.val[b]-s.board.val[a]).slice(0,2);
     const target=f.faction==='elf'?wind(s.board):f.faction==='dwarf'?{cells}:{};
     if(play(rules.factionAbility,target))continue;
   }
   if(!f.magic){
     const order=foe.hp<.15*foe.max?['strike','lightning','mirror']:hp<.65?['heal','mirror','lightning']:['mirror','lightning'];
     if(order.some(spell=>f.spells.includes(spell)&&play(rules.cast,{spell},'casts')))continue;
   }
   const move=deep||side==='left'?search(s,score):rank(s,score)[0].move;
   assert.ok(play(rules.swap,move));
 }
 return {winner:s.result?.winner,actions,...usage};
}
function generate(score){
 const rows=[];
 for(const t of [2,5,9]){
   const ids=Object.keys(styles);
   function pair(label,a,b,deep=true){
     const row={label,t,wins:0,loss:0,limits:0,actions:0,casts:0,scroll:0,heal:0};
     const price=c=>G.equipped(c.gear).reduce((sum,i)=>sum+i.price,0);
     assert.equal(price(a),price(b));row.cost=price(a);
     for(let i=1;i<=4;i++)for(const first of ['left','right']){
       const r=duel(a,b,Math.imul(t*100+i,2654435761)>>>0,first,score,deep);
       row[r.winner==='left'?'wins':r.winner==='right'?'loss':'limits']++;
       for(const k of ['actions','casts','scroll','heal'])row[k]+=r[k];
     }
     rows.push(row);
   }
   const kit=f=>card(f,t,['heal','lightning'],true);
   for(const [i,f] of ids.entries())for(const g of ids.slice(i+1))pair(f+'/'+g,kit(f),kit(g));
   pair('depth',kit('human'),kit('human'),false);
   pair('supply',kit('human'),card('human',t,['heal','lightning'],false));
   if(t>=5)pair('mirror',card('human',t,['mirror','heal'],true),kit('human'));
   console.error('Tier',t);
 }
 return rows;
}
module.exports={jsScore,wasmScore,rank,search,duel,card,generate};
if(require.main===module){
 const rows=generate(process.argv[2]?wasmScore(process.argv[2]):jsScore);
 console.log(JSON.stringify(rows));
}
