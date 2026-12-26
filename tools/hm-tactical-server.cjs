'use strict';
// Transport-neutral contract test only. No live route imports this factory.
const {createTacticalHM}=require('./hm-tactical-offline.cjs'),{createProtocol}=require('./vendor/hm-core/protocol.cjs'),{createServerAdapter}=require('./hm-authoritative-server.cjs');
function createTacticalServer(loadProfile,profile='flat',arenaItems=false){
 const rules=createTacticalHM(profile,arenaItems),protocol=createProtocol(rules);
 return {rules,server:createServerAdapter({rules,protocol,loadProfile,tacticalQA:true})};
}
module.exports={createTacticalServer};
