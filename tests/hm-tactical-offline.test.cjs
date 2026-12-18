'use strict';
const assert=require('node:assert/strict'),{createTacticalHM}=require('../tools/hm-tactical-offline.cjs'),{assembleCard,nativeCombat:N}=require('../tools/hm-authoritative-card.cjs');
const T=require('../tools/hm-tactical-rules.cjs'),E=require('../tools/vendor/hm-core/engine.cjs');
let checks=0;
for(const profile of ['flat','progress'])for(let level=1;level<=100;level++)for(const faction of ['human','dwarf','elf','lizard']){
 const r=createTacticalHM(profile),card=f=>assembleCard({level,faction:f,gear:{},spells:[]});
 const s=r.createBattle({left:card(faction),right:card('human'),first:'left',seed:9000+level,nowMs:1000});s.fighters.left.charge=15;
 const b={side:'left',revision:0},before=JSON.stringify(s);
 let cmd=b;
 if(faction==='dwarf'){const cells=s.board.typ.flatMap((t,i)=>t===3?[i]:[]).slice(0,2);if(!cells.length)continue;cmd={...b,cells};}
 if(faction==='elf'){const v=s.board.typ.map((type,i)=>type<0?null:{id:i,type,value:s.board.val[i]});let cell=-1;for(let i=0;i<30;i++)if(i%6!==5&&T.wind(v,i,1)){cell=i;break;}assert.ok(cell>=0);cmd={...b,cell,dir:1};}
 const out=r.factionAbility(s,cmd,1001);assert.ok(out.ok,out.reason);assert.equal(JSON.stringify(s),before);assert.equal(JSON.stringify(r.factionAbility(s,cmd,1001)),JSON.stringify(out));
 const n=out.state;assert.equal(n.revision,1);assert.equal(n.fighters.left.charge,0);assert.equal(n.turn,'left');assert.equal(n.clock.deadlineMs,s.clock.deadlineMs);
 assert.equal(JSON.stringify(structuredClone(n)),JSON.stringify(n));assert.ok(n.board.runes.every((m,i)=>!m||n.board.typ[i]===3));
 if(faction==='human'){assert.equal(n.fighters.left.qaVow.cap,Math.floor(n.fighters.left.max*.2));assert.equal(n.fighters.left.qaVow.counterMult,profile==='flat'?2:Math.round((1.5+.5*Math.floor((level-1)/10)/9)*1000)/1000);}
 if(faction==='dwarf')assert.equal(n.board.runes.filter(Boolean).length,cmd.cells.length);
 if(faction==='elf')assert.ok(n.fighters.left.qaUsed);
 if(faction==='lizard'){const target=structuredClone(s.fighters.right);N.masteryVenom(target,N.power(s.fighters.left),s.fighters.left.dmg,N.factionMastery(level));assert.equal(JSON.stringify(n.fighters.right.poison),JSON.stringify(target.poison));}
 if(faction!=='lizard'&&!n.result){const x=structuredClone(n);x.fighters.left.charge=15;assert.equal(r.factionAbility(x,{...cmd,revision:1},1002).ok,false);}
 if(!n.result){const moves=r.legalMoves(n);assert.ok(moves.length);const moved=r.swap(n,{side:'left',revision:1,...moves[0]},1002);assert.ok(moved.ok,moved.reason);assert.ok(moved.state.board.runes.every((m,i)=>!m||moved.state.board.typ[i]===3));}
 checks++;
}
assert.equal(checks,800);
console.log('HM_TACTICAL_OFFLINE_QA '+JSON.stringify({checks,levels:100,profiles:2,legacyPoison:true,deterministic:true,freeTimer:true,public:false}));
