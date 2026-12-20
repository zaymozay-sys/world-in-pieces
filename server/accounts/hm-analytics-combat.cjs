'use strict';
// Read-only estimate of the arena card; never used to authorize gameplay.
function combatSummary(data,source,model,card){
 try{
  const profile=model.battleProfile(data);
  const c=card.assembleCard(profile);
  const numeric=o=>Object.fromEntries(Object.entries(o||{}).filter(([k,v])=>/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(k)&&typeof v==='number'&&Number.isFinite(v)));
  return {status:'available',source,scope:'arena-card',level:c.level,tier:c.tier,baseHealth:c.base,maxHealth:c.max,damageMultiplier:c.dmg,innate:numeric(c.innate),stats:numeric(c.stats)};
 }catch{return {status:'unavailable',source,scope:'arena-card',reason:'profile-or-loadout-invalid'}}
}
module.exports={combatSummary};
