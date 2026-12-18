'use strict';
// Offline policy candidate only. Not reachable from HTTP or QA match results.
// All events must eventually originate from a trusted, durable server outbox.
const {START,K,PAIR_DAILY,MIN_MS,change}=require('../server/src/rating.js');
const DAY=86400000,ID=/^[A-Za-z0-9_-]{1,80}$/;
const id=x=>typeof x==='string'&&ID.test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const keys=['id','a','b','winner','reason','startedAt','endedAt','actsA','actsB','mode','source','verifiedA','verifiedB','flaggedA','flaggedB'];
function createRatingCandidate(){
 const accounts=new Map(),seen=new Map(),pairs=new Map();let lastTime=0;
 const get=actor=>accounts.get(actor)||{elo:START,games:0,wins:0,losses:0};
 function apply(e){
  if(!e||Object.getPrototypeOf(e)!==Object.prototype||Object.keys(e).length!==keys.length||!keys.every(k=>Object.hasOwn(e,k))||![e.id,e.a,e.b].every(id)||e.a===e.b||!['A','B','draw'].includes(e.winner)||typeof e.reason!=='string'||typeof e.mode!=='string'||typeof e.source!=='string'||![e.startedAt,e.endedAt,e.actsA,e.actsB].every(int)||e.startedAt>e.endedAt||![e.verifiedA,e.verifiedB,e.flaggedA,e.flaggedB].every(x=>typeof x==='boolean'))return {ok:false,reason:'invalid-event'};
  const fingerprint=JSON.stringify(keys.map(k=>e[k])),prior=seen.get(e.id);
  if(prior)return prior.fingerprint===fingerprint?{...prior.result,duplicate:true}:{ok:false,reason:'event-conflict'};
  if(e.endedAt<lastTime)return {ok:false,reason:'out-of-order'};
  lastTime=e.endedAt;
  const finish=result=>{seen.set(e.id,{fingerprint,result});return {...result};};
  const reject=reason=>finish({ok:false,reason});
  if(e.source!=='authoritative'||e.mode!=='ranked'||!e.verifiedA||!e.verifiedB||e.flaggedA||e.flaggedB)return reject('ineligible');
  // Preserve legacy decisive-only Elo, minimum time and activity policy.
  // Friend invitations, QA, and tournament events must never be tagged ranked.
  if(e.winner==='draw'||!['played','forfeit','timeouts'].includes(e.reason)||e.endedAt-e.startedAt<MIN_MS)return reject('not-rated');
  const winnerActs=e.winner==='A'?e.actsA:e.actsB,loserActs=e.winner==='A'?e.actsB:e.actsA;
  if(winnerActs<1||(e.reason!=='timeouts'&&loserActs<1))return reject('not-played');
  const pair=JSON.stringify([e.a,e.b].sort());
  const recent=(pairs.get(pair)||[]).filter(t=>t>e.endedAt-DAY);
  if(recent.length>=PAIR_DAILY)return reject('pair-limit');
  const a=get(e.a),b=get(e.b),d=change(a.elo,b.elo,e.winner==='A',K).a;
  const next=(x,delta,win)=>({elo:x.elo+delta,games:x.games+1,wins:x.wins+Number(win),losses:x.losses+Number(!win)});
  accounts.set(e.a,next(a,d,e.winner==='A'));accounts.set(e.b,next(b,-d,e.winner==='B'));pairs.set(pair,[...recent,e.endedAt]);
  return finish({ok:true,deltaA:d,deltaB:-d,eloA:a.elo+d,eloB:b.elo-d});
 }
 return Object.freeze({apply,view:actor=>({...get(actor)})});
}
module.exports={createRatingCandidate};
