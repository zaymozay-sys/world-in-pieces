'use strict';
// QA-only candidate mechanics, not imported by the game.
function applyBanner(f,mode,turns){
 const [pct,qaHits]=mode==='banner-one'?[100,1]:mode==='banner-two'?[75,2]:[];
 if(!qaHits)throw Error('invalid banner mode');
 f.buffs=f.buffs.filter(b=>b.kind!=='banner');
 f.buffs.push({kind:'banner',pct,turns,qaHits});
}
function consumeBanner(f){
 for(const b of f.buffs)if(b.kind==='banner'&&Number.isInteger(b.qaHits))b.qaHits--;
 f.buffs=f.buffs.filter(b=>b.kind!=='banner'||b.qaHits===undefined||b.qaHits>0);
}
function venomSchedule(base,mode){
 if(!Number.isSafeInteger(base)||base<1)throw Error('invalid venom damage');
 const n=mode==='venom-fast'?2:mode==='venom-slow'?4:0;
 if(!n)throw Error('invalid venom mode');
 const total=3*base;
 return Array.from({length:n},(_,i)=>Math.ceil(total*(i+1)/n)-Math.ceil(total*i/n));
}
function applyVenom(combat,target,base,mode){
 const [first,...qaTicks]=venomSchedule(base,mode);
 const p=combat.addVenomLayer(target,first,qaTicks.length+1);
 p.layers[p.layers.length-1].qaTicks=qaTicks;
 return p;
}
function advanceVenom(p){
 if(!p?.layers)return;
 for(const l of p.layers)if(l.qaTicks){
   if(l.qaTicks.length!==l.turns)throw Error('venom schedule mismatch');
   l.dmg=l.qaTicks.shift();
 }
 p.dmg=p.layers.reduce((sum,l)=>sum+l.dmg,0);
}
module.exports={applyBanner,consumeBanner,venomSchedule,applyVenom,advanceVenom};
