'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(__dirname+'/../js/game.js','utf8');
const fn=name=>source.match(new RegExp('(?:async )?function '+name+'\\([\\s\\S]*?\\n}'))[0];
const noop=()=>{},no=()=>false;
let roll=0, draws=0, fills=0, empty=true, bonus=false;
const ctx={Combat:require('../js/combat'),fighters:{left:{stats:{initiative:0},buffs:[]},right:{stats:{initiative:0},lvl:1,buffs:[]}},
 host:{main:true},LIVE:null,PET:false,TUT:no,isTraining:no,isArena:no,isChallenge:no,cardFight:no,RULES:{},
 BattleRand:{next(){draws++;return roll}},logEvent:noop,_t:x=>x,renderMagic:noop,turnStats:{},attemptSwap:()=>true,
 Profile:{battleMoved:noop},moves:0,movesEl:{},resolveBoard:()=>bonus,logTurn:noop,flushTurnDamage:no,
 checkEnd:no,isEmptyBoard:()=>empty,Engine:{hasMoves:()=>!empty},typOf:noop,refillBoard:()=>{fills++},
 showFloat:noop,note:noop};
vm.createContext(ctx);
vm.runInContext(['boardInitiative','contestRefill','finishAction','takeTurn','afterSpell'].map(fn).join('\n'),ctx);
(async()=>{
 for(let i=1;i<=21;i++){
  ctx.fighters.right.lvl=i;
  assert.equal(ctx.boardInitiative().chance,[75,70,65,60,50][Math.floor((i-1)/5)]);
 }
 assert.equal(await ctx.takeTurn('right'),1);assert.equal(draws,0);
 ctx.fighters.right.lvl=10;
 for(const side of ['left','right']){
  roll=.69;assert.equal(await ctx.takeTurn(side),side==='left'?2:1);
  roll=.70;assert.equal(await ctx.afterSpell(side),side==='right'?2:1);
 }
 assert.equal(draws,4);assert.equal(fills,5);
 empty=false;assert.equal(await ctx.takeTurn('left'),1);empty=true;
 bonus=true;assert.equal(await ctx.takeTurn('left'),2);bonus=false;
 ctx.fighters.left.haste='scroll';assert.equal(await ctx.takeTurn('left'),2);
 await ctx.afterSpell('left',false);
 for(const key of ['LIVE','PET','isArena','isTraining','isChallenge','TUT','cardFight']){
  const old=ctx[key];ctx[key]=typeof old==='function'?()=>true:true;
  assert.equal(await ctx.takeTurn('right'),1);ctx[key]=old;
 }
 assert.equal(draws,4);
 console.log('HM305 initiative OK');
})().catch(e=>{console.error(e);process.exitCode=1});
