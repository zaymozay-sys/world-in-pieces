'use strict';
// Explicit offline-only rule IDs. Never expose these variants via arena/lobby/stage.
const {createBattleRules}=require('./hm-authoritative-battle.cjs');
const {coreConfig}=require('./hm-authoritative-card.cjs');
const VARIANTS=['baseline','duration4','duration5','guard70','counter25'];
function createVowStudy(variant){
 if(!VARIANTS.includes(variant))throw Error('Invalid Vow study variant');
 return createBattleRules({...coreConfig(),ruleId:'hm-tactical-offline-vow-study-'+variant+'-1',tactical:'progress',vowStudy:variant,spellsEnabled:true,factionsEnabled:true,timerEnabled:true,penaltiesEnabled:true});
}
module.exports={VARIANTS,createVowStudy};
