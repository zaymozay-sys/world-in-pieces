'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {assembleCard,arenaInventory,nativeGear:G,nativeHero:H,nativeFactions:F,nativeElixirs:E,coreConfig}=require('./hm-authoritative-card.cjs');
const standardRules=require('./hm-tactical-offline.cjs').createTacticalHM('progress',true);
const spells={lightning:'Шаровая молния',fire:'Огненный крест',square:'Захват',transmute:'Превращение',heal:'Целебный дождь',chaos:'Хаос',pierce:'Выпад',strike:'Удар',mirror:'Зеркало',tide:'Прилив',sacrifice:'Жертва',temper:'Закалка',fury:'Кулак ярости'};
const charge=coreConfig().balance.faction.charge;
const level=85,tier=H.tierFor(level);
function dress(faction,set,weights){
 let gear=G.emptyLoadout();
 const stock=G.ITEMS.filter(b=>set?b.set===set:b.set&&!b.faction);
 for(const slot of G.SLOTS){
   let best=-1,choice;
   for(const b of stock){
     const e={id:b.id,tier};
     if(!G.canEquip(gear,e,slot,faction,level).ok)continue;
     const s=G.item(e).stats;
     const score=set?1:Object.entries(weights).reduce((v,[k,w])=>v+w*(s[k]||0),0);
     if(score>best){best=score;choice=e;}
   }
   if(choice)gear=G.equip(gear,choice,slot);
 }
 if(set)assert.equal(G.equipped(gear).length,G.setMaxPieces(set),set);
 return gear;
}
const standard=dress('human','swift');
function player({faction='human',gear=standard,l=level,spell,key}={}){
 const inv=arenaInventory({backpack:key?{[key]:1}:{},elixirs:{bag:key?{[key]:1}:{}}},1);
 if(key)assert.equal(inv.bag[key],1);
 return {card:{...assembleCard({faction,gear,level:l,spells:spell?[spell]:[]}),...inv},spell,key};
}
function duel(left,right,seed,first,{rules=standardRules,choose,wind,limit=400,threshold,observe}={}){
 let s=rules.createBattle({left:left.card,right:right.card,seed,first,nowMs:0});
 let used=false,actions=0;
 while(!s.result&&actions<limit){
   const side=s.turn,p=side==='left'?left:right,f=s.fighters[side];
   const play=(fn,args)=>{
     const r=fn(s,{revision:s.revision,side,...args},s.revision+1);
     if(r.ok){if(observe)observe(r);s=r.state;actions++;}
     return r;
   };
   if(p.key&&f.bag[p.key]&&play(rules.useItem,{key:p.key}).ok){used=true;continue;}
   if(!p.passive&&f.charge>=(threshold?threshold(f):charge)&&!f.qaUsed){
     const cells=s.board.typ.flatMap((x,i)=>x===3&&!s.board.runes[i]?[i]:[]).slice(0,2);
     const target=f.faction==='elf'?(wind?wind(s.board):{cell:14,dir:1}):f.faction==='dwarf'?{cells}:{};
     if(play(rules.factionAbility,target).ok)continue;
   }
   if(p.spell&&!f.magic){
     const cell=p.spell==='transmute'?s.board.typ.findIndex(x=>x!==3):14;
     if(play(rules.cast,{spell:p.spell,cell}).ok){used=true;continue;}
   }
   const moves=rules.legalMoves(s);
   assert.ok(moves.length);
   const move=choose?choose(s,moves,seed):moves[(seed+s.moves*17)%moves.length];
   const r=play(rules.swap,move);
   assert.ok(r.ok,r.reason);
 }
 return {winner:s.result?.winner||'limit',actions,used};
}
function generate(n=1,start=1){
 const groups={},lengths=[];
 function series(group,name,a,b){
   const times=[];
   let wins=0,loss=0,firstWins=0,used=0,limits=0;
   for(let i=start;i<start+n;i++)for(const first of ['left','right']){
     const r=duel(a,b,Math.imul(i,2654435761)>>>0,first);
     times.push(r.actions);lengths.push(r.actions);
     wins+=Number(r.winner==='left');loss+=Number(r.winner==='right');
     limits+=Number(r.winner==='limit');used+=Number(r.used);firstWins+=Number(r.winner===first);
   }
   (groups[group]??=[]).push({name,wins,loss,firstWins,used,limits,times});
 }
 const ref=player();
 series('control','Равные условия',ref,ref);
 for(const [i,f] of F.ORDER.entries())for(const g of F.ORDER.slice(i+1))
   series('nations',F.LIST[f].name+' / '+F.LIST[g].name,player({faction:f}),player({faction:g}));
 for(const [id,set] of Object.entries(G.SETS)){
   const faction=G.ITEMS.find(i=>i.set===id).faction||'human';
   series('sets',set.name+' · '+F.LIST[faction].name,player({faction,gear:dress(faction,id)}),player({faction}));
 }
 for(const [spell,name] of Object.entries(spells))series('magic',name,player({spell}),ref);
 for(const [kind,c] of Object.entries(G.CONSUMABLES)){
   if(kind==='luck')continue;
   const key=G.COLORED.includes(kind)?kind+'@'+tier:kind;
   series('items',c.name,player({key}),ref);
 }
 for(const [kind,e] of Object.entries(E.KINDS))if(kind!=='food')series('alchemy',e.name,player({key:E.key(kind,tier)}),ref);
 for(const l of [81,83,84,86,87,89,90,95,100])series('levels',l+' / '+level,player({l}),ref);
 for(const weights of [{power:5,fury:1},{health:1,defense:9},{block:1,ricochet:2},{venom:1,cunning:1},{leech:1,leechPower:1}]){
   const gear=dress('human',null,weights),card=player({gear});
   series('pairs',Object.keys(weights).map(k=>G.STAT_NAMES[k]+' '+card.card.stats[k]).join(' + '),card,ref);
 }
 return {n:2*n,total:lengths.length,...duration(lengths),groups};
}
function duration(values){
 values.sort((a,b)=>a-b);
 return {median:values[Math.ceil(values.length*.5)-1],p90:values[Math.ceil(values.length*.9)-1]};
}
module.exports={generate,duel,player,spells};
async function build(){
 const exec=require('node:util').promisify(require('node:child_process').execFile);
 const chunks=await Promise.all([1,9].map(async start=>JSON.parse((await exec(process.execPath,[__filename,'--chunk',String(start)])).stdout)));
 const groups={},lengths=[];
 for(const [k,rows] of Object.entries(chunks[0].groups)){
   groups[k]=rows.map((r,i)=>{
     const b=chunks[1].groups[k][i];
     assert.equal(r.name,b.name);
     const times=r.times.concat(b.times);
     lengths.push(...times);
     const result={name:r.name,...duration(times)};
     for(const key of ['wins','loss','firstWins','used','limits'])result[key]=r[key]+b[key];
     return result;
   });
 }
 const report={n:32,total:lengths.length,...duration(lengths),groups};
 const path='ops/hm005/admin.js',src=fs.readFileSync(path,'utf8');
 const next=src.replace(/^const labData=.*$/m,()=> 'const labData='+JSON.stringify(report)+';');
 assert.ok(next.includes('const labData={'));
 if(process.argv.includes('--check'))assert.ok(next===src);
 else fs.writeFileSync(path,next);
 console.log(report.total,report.median,report.p90);
}
if(require.main===module){
 if(process.argv[2]==='--chunk')console.log(JSON.stringify(generate(8,Number(process.argv[3]))));
 else build().catch(e=>{console.error(e);process.exitCode=1});
}
