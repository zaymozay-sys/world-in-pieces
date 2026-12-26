'use strict';
// Public animation descriptors only, never raw engine events or RNG.
// Coordinates are suppressed completely if either snapshot contains concealed tiles.
const sides=new Set(['left','right']),spells=new Set(['fire','square','transmute','pierce','temper','chaos','tide','lightning','heal','strike','mirror','sacrifice','fury']),abilities=new Set(['banner','hammer','growth','venom','vow','resonance','wind']);
const cell=i=>Number.isInteger(i)&&i>=0&&i<36;
function moves(raw,axis){
 if(!Array.isArray(raw))return undefined;
 return raw.slice(0,36).filter(m=>m&&cell(m.from)&&cell(m.to)&&m.from!==m.to&&[0,1,2,3].includes(m.type)&&[1,3,5].includes(m.value)&&(axis==='down'?m.to%6===m.from%6&&m.to>m.from:axis==='right'?Math.floor(m.to/6)===Math.floor(m.from/6)&&m.to>m.from:Math.abs(m.from%6-m.to%6)+Math.abs(Math.floor(m.from/6)-Math.floor(m.to/6))===1)).map(({from,to,type,value})=>({from,to,type,value}));
}
function publicEffects(previous,next,events){
 const hidden=!!(previous.veiled?.length||next.veiled?.length||previous.lockCol!=null||next.lockCol!=null);
 const out=[];
 for(const e of events||[]){
  if(out.length>=32)break;
  if(!e||!sides.has(e.side))continue;
  const fx={kind:e.kind,side:e.side};
  if(e.kind==='wave'){
   if(!Number.isInteger(e.step)||e.step<1||e.step>999)continue;
   fx.step=e.step;
   if(!hidden&&Array.isArray(e.cells))fx.cells=[...new Set(e.cells.map(c=>c.index).filter(i=>Number.isInteger(i)&&i>=0&&i<36))];
   if(!hidden){for(const axis of ['down','right']){const m=moves(e[axis],axis);if(m)fx[axis]=m;}}
  }else if(e.kind==='swap'){
   if(!hidden){const m=moves(e.moves,'swap');if(m)fx.moves=m.slice(0,2);}
  }else if(e.kind==='spell'||e.kind==='spell-cancel'){if(!spells.has(e.spell))continue;fx.spell=e.spell;
   if(!hidden&&e.kind==='spell'){
    if(Array.isArray(e.cells)&&e.cells.length<=9&&e.cells.every(cell))fx.cells=[...e.cells];
    if(Array.isArray(e.changes)&&e.changes.length<=36&&e.changes.every(x=>x&&cell(x.index)&&
      (x.type===-1?x.value===0:[0,1,2,3].includes(x.type)&&[1,3,5].includes(x.value))))
     fx.changes=e.changes.map(({index,type,value})=>({index,type,value}));
   }
  }
  else if(e.kind==='item'){
   if(typeof e.key!=='string'||! /^[a-z]{1,24}(?:[@:]([1-9]|10))?$/.test(e.key))continue;
   fx.key=e.key;
   for(const k of ['heal','amount','stones','pct','venom','leech','leechPower','armor'])if(Number.isFinite(e.effect?.[k]))fx[k]=e.effect[k];
   if(e.effect?.mode==='hp')fx.mode='hp';
  }
  else if(e.kind==='faction'){if(!abilities.has(e.ability))continue;fx.ability=e.ability;if(!hidden&&['resonance','wind'].includes(e.ability)&&Array.isArray(e.cells)&&new Set(e.cells).size===e.cells.length&&e.cells.every(cell)&&(e.ability==='resonance'?e.cells.length>=1&&e.cells.length<=2:e.cells.length===4&&[-1,1].includes(e.dir))){fx.cells=[...e.cells];if(e.ability==='wind')fx.dir=e.dir;}}
  else if(e.kind==='rune-wave'){if(e.resonated===true)fx.resonated=true;if(Number.isInteger(e.triggered)&&e.triggered>0&&e.triggered<=36)fx.triggered=e.triggered;}
  else if(e.kind==='hit'){if(e.hit?.reactions?.some(r=>r.kind==='block'))fx.counter=true;if(!hidden&&Array.isArray(e.hit?.qaEffects)){const q=e.hit.qaEffects.filter(h=>['vow-guard','vow-counter'].includes(h.kind)&&Number.isSafeInteger(h.amount)&&h.amount>0).slice(0,2).map(({kind,amount})=>({kind,amount}));if(q.length)fx.vow=q;}}
  else if(!['hit','heal','poison','extra','timeout','invalid-swap','venom','rune-wave','wind-haste'].includes(e.kind))continue;
  out.push(fx);
 }
 if(next.result&&!previous.result)out.push({kind:'end'});
 return {revision:next.revision,events:out.slice(0,33)};
}
module.exports={publicEffects};
