'use strict';
// Restricted integration entrypoint. Caller supplies a dedicated QA pool and
// an ownership-validated profile loader. No fallback to uploaded saves.
const {identify}=require('./hm-network-identity.cjs');
const {createHTTP}=require('./hm-network-http.cjs');
const {createMatchmakingQA}=require('../../tools/hm-authoritative-matchmaking.cjs');
const {openMatchRowsQA}=require('../../tools/hm-authoritative-pg-rows.cjs');
async function startNetwork({pool,loadTrustedProfile,origin='https://wipgame.ru',port=18144,heroHandler=null,observeBattle=null}={}){
 if(!pool||typeof loadTrustedProfile!=='function')throw Error('Verified profile loader and dedicated QA database required');
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid local port');
 const storage=await openMatchRowsQA(pool,{tacticalProfile:'progress',serverHeroes:!!heroHandler,observeBattle});
 const matchmaking=createMatchmakingQA({identify,loadTrustedProfile,origin,storage,tacticalProfile:'progress',restrictedStage:true});
 const server=createHTTP(matchmaking,{origin,heroHandler});
 try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});});}
 catch(e){server.close();throw e;}
 return {server,close:()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))};
}
module.exports={startNetwork};

