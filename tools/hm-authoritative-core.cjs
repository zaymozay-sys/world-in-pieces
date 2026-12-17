'use strict';
// Actual shared battle controller, pinned ef89f8b; not yet HM parity-certified.
// Keep faction mastery and item rules disabled until native differential tests.
const {createBattleRules}=require('./vendor/hm-core/battle.cjs');
const {createProtocol}=require('./vendor/hm-core/protocol.cjs');
const {coreConfig}=require('./hm-authoritative-card.cjs');
const {createServerAdapter}=require('./hm-authoritative-server.cjs');
function createHMCoreCandidate(loadProfile){
 const core=createBattleRules({...coreConfig(),ruleId:'hm-authoritative-qa-core1',spellsEnabled:true,factionsEnabled:false,itemsEnabled:false,penaltiesEnabled:true,timerEnabled:true});
 // Restrict the first real candidate to spells independently exercised below.
 const rules=Object.freeze({...core,cast:(state,cmd,now)=>['strike','fire','lightning','heal'].includes(cmd.spell)?core.cast(state,cmd,now):{ok:false,reason:'unsupported-spell',state,events:[]}});
 return {rules,server:createServerAdapter({rules,protocol:createProtocol(rules),loadProfile})};
}
module.exports={createHMCoreCandidate};
