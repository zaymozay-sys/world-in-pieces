'use strict';
const G=require('../js/items'),H=require('../js/hero'),F=require('../js/factions'),E=require('../js/world-economy');
function model(){
 const levels=[];
 for(const faction of ['human','dwarf','elf','lizard'])for(let level=1;level<=100;level++){
   const tier=H.tierFor(level);
   const gear=Object.fromEntries(G.ITEMS.filter(i=>i.set==='guard').map(i=>[i.type==='shield'?'off':i.type,{id:i.id,tier}]));
   const cost=Object.values(gear).reduce((a,e)=>a+Math.round(G.item(e).price*F.perk(faction,'shop')),0);
   const {reward,repair,scroll}=E.forecast(level,faction,gear,0);
   levels.push([level,faction,Math.max(1,Math.round(H.priceScale(level))),reward,repair,scroll,cost]);
 }
 return levels;
}
module.exports=model;
if(require.main===module)require('node:fs').writeFileSync('ops/hm005/spark-model.json',JSON.stringify(model())+'\n');
