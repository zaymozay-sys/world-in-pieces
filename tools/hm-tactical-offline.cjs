'use strict';
// Offline only. No service, HTTP adapter or production selector imports this file.
const {createBattleRules}=require('./hm-authoritative-battle.cjs'),{coreConfig}=require('./hm-authoritative-card.cjs');
function createTacticalHM(profile='flat',arenaItems=false){
 if(!['flat','progress','wind4','wind8'].includes(profile))throw Error('Unknown tactical candidate');
 return createBattleRules({...coreConfig(),itemsEnabled:arenaItems,elixirDuration:'legacy',ruleId:'hm-tactical-offline-'+profile+'-1',spellsEnabled:true,factionsEnabled:true,timerEnabled:true,penaltiesEnabled:true,tactical:profile});
}
module.exports={createTacticalHM};
