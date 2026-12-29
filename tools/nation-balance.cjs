'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {duel,player}=require('./battle-lab.cjs');
const {nativeGear:G,nativeHero:H,nativeFactions:F,coreConfig}=require('./hm-authoritative-card.cjs');
const engine=require('./vendor/hm-core/engine.cjs');
const {createBattleRules}=require('./hm-authoritative-battle.cjs');
// No human think time. Skip only the clock and deadline checks in this offline process.
const rules=createBattleRules({...coreConfig(),itemsEnabled:true,elixirDuration:'legacy',ruleId:'hm-tactical-offline-progress-1',spellsEnabled:true,factionsEnabled:true,penaltiesEnabled:true,tactical:'progress'});
function choose(s,moves,seed){
 const ranked=engine.fourPlusMoves(s.board.typ.slice());
 const list=ranked.length?ranked:moves;
 return list[(seed+s.moves*17)%list.length];
}
function wind(board){
 let best=-1,target;
 for(let a=0;a<30;a++)if(a%6!==5)for(const dir of [-1,1]){
   const cells=[a,a+1,a+7,a+6],t=board.typ.slice();
   cells.forEach((v,i)=>t[cells[(i+dir+4)%4]]=board.typ[v]);
   const bonus=engine.bonusMap(t);
   const score=bonus?bonus.reduce((x,b,j)=>x+b*board.val[j]*(t[j]===3?3:1),0):0;
   if(score>best){best=score;target={cell:a,dir};}
 }
 return target;
}
function hero(faction,t,opts={}){
 const gear={},l=H.itemLevel(t)+4;
 for(const b of G.ITEMS.filter(i=>i.set==='swift')){
   const slot=b.type==='weapon1'?'main':b.type;
   gear[slot]={id:b.id,tier:t};
 }
 return {...player({gear,faction,l,...opts}),passive:opts.passive};
}
function series(t,n=8){
 const rows=[],ids=F.ORDER;
 const cost=Object.values(hero('human',t).card.gear).filter(Boolean).reduce((v,e)=>v+G.item(e).price,0);
 function match(group,label,a,b,policy={}){
   const scores=[];
   let limits=0,used=0;
   for(let i=1;i<=n;i++){
     const seed=Math.imul(t*100+i,2654435761)>>>0;
     let wins=0;
     for(const first of ['left','right']){
       const r=duel(a,b,seed,first,{rules,...policy});
       if(r.winner==='limit')limits++;
       if(r.winner==='left')wins++;
       if(r.used)used++;
     }
     scores.push(wins);
   }
   rows.push({group,label,scores,limits,used});
 }
 for(const [i,f] of ids.entries())for(const g of ids.slice(i+1)){
   const label=[f,g];
   match('base',label,hero(f,t),hero(g,t));
   match('long',label,hero(f,t),hero(g,t),{choose});
 }
 const elf=opts=>hero('elf',t,opts),liz=opts=>hero('lizard',t,opts);
 match('isolate','Без активных способностей',elf({passive:true}),liz({passive:true}));
 match('isolate','Только ветер',elf(),liz({passive:true}));
 match('isolate','Только яд',elf({passive:true}),liz());
 match('isolate','Прицельный ветер против яда',elf(),liz(),{wind});
 match('isolate','Без экипировки и активных умений',elf({passive:true,gear:{}}),liz({passive:true,gear:{}}));
 const human=opts=>hero('human',t,opts);
 for(const [spell,name] of [['heal','Дождь'],['fire','Крест'],['lightning','Молния']])
   match('magic',name+' против Удара',human({spell}),human({spell:'strike'}));
 match('cost','Без свитка',human(),human());
 match('cost','Свиток спешки',human({key:'scroll'}),human());
 const card=human().card;
 const repair=G.SLOTS.reduce((sum,k)=>{
   const e=card.gear[k];
   if(!e||G.WEAR_SLOTS_SKIP.includes(k))return sum;
   const fee=G.repairCost({...e,dur:G.durOf(e).max-1},1);
   return sum+Math.round(fee*F.perk('human','forge'));
 },0);
 const scroll=Math.round(G.bulkPrice(H.battleConsumablePrice(G.CONSUMABLES.scroll.price,card.level),1)*F.perk('human','shop'));
 return {t,level:card.level,cost,repair,scroll,rows};
}
async function run(){
 const exec=require('node:util').promisify(require('node:child_process').execFile);
 const results=[];
 let next=1;
 async function worker(){
   while(next<=10){
     const t=next++;
     const {stdout}=await exec(process.execPath,[__filename,'--tier',String(t)]);
     results[t-1]=JSON.parse(stdout);
     console.log('Tier',t);
   }
 }
 await Promise.all([worker(),worker()]);
 const path='ops/hm005/admin.js',src=fs.readFileSync(path,'utf8');
 const updated=src.replace(/^const nationsData=.*$/m,()=> 'const nationsData='+JSON.stringify(results)+';');
 assert.ok(updated.includes('const nationsData=['));
 if(process.argv.includes('--check'))assert.ok(src===updated);
 else fs.writeFileSync(path,updated);
}
module.exports={hero,series,choose,wind,rules};
if(require.main===module){
 if(process.argv[2]==='--tier')console.log(JSON.stringify(series(Number(process.argv[3]))));
 else run().catch(e=>{console.error(e);process.exitCode=1});
}
