'use strict';
// Public animation descriptors only, never raw engine events or RNG.
// Coordinates are suppressed completely if either snapshot contains concealed tiles.
const sides=new Set(['left','right']),spells=new Set(['fire','square','transmute','pierce','temper','chaos','tide','lightning','heal','strike','mirror','sacrifice','fury']),abilities=new Set(['banner','hammer','growth','venom']);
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
  }else if(e.kind==='spell'||e.kind==='spell-cancel'){if(!spells.has(e.spell))continue;fx.spell=e.spell;}
  else if(e.kind==='faction'){if(!abilities.has(e.ability))continue;fx.ability=e.ability;}
  else if(!['hit','heal','poison','extra','timeout','invalid-swap','venom'].includes(e.kind))continue;
  out.push(fx);
 }
 if(next.result&&!previous.result)out.push({kind:'end'});
 return {revision:next.revision,events:out.slice(0,33)};
}
module.exports={publicEffects};
