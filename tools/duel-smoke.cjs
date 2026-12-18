const E=require('./vendor/hm-core/engine.cjs'),A=require('../js/authoritative-live-qa.js'),assert=require('node:assert/strict');
(async()=>{
 const s=await require('../run.cjs')('127.0.0.1',0);
 try{
 const clients=s.links.map(link=>async(path,body)=>{
 const url=new URL(link);
 const r=await fetch(url.origin+'/qa/hm/'+path,{method:body?'POST':'GET',headers:{authorization:'Bearer '+url.hash.slice(6),origin:url.origin,'content-type':'application/json'},body:JSON.stringify(body)});
 return r.json()});
 for(const c of clients)console.log((await c('queue',{})).state);
 let magic=0;
 for(let n=0;n<250;n++){
 const vs=await Promise.all(clients.map(async c=>(await c('status')).view));
 assert.deepEqual(vs[0].board,vs[1].board);assert.equal(vs[0].revision,vs[1].revision);
 if(vs[0].result){assert.deepEqual(vs[0].result,vs[1].result);console.log(n,magic,vs[0].result);return}
 const i=vs.findIndex(v=>v.turn===v.you),v=vs[i],a=A.create({...v,newRequestId:()=>crypto.randomUUID()});assert(a.receive(v).ok);
 const f=v.fighters[v.you],m=E.legalMoves(v.board.typ.slice())[0];
 const spell=magic===0&&['sapphire','emerald','ruby'].every(k=>f.counts[k]>=12);
 const cmd=spell?a.command('cast',{spell:'strike'}):a.command('swap',m);
 const out=await clients[i]('command',cmd);if(!out.receipt?.ok)throw Error(JSON.stringify(out.receipt||out.reason));
 if(spell)magic++;
 if(n===0)assert.deepEqual((await clients[i]('command',cmd)).receipt,out.receipt);
 }
 throw Error('incomplete');
 }finally{await s.stop()}
})();
