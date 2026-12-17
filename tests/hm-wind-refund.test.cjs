'use strict';
const assert=require('node:assert/strict'),{createTacticalHM}=require('../tools/hm-tactical-offline.cjs'),{assembleCard}=require('../tools/hm-authoritative-card.cjs'),T=require('../tools/hm-tactical-rules.cjs'),E=require('../tools/vendor/hm-core/engine.cjs');
const make=faction=>assembleCard({level:51,faction,gear:{},spells:[]});
let checks=0,positive=0,capHits=0;
for(const [profile,cap] of [['progress',0],['wind4',4],['wind8',8]]){
 for(let seed=1;seed<=100;seed++){
  const r=createTacticalHM(profile),s=r.createBattle({left:make('elf'),right:make('human'),first:'left',seed:91000+seed,nowMs:1000});
  s.fighters.left.charge=15;
  const tiles=s.board.typ.map((type,i)=>type<0?null:{id:i,type,value:s.board.val[i]});
  let chosen=null,best=-1;
  for(let cell=0;cell<30;cell++)if(cell%6!==5)for(const dir of [-1,1]){
    const b=T.wind(tiles,cell,dir);if(!b)continue;
    const typ=b.map(t=>t?.type??-1),val=b.map(t=>t?.value??0),wave=E.matchWave(typ,val,3);
    const points=wave?Array.from(wave).reduce((n,v,i)=>n+(typ[i]===2?v*val[i]:0),0):0;
    if(points>best){best=points;chosen={cell,dir};}
  }
  assert.ok(chosen);
  const q=r.factionAbility(s,{side:'left',revision:0,...chosen},1001);assert.ok(q.ok,q.reason);
  const f=q.state.fighters.left;assert.ok(f.charge>=0&&f.charge<=cap);assert.equal(q.state.clock.deadlineMs,s.clock.deadlineMs);assert.ok(!q.events.some(e=>e.kind==='drops'));
  if(f.charge>0)positive++;if(cap&&f.charge===cap)capHits++;
  if(!q.state.result){const x=structuredClone(q.state);x.fighters.left.charge=15;assert.equal(r.factionAbility(x,{side:'left',revision:1,...chosen},1002).ok,false);}
  checks++;
 }
}
assert.ok(positive>0&&capHits>0);
console.log('HM_WIND_REFUND_QA '+JSON.stringify({checks,positive,capHits,oncePerTurn:true,noDrops:true,unchangedTimer:true}));
