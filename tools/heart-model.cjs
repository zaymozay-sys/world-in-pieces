'use strict';
const G=require('../js/items'),H=require('../js/hero'),B=require('../js/bestiary'),F=require('../js/factions'),E=require('../js/world-economy');
function model(){
 const result={};
 for(const faction of ['human','elf','lizard','dwarf']){
  const sets=[...new Set(G.ITEMS.filter(i=>!i.faction||i.faction===faction).map(i=>i.set).filter(Boolean))];
  const shop=n=>Math.round(n*F.perk(faction,'shop'));
  const levels=Array.from({length:100},(_,i)=>{
   const l=i+1,tier=H.tierFor(l);
   const prices=sets.map(set=>G.ITEMS.filter(x=>x.set===set).reduce((s,x)=>s+shop(G.item({id:x.id,tier}).price),0));
   const gear=Object.fromEntries(G.ITEMS.filter(x=>x.set==='guard').map(x=>[x.type==='shield'?'off':x.type,{id:x.id,tier}]));
   const {reward,repair,scroll,foe}=E.forecast(l,faction,gear,0);
   const elixir=shop(G.bulkPrice(H.battleConsumablePrice(G.CONSUMABLES.elixir.price,l),1));
   const net=4*reward-repair-scroll-elixir;
   return {l,reward,repair,scroll,elixir,net,prices,xp:H.xpReward(B.MONSTERS[foe],tier,l,l)};
  });
  const runs=[];
  for(const [mode,pace,bonus] of [['Обычный',10,0],['Активный',30,0],['С пробным обменом',10,Math.min(5*levels[0].reward,Math.floor(levels[0].prices[sets.indexOf('guard')]/10))]]){
   let xp=0,coins=500+bonus,skipped=0;
   for(let day=1;day<=90;day++){
    for(let n=0;n<pace;n+=5){
     const r=levels[H.levelOf(xp).level-1];
     coins+=4*r.reward-r.repair;
     if(coins>=r.scroll+r.elixir)coins-=r.scroll+r.elixir;else skipped++;
     xp+=4*r.xp;
    }
    if([1,7,30,90].includes(day))runs.push([mode,day,H.levelOf(xp).level,coins,skipped]);
   }
  }
  result[faction]={runs,levels,sets,names:sets.map(id=>G.SETS[id].name+(G.LOCKED_SETS.has(id)?' · особая добыча':G.SETS[id].forge?' · кузница':''))};
 }
 return result;
}
module.exports=model;
if(require.main===module)require('fs').writeFileSync('ops/hm005/heart-model.json',JSON.stringify(model())+'\n');
