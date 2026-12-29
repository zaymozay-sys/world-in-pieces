// Offline only. Uses the same PvE reference foes as WorldEconomy.
const G=require('../js/items'), H=require('../js/hero'), V=require('../js/gear-value');
const E=require('../js/world-economy'), F=require('../js/factions'), B=require('../js/bestiary');
const starter={main:'sword-novice',off:'shield-wood',head:'leather-head',chest:'leather-chest',arms:'leather-arms',legs:'leather-legs'};
const round=x=>Math.round(x*10)/10;
function outfit(ids,tier){
 return Object.fromEntries(Object.entries(ids).map(([slot,id])=>[slot,{id,tier}]));
}
function catalog(f,t){
 const level=H.itemLevel(t),shop=F.perk(f,'shop');
 const stock=G.itemsFor(f).filter(i=>i.rarity!=='epic');
 const price=id=>Math.round(G.item({id,tier:t}).price*shop);
 const score=gear=>V.value(G.stats(gear),level);
 const sets=[];
 for(const [id,set] of Object.entries(G.SETS)){
   const ids={};
   for(const b of stock.filter(b=>b.set===id)){
     const slot=b.type.startsWith('weapon')?'main':b.type==='shield'?'off':b.type;
     if(!ids[slot]||price(b.id)<price(ids[slot]))ids[slot]=b.id;
   }
   const parts=Object.values(ids);
   if(parts.length<2)continue;
   const gear=outfit(ids,t);
   sets.push({name:set.name,cost:parts.reduce((a,k)=>a+price(k),0),value:score(gear),gear});
 }
 const items=stock.map(b=>({name:b.name,type:b.type,cost:price(b.id),value:V.value(G.item({id:b.id,tier:t}).stats,level)}));
 return {sets,items};
}
function compare(rows,net){
 return rows.map(r=>{
   const group=rows.filter(p=>p.type===r.type&&p.value>0);
   const rates=group.map(p=>p.value/p.cost).sort((a,b)=>a-b);
   const mid=rates.length>>1,median=(rates[mid]+rates[(rates.length-1)>>1])/2;
   const ratio=median&&r.value?r.value/r.cost/median:null;
   const alt=group.filter(p=>p.cost<=r.cost&&p.value>=r.value&&(p.cost<r.cost||p.value>r.value))
     .sort((a,b)=>b.value-a.value||a.cost-b.cost)[0];
   const flag=!ratio?'Вручную':group.length<3?'Мало аналогов':ratio<.75?'Дорого':ratio>1.25?'Дёшево':'—';
   return [r.name,r.cost,round(r.value),round(100*r.value/r.cost),net>0?Math.ceil(r.cost/net):null,flag,alt?.name||'—'];
 });
}
function simulate(f,mode,n,targets){
 const sums={battles:0,spent:0,repairs:0,scrolls:0,wallet:0,buys:0,wait:0,short:0};
 const levels=Array.from({length:101},()=>({visits:0,fights:0,short:0}));
 const base=outfit(starter,1),cache=new Map();
 function forecast(level,wear){
   const key=1000*wear+level;
   if(!cache.has(key)){
     const p=E.forecast(level,f,wear?{...base,...targets[wear].gear}:base,0);
     p.xp=H.xpReward(B.MONSTERS[p.foe],H.tierFor(level),level,level);
     cache.set(key,p);
   }
   return cache.get(key);
 }
 const thresholds=Array.from({length:101},(_,i)=>H.totalFor(i||1));
 for(let seed=1;seed<=n;seed++){
   let state=Math.imul(seed,0x9e3779b1)>>>0,coins=500,xp=0,wear=0,level=1,turn=0,wait=0;
   while(level<100){
     const t=H.tierFor(level),target=targets[t],row=levels[level];
     row.visits++;
     let short=false;
     do{
       if(wear!==t){
         if(coins>=target.cost){
           coins-=target.cost;sums.spent+=target.cost;wear=t;
           sums.buys++;sums.wait+=wait;wait=0;
         }else{short=true;wait++;}
       }
       const p=forecast(level,wear);
       if(++turn>100000)throw Error('Simulation stalled');
       if(mode===2&&turn%5===0&&coins>=p.scroll){coins-=p.scroll;sums.scrolls+=p.scroll;}
       state=(Math.imul(1664525,state)+1013904223)>>>0;
       if(state/4294967296<.8){coins+=p.reward;xp+=p.xp;}
       else{coins-=p.repair;sums.repairs+=p.repair;}
       row.fights++;
     }while(xp<thresholds[level+1]);
     if(short)row.short++;
     const prev=level;
     while(level<100&&xp>=thresholds[level+1])level++;
     if(H.tierFor(prev)!==H.tierFor(level)){if(wear!==t)sums.short++;wait=0;}
   }
   if(wear!==H.tierFor(99))sums.short++;
   sums.wallet+=coins;sums.battles+=turn;
 }
 const stages=levels.flatMap((r,l)=>r.visits?[[l,round(r.fights/r.visits),round(100*r.short/r.visits)]]:[]);
 return {avg:[sums.battles,sums.spent,sums.repairs,sums.scrolls,sums.wallet,sums.buys,sums.short].map(v=>round(v/n)),wait:sums.buys?round(sums.wait/sums.buys):null,stages};
}
function generate(n=250){
 return ['human','dwarf','elf','lizard'].map(f=>{
   const targets=[[],[],[]],tiers=[];
   for(let t=1;t<=10;t++){
     const {sets,items}=catalog(f,t);
     const cheapest=sets.reduce((a,b)=>a.cost<=b.cost?a:b);
     const strongest=sets.reduce((a,b)=>a.value>=b.value?a:b);
     targets[0][t]=cheapest;targets[1][t]=targets[2][t]=strongest;
     const net=E.forecast(H.itemLevel(t),f,outfit(starter,1),0).regular.net;
     tiers.push({goals:[cheapest.name,strongest.name],sets:compare(sets,net),items:compare(items,net)});
   }
   return {tiers,runs:targets.map((a,i)=>simulate(f,i,n,a))};
 });
}
module.exports={generate,compare,catalog};
if(require.main===module){
 const fs=require('node:fs'),file='ops/hm005/admin.js',src=fs.readFileSync(file,'utf8');
 const data=generate();
 const out=src.replace(/^const keeperData=.*$/m,()=> 'const keeperData='+JSON.stringify(data)+';');
 if(!out.includes('const keeperData=['))throw Error('Missing report marker');
 if(process.argv.includes('--check'))require('node:assert/strict').ok(src===out,'Regenerate balance report');
 else fs.writeFileSync(file,out);
 console.log(data[0].runs.map(r=>r.avg));
}
