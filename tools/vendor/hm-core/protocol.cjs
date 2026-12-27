'use strict';
// Server-side protocol. Client input is only a small JSON command, never a battle snapshot.
const {publicEffects}=require('../../hm-authoritative-effects.cjs');
const PROTOCOL=1,MAX_BYTES=2048,MAX_RECEIPTS=256;
const ID=/^[A-Za-z0-9_-]{1,80}$/;
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const id=v=>typeof v==='string'&&ID.test(v);
const spellTargets=Object.freeze({fire:['cell'],square:['cell'],transmute:['cell'],pierce:['cell'],temper:['cell'],chaos:['cell'],tide:['from','to'],lightning:[],heal:[],strike:[],mirror:[],sacrifice:[],fury:[]});
const keys=(o,allowed)=>Object.keys(o).every(k=>allowed.includes(k));
const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.getPrototypeOf(o)===Object.prototype;
function decode(raw,tactical=false){
  if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>MAX_BYTES)return null;
  let x;try{x=JSON.parse(raw);}catch{return null;}
  if(!plain(x)||x.v!==PROTOCOL||!id(x.matchId)||!id(x.requestId)||!integer(x.revision,0,Number.MAX_SAFE_INTEGER))return null;
  const common=['v','matchId','requestId','revision','kind'];
  let payload={};
  if(x.kind==='swap'){
    if(!keys(x,[...common,'a','b'])||!integer(x.a,0,35)||!integer(x.b,0,35))return null;
    payload={a:x.a,b:x.b};
  }else if(x.kind==='cast'){
    if(typeof x.spell!=='string'||!Object.hasOwn(spellTargets,x.spell))return null;
    const targets=spellTargets[x.spell];
    if(!keys(x,[...common,'spell',...targets]))return null;
    payload={spell:x.spell};
    if(targets.includes('cell')){if(!integer(x.cell,0,35))return null;payload.cell=x.cell;}
    if(targets.includes('from')&&(x.from!==undefined||x.to!==undefined)){if(!integer(x.from,0,2)||!integer(x.to,0,2)||x.from===x.to)return null;payload.from=x.from;payload.to=x.to;}
  }else if(x.kind==='faction'){
    if(tactical){
      if(!keys(x,[...common,'cell','dir','cells']))return null;
      if(x.cells!==undefined){
        if(x.cell!==undefined||x.dir!==undefined||!Array.isArray(x.cells)||x.cells.length<1||x.cells.length>2||x.cells.some(i=>!integer(i,0,35))||new Set(x.cells).size!==x.cells.length)return null;
        payload.cells=[...x.cells].sort((a,b)=>a-b);
      }else if(x.cell!==undefined||x.dir!==undefined){
        if(!integer(x.cell,0,29)||x.cell%6===5||![-1,1].includes(x.dir))return null;
        payload.cell=x.cell;payload.dir=x.dir;
      }
    }else{
      if(!keys(x,[...common,'cell'])||x.cell!==undefined&&!integer(x.cell,0,35))return null;
      if(x.cell!==undefined)payload.cell=x.cell;
    }
  }else if(x.kind==='item'){
    if(!keys(x,[...common,'key'])||typeof x.key!=='string'||! /^[a-z]{1,24}(?:[@:]([1-9]|10))?$/.test(x.key))return null;
    payload.key=x.key;
  }else return null;
  return {v:PROTOCOL,matchId:x.matchId,requestId:x.requestId,revision:x.revision,kind:x.kind,payload};
}
const statKeys=['health','power','defense','initiative','block','ricochet','fury','cunning','venom','leech','leechPower'];
const scalar=(v)=>Number.isFinite(v)?v:0;
function safeNumbers(o,allowed){return Object.fromEntries(allowed.filter(k=>Number.isFinite(o?.[k])).map(k=>[k,o[k]]));}
function viewFighter(f,own,tactical=false){
  const r={hp:scalar(f.hp),max:scalar(f.max),level:scalar(f.level),tier:scalar(f.tier),charge:scalar(f.charge),ward:scalar(f.ward),magic:!!f.magic,haste:!!f.haste,
    stats:safeNumbers(f.stats,statKeys),counts:safeNumbers(f.counts,['ruby','sapphire','emerald','onyx'])};
  for(const k of ['faction','monsterId','ability'])if(id(f[k]))r[k]=f[k];
  if(f.poison)r.poison=safeNumbers(f.poison,['turns','dmg']);
  if(tactical){
    if(f.poison&&Array.isArray(f.poison.layers))r.poison.layers=f.poison.layers.slice(0,3).map(x=>safeNumbers(x,['turns','dmg','firstBonus']));
    if(f.qaVow)r.vow={phase:f.qaVow.phase==='guard'?'guard':'counter',...safeNumbers(f.qaVow,['bank','cap','turns','counterMult','counterCap'])};
    r.factionUsed=!!f.qaUsed;
  }
  if(f.clone&&f.clone.hp>0)r.clone={hp:scalar(f.clone.hp),max:scalar(f.clone.max)};
  // Send visual item IDs and tiers only, never private inventory or custom metadata.
  if(typeof f.name==='string'&&/^[\p{L}\p{N} _-]{1,24}$/u.test(f.name)&&['m','f'].includes(f.gender)){r.name=f.name;r.gender=f.gender;}
  r.equipment={};
  for(const [slot,item] of Object.entries(f.gear||{})){
    const key=typeof item==='string'?item:item?.id;
    if(id(slot)&&id(key)&&slot!=='__proto__')r.equipment[slot]={id:key,tier:integer(item?.tier,1,10)?item.tier:1};
  }
  if(own&&!tactical){
    for(const key of ['magicCommitted','mirrorReady','tripleNext','doubleNext'])r[key]=!!f[key];
    r.prepUsed=Object.fromEntries(Object.keys(spellTargets).filter(k=>f.prepUsed?.[k]).map(k=>[k,true]));
  }
  if(f.elxUsed)r.elxUsed=Object.fromEntries(Object.entries(f.elxUsed).filter(([,used])=>used===true));
  if(own&&f.itemsUsed){
    r.itemsUsed=Object.keys(f.itemsUsed).filter(k=>f.itemsUsed[k]);
    r.blockedItems=Object.keys(f.bag).filter(key=>{
      if(!f.bag[key])return false;
      const [kind,tier]=key.split(/[:@]/);
      if(!key.includes(':')){
        if(f.itemsUsed[kind])return true;
        switch(kind){
          case 'scroll':return !!f.haste;
          case 'scrollvenom':return !!f.scrollVenom;
          case 'scrollregen':return !!f.scrollRegen;
          case 'storm':return !!f.magic;
          case 'potion':return f.hp>=f.max;
          case 'luck':return !!f.luck;
          case 'elixir':return f.buffs.some(b=>b.kind==='power');
          default:return false;
        }
      }
      if(f.itemsUsed['elx:'+kind]||f.elxCds[kind]>0)return true;
      if(kind==='health')return f.hp>=f.max;
      if(kind==='endure')return !!f.endure;
      if(kind==='swap'){
        const values=['sapphire','ruby','emerald'].map(k=>f.counts[k]);
        return Math.max(...values)-Math.min(...values)<2;
      }
      const active=f.elx[kind];
      return active?.left>0&&(active.tier>Number(tier)||(active.tier===Number(tier)&&['power','venom','leech'].includes(kind)));
    });
  }
  if(own){r.bag=Object.fromEntries(Object.entries(f.bag||{}).filter(([k,v])=>/^[a-z]{1,24}(?:[@:]([1-9]|10))?$/.test(k)&&integer(v,0,Number.MAX_SAFE_INTEGER)));r.cooldowns=safeNumbers(f.elxCds,['health','stones','swap']);r.spells=Array.isArray(f.spells)?f.spells.filter(k=>Object.hasOwn(spellTargets,k)):null;}
  r.elixirs=Object.fromEntries(Object.entries(f.elx||{}).filter(([k,v])=>/^[a-z]{1,24}$/.test(k)&&v&&v.left>0).map(([k,v])=>[k,safeNumbers(v,['tier','left'])]));
  return r;
}
// Canonical JSON representation at the persistence boundary. Sparse rune slots
// become null, undefined object fields disappear; nonfinite numbers are errors.
function canonicalState(s){
  return JSON.parse(JSON.stringify(s,(_k,v)=>{
    if(typeof v==='number'&&!Number.isFinite(v))throw new TypeError('Nonfinite battle state');
    return v;
  }));
}
function createProtocol(rules){
  if(!rules||typeof rules.ruleId!=='string')throw new TypeError('Rules required');
  const tactical=/^hm-tactical-offline-(flat|progress)-1$/.test(rules.ruleId);
  const sideOf=(record,actor)=>typeof actor==='string'?(actor===record.players.left?'left':actor===record.players.right?'right':null):null;
  function createMatch({matchId,leftId,rightId,state}={}){
    if(!id(matchId)||!id(leftId)||!id(rightId)||leftId===rightId||state?.ruleId!==rules.ruleId||state?.revision!==0)throw new TypeError('Invalid match');
    return {matchId,players:{left:leftId,right:rightId},state:canonicalState(state),receipts:[]};
  }
  function view(record,actor){
    const side=sideOf(record,actor);if(!side||record.state?.ruleId!==rules.ruleId)return null;
    const s=record.state,hidden=new Set(side==='left'?s.veiled||[]:[]);
    return {v:PROTOCOL,matchId:record.matchId,ruleId:s.ruleId,you:side,revision:s.revision,turn:s.turn,
      moves:integer(s.moves,0,Number.MAX_SAFE_INTEGER)?s.moves:null,
      board:{typ:s.board.typ.map((v,i)=>hidden.has(i)?null:v),val:s.board.val.map((v,i)=>hidden.has(i)?null:v),...(tactical?{runes:s.board.typ.map((_,i)=>{const r=s.board.runes?.[i];return !r||hidden.has(i)?null:{owner:r.owner,...safeNumbers(r,['amount','turns','resonanceTotal'])};})}:{})},veiled:[...hidden],
      lockCol:side==='left'?s.lockCol??null:null,deadlineMs:s.clock?.deadlineMs??null,
      fighters:{left:viewFighter(s.fighters.left,side==='left',tactical),right:viewFighter(s.fighters.right,side==='right',tactical)},
      result:s.result?{winner:s.result.winner,reason:s.result.reason}:null,
      ...(record.effects?.revision===s.revision?{effects:record.effects}:{}),
      streaks:s.streaks?{left:safeNumbers(s.streaks.left,['invalid','skips']),right:safeNumbers(s.streaks.right,['invalid','skips'])}:null};
  }
  function apply(record,actor,raw,nowMs){
    const fail=reason=>({ok:false,reason,record});
    const side=sideOf(record,actor);if(!side)return fail('not-participant');
    if(record.state?.ruleId!==rules.ruleId)return fail('wrong-rule');
    const cmd=decode(raw,tactical);if(!cmd)return fail('invalid-command');
    if(cmd.matchId!==record.matchId)return fail('wrong-match');
    if(tactical&&cmd.kind==='cast'&&cmd.payload.spell==='tide'&&('from' in cmd.payload||'to' in cmd.payload))return fail('invalid-command');
    if(tactical&&cmd.kind==='faction'){
      const f=record.state.fighters[side].faction,p=cmd.payload;
      if(f==='dwarf'?!p.cells:f==='elf'?p.cell===undefined:Object.keys(p).length!==0)return fail('invalid-target-shape');
    }
    const fingerprint=JSON.stringify(cmd);
    const receipt=record.receipts.find(r=>r.side===side&&r.id===cmd.requestId);
    if(receipt){
      if(receipt.fingerprint!==fingerprint)return fail('request-id-conflict');
      return {ok:true,duplicate:true,committedRevision:receipt.revision,record,view:view(record,actor)};
    }
    if(cmd.revision!==record.state.revision)return fail('stale-revision');
    const method={swap:'swap',cast:'cast',faction:'factionAbility',item:'useItem'}[cmd.kind];
    const r=rules[method](record.state,{...cmd.payload,side,revision:cmd.revision},nowMs);
    if(!r.ok)return fail(r.reason);
    const next={...record,state:canonicalState(r.state),effects:publicEffects(record.state,r.state,r.events),receipts:[...record.receipts,{side,id:cmd.requestId,fingerprint,revision:r.state.revision}].slice(-MAX_RECEIPTS)};
    // Raw events remain on server; only the bounded public descriptors are persisted.
    return {ok:true,duplicate:false,expectedRevision:record.state.revision,committedRevision:r.state.revision,record:next,view:view(next,actor)};
  }
  function expire(record,expectedRevision,nowMs){
    const r=rules.expireTurn(record.state,{side:record.state.turn,revision:expectedRevision},nowMs);
    if(!r.ok)return {ok:false,reason:r.reason,record};
    return {ok:true,expectedRevision,committedRevision:r.state.revision,record:{...record,state:canonicalState(r.state),effects:publicEffects(record.state,r.state,r.events)}};
  }
  return Object.freeze({createMatch,view,apply,expire});
}
module.exports=Object.freeze({PROTOCOL,MAX_BYTES,MAX_RECEIPTS,decode,createProtocol});

