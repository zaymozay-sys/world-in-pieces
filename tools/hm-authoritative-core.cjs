'use strict';
// Actual shared battle controller, pinned ef89f8b; not yet HM parity-certified.
// Native faction mastery enabled in this isolated candidate; items still gated.
const {createBattleRules}=require('./hm-authoritative-battle.cjs');
const {createProtocol}=require('./vendor/hm-core/protocol.cjs');
const {coreConfig}=require('./hm-authoritative-card.cjs');
const {createServerAdapter}=require('./hm-authoritative-server.cjs');
function createHMCoreCandidate(loadProfile,{tactical=null}={}){
 const core=createBattleRules({...coreConfig(),ruleId:tactical?'hm-tactical-offline-'+tactical+'-1':'hm-authoritative-qa-core4',tactical,spellsEnabled:true,factionsEnabled:true,itemsEnabled:false,penaltiesEnabled:true,timerEnabled:true});
 // All thirteen native live spell candidates enabled in QA only; HM live Tide chooses colors on server.
 const rules=Object.freeze({...core,cast:(state,cmd,now)=>(['strike','fire','lightning','heal','tide','square','transmute','pierce','mirror','sacrifice','temper','fury','chaos'].includes(cmd.spell)&&!(cmd.spell==='tide'&&(cmd.from!==undefined||cmd.to!==undefined)))?core.cast(state,cmd,now):{ok:false,reason:'unsupported-spell',state,events:[]}});
 return {rules,server:createServerAdapter({rules,protocol:createProtocol(rules),loadProfile,tacticalQA:!!tactical})};
}
module.exports={createHMCoreCandidate};
