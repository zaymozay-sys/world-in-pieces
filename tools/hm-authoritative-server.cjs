'use strict';
// Server contract only, injected HM rules required; no default PSR engine.
// Actor comes from trusted authentication outside this module.
const {assembleCard}=require('./hm-authoritative-card.cjs');
const ID=/^[A-Za-z0-9_-]{1,80}$/;
const valid=x=>typeof x==='string'&&ID.test(x);
function createServerAdapter({rules,protocol,loadProfile,tacticalQA=false}={}){
 const tactical=tacticalQA===true&&/^hm-tactical-offline-(flat|progress|release)-1$/.test(rules?.ruleId||'');
 if(!rules||!valid(rules.ruleId)||!(rules.ruleId.startsWith('hm-authoritative-qa-')||tactical)||!protocol||typeof loadProfile!=='function')throw Error('HM QA rules required');
 const clone=x=>JSON.parse(JSON.stringify(x));
 async function create({matchId,leftId,rightId,seed,nowMs}){
  if(![matchId,leftId,rightId].every(valid)||leftId===rightId)throw Error('Invalid match');
  const [a,b]=await Promise.all([loadProfile(leftId),loadProfile(rightId)]);
  const fighter=p=>({...assembleCard(p),...(rules.arenaItems?p.inventory:{})});
  const state=rules.createBattle({left:fighter(a),right:fighter(b),seed,nowMs});
  return protocol.createMatch({matchId,leftId,rightId,state});
 }
 function view(record,actor){
  if(!record||record.state?.ruleId!==rules.ruleId||![record.players.left,record.players.right].includes(actor))return null;
  const v=protocol.view(record,actor);return v?clone({...v,v:2}):null;
 }
 function apply(record,actor,raw,nowMs){
  const fail=reason=>({ok:false,reason,record});
  if(!view(record,actor))return fail('not-participant');
  if(typeof raw!=='string'||Buffer.byteLength(raw)>2048)return fail('invalid-command');
  let cmd;try{cmd=JSON.parse(raw);}catch{return fail('invalid-command');}
  if(!cmd||Object.getPrototypeOf(cmd)!==Object.prototype||typeof cmd.kind!=='string'||cmd.v!==2||cmd.matchId!==record.matchId||!valid(cmd.requestId)||!Number.isSafeInteger(cmd.revision)||cmd.revision<0)return fail('invalid-command');
  const fields={swap:['a','b'],cast:['spell','cell','from','to'],faction:tactical?['cell','dir','cells']:['cell'],item:['key']};
  const allowed=Object.hasOwn(fields,cmd.kind)?fields[cmd.kind]:null;
  if(!Array.isArray(allowed)||Object.keys(cmd).some(k=>!['v','matchId','requestId','revision','kind',...allowed].includes(k)))return fail('invalid-command');
  // Protocol v1 decoder from shared core is an injected QA dependency;
  // the client contract stays v2. HM-specific battle implementation pending.
  const out=protocol.apply(record,actor,JSON.stringify({...cmd,v:1}),nowMs);
  return {...out,receipt:{ok:out.ok,matchId:record.matchId,requestId:cmd.requestId,...(out.ok?{committedRevision:out.committedRevision}:{reason:out.reason})},...(out.ok?{view:view(out.record,actor)}:{})};
 }
 return Object.freeze({create,view,apply,expire:(record,now)=>protocol.expire(record,record.state.revision,now)});
}
module.exports={createServerAdapter};
