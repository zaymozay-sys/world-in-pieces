'use strict';
// Isolated transport-neutral candidate, NOT connected to the existing Live WS.
// Explicit server snapshot replaces local prediction. Rules belong to HM,
// never to the PSR equal-arena model.
const AuthoritativeLiveQA=(()=>{
 const ID=/^[A-Za-z0-9_-]{1,80}$/;
 const validId=x=>typeof x==='string'&&ID.test(x);
 const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
 const side=x=>x==='left'||x==='right';
 const other=x=>x==='left'?'right':'left';
 const clone=x=>JSON.parse(JSON.stringify(x));
 const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 const types=['swap','cast','faction','item'];
 function create({matchId,ruleId,you,newRequestId}={}){
  if(!validId(matchId)||!validId(ruleId)||!side(you)||typeof newRequestId!=='function')throw Error('Invalid binding');
  const tactical=/^hm-tactical-offline-(flat|progress)-1$/.test(ruleId);
  let state=null,pending=null,minRevision=0;
  function receive(v){
   if(!object(v)||v.v!==2||v.matchId!==matchId||v.ruleId!==ruleId||v.you!==you||!int(v.revision,0,Number.MAX_SAFE_INTEGER)||!side(v.turn)||!object(v.board)||!Array.isArray(v.board.typ)||!Array.isArray(v.board.val)||v.board.typ.length!==36||v.board.val.length!==36)return {ok:false,reason:'invalid-view'};
   // HM may conceal enemy cells. Do not infer the hidden value.
   if(!v.board.typ.every((t,i)=>t===null?v.board.val[i]===null:int(t,-1,3)&&(t===-1?v.board.val[i]===0:[1,3,5].includes(v.board.val[i]))))return {ok:false,reason:'invalid-board'};
   if(!['left','right'].every(s=>object(v.fighters?.[s])&&Number.isFinite(v.fighters[s].hp)&&Number.isFinite(v.fighters[s].max)&&v.fighters[s].max>0&&v.fighters[s].hp>=0&&v.fighters[s].hp<=v.fighters[s].max))return {ok:false,reason:'invalid-fighters'};
   if(tactical){
    if(!Array.isArray(v.board.runes)||v.board.runes.length!==36||v.board.runes.some((r,i)=>r!==null&&(!object(r)||v.board.typ[i]!==3||!side(r.owner)||!int(r.amount,1,Number.MAX_SAFE_INTEGER)||!int(r.turns,1,3)||Object.keys(r).some(k=>!['owner','amount','turns','resonanceTotal'].includes(k))||(r.resonanceTotal!==undefined&&!int(r.resonanceTotal,0,Number.MAX_SAFE_INTEGER)))))return {ok:false,reason:'invalid-runes'};
    for(const f of Object.values(v.fighters)){
     if(typeof f.factionUsed!=='boolean')return {ok:false,reason:'invalid-fighters'};
     if(f.vow&&(!object(f.vow)||!['guard','counter'].includes(f.vow.phase)||!int(f.vow.bank,0,Number.MAX_SAFE_INTEGER)||!int(f.vow.cap,f.vow.bank,Number.MAX_SAFE_INTEGER)||!int(f.vow.turns,1,3)))return {ok:false,reason:'invalid-vow'};
    }
   }
   if(v.result!=null&&(!object(v.result)||![you,other(you),'draw'].includes(v.result.winner)))return {ok:false,reason:'invalid-result'};
   if(v.effects!==undefined){
    const e=v.effects;if(!object(e)||e.revision!==v.revision||!Array.isArray(e.events)||e.events.length>33||e.events.some(x=>!object(x)||!['item','wave','swap','spell','spell-cancel','faction','hit','heal','poison','extra','timeout','invalid-swap','venom','end','rune-wave','wind-haste'].includes(x.kind)||(x.kind==='item'&&(typeof x.key!=='string'||! /^[a-z]{1,24}(?:[@:]([1-9]|10))?$/.test(x.key)))||(x.kind!=='end'&&!side(x.side))||(x.cells!==undefined&&(!Array.isArray(x.cells)||x.cells.length>36||x.cells.some(i=>!int(i,0,35))))))return {ok:false,reason:'invalid-effects'};
   }
   if(v.effects?.events.some(e=>['moves','down','right'].some(k=>e[k]!==undefined&&(!Array.isArray(e[k])||e[k].length>(k==='moves'?2:36)||e[k].some(m=>!object(m)||!int(m.from,0,35)||!int(m.to,0,35)||!int(m.type,0,3)||![1,3,5].includes(m.value))))))return {ok:false,reason:'invalid-motion'};
   if(state&&v.revision<state.revision)return {ok:false,reason:'stale-view'};
   const gap=!!state&&v.revision>state.revision+1;
   const initial=!state,consecutive=!!state&&v.revision===state.revision+1;
   if(initial||v.revision!==state.revision)state=clone(v);
   return {ok:true,gap,initial,animate:consecutive};
  }
  function command(kind,payload={}){
   if(!state||state.revision<minRevision||state.result||state.turn!==you||pending||!types.includes(kind)||!object(payload))return null;
   // HM-specific targets require an explicit rule descriptor. No legacy
   // "end", "result", local hash, profile snapshot or client damage allowed.
   const allowed={swap:['a','b'],cast:['spell','cell','from','to'],faction:ruleId.startsWith('hm-authoritative-qa-core')?['cell']:['cells','cell','dir'],item:['key']}[kind];
   if(Object.keys(payload).some(k=>!allowed.includes(k)))return null;
   if(kind==='swap'&&(!int(payload.a,0,35)||!int(payload.b,0,35)||Math.abs(Math.floor(payload.a/6)-Math.floor(payload.b/6))+Math.abs(payload.a%6-payload.b%6)!==1))return null;
   if(kind==='cast'&&!validId(payload.spell))return null;
   if((tactical||ruleId.startsWith('hm-authoritative-qa-core'))&&payload.spell==='tide'&&(payload.from!==undefined||payload.to!==undefined))return null;
   if(kind==='item'&&(typeof payload.key!=='string'||! /^[a-z]{1,24}(?:[@:]([1-9]|10))?$/.test(payload.key)))return null;
   if(payload.cell!==undefined&&!int(payload.cell,0,35))return null;
   if(payload.cells!==undefined&&(!Array.isArray(payload.cells)||payload.cells.length<1||payload.cells.length>2||payload.cells.some(x=>!int(x,0,35))||new Set(payload.cells).size!==payload.cells.length))return null;
   if(payload.dir!==undefined&&![-1,1].includes(payload.dir))return null;
   if(payload.from!==undefined||payload.to!==undefined){if(!int(payload.from,0,2)||!int(payload.to,0,2)||payload.from===payload.to)return null;}
   if(tactical&&kind==='faction'){
    const f=state.fighters[you].faction;
    if(f==='dwarf'?(!Array.isArray(payload.cells)||payload.cell!==undefined||payload.dir!==undefined):f==='elf'?(payload.cells!==undefined||!int(payload.cell,0,29)||payload.cell%6===5||![-1,1].includes(payload.dir)):Object.keys(payload).length!==0)return null;
    if(f==='dwarf')payload={cells:[...payload.cells].sort((a,b)=>a-b)};
   }
   const requestId=newRequestId();if(!validId(requestId))throw Error('Invalid request ID');
   pending={v:2,matchId,requestId,revision:state.revision,kind,...clone(payload)};
   return clone(pending);
  }
  function receipt(r){
   if(!pending||!object(r)||r.matchId!==matchId||r.requestId!==pending.requestId||typeof r.ok!=='boolean')return false;
   if(r.ok&&(!int(r.committedRevision,pending.revision+1,Number.MAX_SAFE_INTEGER)))return false;
   if(!r.ok&&!['stale-revision','invalid-command','wrong-turn','battle-ended','request-id-conflict','deadline-expired','invalid-cells','locked-cell','no-match','unsupported-spell','spell-not-equipped','spell-locked','lightning-committed','lightning-active','preparation-unavailable','insufficient-stones','invalid-cell','no-target','full-health','wrong-dominant-color','no-faction','invalid-tide','unchanged-layout','factions-disabled','no-faction-ability','insufficient-charge','growth-already-used','items-disabled','inventory-changed','unsupported-item','item-unavailable','already-used-this-turn','effect-unavailable','cooldown','no-imbalance','stronger-active','invalid-target-shape','invalid-runes','invalid-wind','faction-used','vow-active','wrong-rule'].includes(r.reason))return false;
   if(r.ok)minRevision=Math.max(minRevision,r.committedRevision);
   else if(r.reason==='stale-revision')minRevision=Math.max(minRevision,pending.revision+1);
   pending=null;return true;
  }
  return Object.freeze({receive,command,receipt,retry:()=>pending?clone(pending):null,view:()=>state?clone(state):null});
 }
 return Object.freeze({create});
})();
if(typeof module!=='undefined')module.exports=AuthoritativeLiveQA;
