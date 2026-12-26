'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm');
const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../js/game.js'),'utf8');
const Engine=require('../js/engine'),Combat=require('../js/combat');
const block=name=>source.match(new RegExp('async function '+name+'\\([\\s\\S]*?\\n}'))[0];
const noop=()=>{},names=['sapphire','ruby','emerald','onyx'];
const createTile=tile=>({...tile,el:{classList:{add:noop},remove:noop}});
const grid=Array.from({length:6},(_,r)=>Array.from({length:6},(_,c)=>{
 const ti=(r+c)%2;
 return createTile({ti,type:names[ti],value:(r*6+c)%10===0?5:1});
}));
const player={counts:{sapphire:8,ruby:8,emerald:8,onyx:0},soloPreparation:true,prepUsed:{},buffs:[]};
const ctx={LIVE:null,qaEnabled:()=>false,grid,Engine,Combat,createTile,N:6,ONYX:3,MAGIC_TYPES:names.slice(0,3),GEM_TYPES:names,GEM_NAMES:{},
 fighters:{left:player,right:{}},typOf:()=>grid.flat().map(t=>t?.ti??-1),valOf:()=>grid.flat().map(t=>t?.value??0),
 spendMagic:()=>{for(const t of names.slice(0,3))player.counts[t]-=4;},turnStats:{},
 SND:{match:noop,transmute:noop},RULES:{timing:{}},_t:noop,_nn:noop,logEvent:noop,note:noop,clearSelection:noop,sleep:noop,
 other:()=>'right',facOn:()=>false,wispBlocks:()=>false,isTraining:()=>true,renderCounters:noop,
 sideDown:()=>false,flushTurnDamage:noop,dealDamage:()=>0,gravityDown:noop,shiftRight:noop,applyCunning:noop,
 boardFeedback:noop,logTurn:noop,renderMagic:noop,checkEnd:()=>false,isEmptyBoard:()=>true,refillBoard:noop,
 finishAction:(side,extra)=>Combat.finishAction(player,extra).extra?2:1};
const cast=vm.runInNewContext(['resolveBoard','afterSpell','castTide'].map(block).join('\n')+'\ncastTide',ctx);
(async()=>{
 assert.equal(await cast('left',{from:0,to:1}),2);
 assert.deepEqual(player.counts,{sapphire:4,ruby:44,emerald:4,onyx:0});
 grid[0][0]=createTile({ti:0,type:names[0],value:1});
 assert.equal(await cast('left',{from:0,to:1}),0);
 assert.equal(player.counts.ruby,44);
 player.prepUsed={};
 assert.equal(await cast("left",{from:0,to:1}),1);
 assert.equal(player.counts.ruby,40);
 // Only the unconverted ruby contributes; a cap-only test cannot catch this.
 for(const row of grid) row.fill(null);
 for(let c=0;c<3;c++)grid[0][c]=createTile({ti:c===1?1:0,type:names[c===1?1:0],value:c===1?2:5});
 player.prepUsed={};
 const before=player.counts.ruby;
 await cast('left',{from:0,to:1});
 assert.equal(player.counts.ruby,before-4+2);
 console.log('Tide: 104 reduced to 40, extra turn retained, second cast blocked');
})().catch(e=>{console.error(e);process.exitCode=1;});
