(function(root){
'use strict';
// Shared tactical rules. Legacy test profiles are retained for reproducible QA.
const config=Object.freeze({charge:15,vowReduce:.30,vowCap:.10,vowTurns:3,runeCount:2,runePower:.35,runeCap:.15,runeTurns:3});
const int=n=>Number.isSafeInteger(n)&&n>=0;
function armVow(state,maxHp,cfg=config){
 if(state?.phase||!int(maxHp)||maxHp<1)return null;
 return {phase:'guard',cap:Math.floor(maxHp*cfg.vowCap),bank:0,turns:cfg.vowTurns,...(cfg.vowMulti?{multi:true}:{}),...(cfg.vowCounterMult?{counterMult:cfg.vowCounterMult,counterCap:Math.floor(maxHp*cfg.vowCounterCap)}:{})};
}
// Call only on an actual ordinary hit AFTER armor/block/mirror/ricochet,
// BEFORE HP loss. Raw damage, poison and missed/blocked hits do not consume it.
function guardVow(vow,damage,cfg=config){
 if(!int(damage))throw Error('invalid damage');
 if(!vow||!(vow.phase==='guard'||(vow.multi&&vow.phase==='counter'))||!damage)return {damage,vow,prevented:0};
 const prevented=Math.min(vow.cap-(vow.multi?vow.bank:0),Math.floor(damage*cfg.vowReduce));
 if(!prevented)return {damage,vow,prevented};
 return {damage:damage-prevented,prevented,vow:{...vow,phase:'counter',bank:(vow.multi?vow.bank:0)+prevented}};
}
// Call only for a successful ordinary attack, after its multipliers.
// Combine in the SAME HP-loss event, not a separate hit.
function strikeVow(vow,damage){
 if(!int(damage))throw Error('invalid damage');
 const bonus=vow?.phase==='counter'?Math.min(vow.counterCap??Infinity,Math.floor(vow.bank*(vow.counterMult??1))):0;
 return vow?.phase==='counter'&&damage>0?{damage:damage+bonus,vow:null,bonus}:{damage,vow,bonus:0};
}
function tickVow(vow){return vow&&vow.turns>1?{...vow,turns:vow.turns-1}:null;}
// Boards hold stable stone identities, not coordinates. Refill and conversion
// create new identities; a rune must never be copied to a replacement.
function validateBoard(board){
 if(!Array.isArray(board)||board.length!==36)throw Error('expected 6x6');
 const ids=new Set();
 for(const t of board)if(t!==null){
  if(!t||!int(t.id)||!int(t.type)||t.type>3||![1,3,5].includes(t.value)||ids.has(t.id))throw Error('invalid stone');
  ids.add(t.id);
 }
}
function runeSeal(board,indices,owner,power,targetMax,cfg=config){
 validateBoard(board);
 if(!['left','right'].includes(owner)||!int(power)||!int(targetMax)||targetMax<1||!Array.isArray(indices)||indices.length<1||indices.length>cfg.runeCount||new Set(indices).size!==indices.length)return null;
 if(indices.some(i=>!int(i)||i>=36||board[i]?.type!==3||board[i]?.rune))return null;
 if(board.some(t=>t?.rune?.owner===owner))return null;
 const cap=Math.floor(targetMax*cfg.runeCap);
 const amount=Math.min(Math.max(1,Math.floor(power*cfg.runePower)),Math.floor(cap/indices.length));
 if(amount<1)return null;
 const result=board.slice();
 // Only a two-stone cast can resonate. The full cap applies once to
 // the activation, including any split-wave collection of its runes.
 const resonanceTotal=indices.length===2&&Number.isFinite(cfg.runeResonance)
   ?Math.max(2*amount,Math.min(cap,Math.floor(power*cfg.runeResonance))):0;
 for(const i of indices)result[i]={...board[i],rune:{owner,amount,turns:cfg.runeTurns,...(resonanceTotal?{resonanceTotal}:{})}};
 return result;
}
function runeWave(board,bon,side,isBlocked=()=>false){
 let bonus=0,triggered=0,defused=0;
 const resonance=[];
 const next=board.slice();
 for(let i=0;i<36;i++)if(bon[i]&&board[i]?.rune){
   const t=board[i];
   if(t.rune.owner===side&&!isBlocked(t,i)){bonus+=t.rune.amount;triggered++;resonance.push(t.rune.resonanceTotal||0);}
   else defused++;
   next[i]={id:t.id,type:t.type,value:t.value};
 }
 const resonated=triggered===2&&resonance[0]>0&&resonance[0]===resonance[1];
 const resonanceBonus=resonated?Math.max(0,resonance[0]-bonus):0;
 return {board:next,bonus:bonus+resonanceBonus,triggered,defused,resonated,resonanceBonus};
}
function tickRunes(board,owner){return board.map(t=>{if(t?.rune?.owner!==owner)return t;if(t.rune.turns>1)return {...t,rune:{...t.rune,turns:t.rune.turns-1}};return {id:t.id,type:t.type,value:t.value};});}
function compact(board,engine,axis){
 const b=board.slice(),typ=b.map(t=>t?.type??-1);
 for(const [from,to] of engine.compactMoves(typ,axis)){b[to]=b[from];b[from]=null;}
 return b;
}
// Wind: exact permutation, no stone creation, no conversion. Lock/veil are
// supplied by the caller; reject invisible, locked and empty cells.
function wind(board,topLeft,dir,blocked=new Set()){
 validateBoard(board);
 if(!int(topLeft)||topLeft>=36||topLeft%6===5||topLeft>=30||![-1,1].includes(dir))return null;
 const cells=[topLeft,topLeft+1,topLeft+7,topLeft+6];
 if(cells.some(i=>!board[i]||blocked.has(i)))return null;
 const next=board.slice();
 for(let k=0;k<4;k++)next[cells[(k+dir+4)%4]]=board[cells[k]];
 if(cells.every(i=>next[i].type===board[i].type&&next[i].value===board[i].value&&!next[i].rune&&!board[i].rune))return null;
 return next;
}
const windPolicy=Object.freeze({usesPerFullTurn:1,consumesTurn:false,grantMana:true,grantFactionCharge:false,grantConsumables:false,grantExtraTurn:false});
// Opt-in alternative to the flat candidate. Preserve all resource gates.
const flat=Object.freeze({...config,vowReduce:.6,vowCap:.2,vowCounterMult:2,vowCounterCap:.30,vowMulti:true,runePower:1,runeCap:.35,runeResonance:4,windHaste:true,windMinBonus:2});
const round=n=>Math.round(n*1000)/1000;
function progression(level,enabled=false){
 if(!Number.isSafeInteger(level)||level<1||level>100)throw RangeError('level must be 1..100');
 if(!enabled)return flat;
 const tier=Math.floor((level-1)/10),p=tier/9;
 return Object.freeze({...flat,vowCounterMult:round(1.5+.5*p),vowCounterCap:round(.25+.05*p),runeResonance:round(3+p),windMinBonus:tier<5?3:2});
}
// Selected solo profile: color progression and five-turn Vow from the
// completed paired duration study. Legacy network protocol is not negotiated here.
const releaseConfig=level=>Object.freeze({...progression(level,true),vowTurns:5});
const offlineEnabled=({main,pet,live,tutorial})=>!!main&&!pet&&!live&&!tutorial;
const api={config,flat,progression,releaseConfig,offlineEnabled,armVow,guardVow,strikeVow,tickVow,runeSeal,runeWave,tickRunes,compact,wind,windPolicy,validateBoard};

if(typeof module==='object'&&module.exports)module.exports=api;else root.TacticalQA=api;
})(globalThis);
