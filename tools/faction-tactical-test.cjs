'use strict';
const assert=require('node:assert/strict');
const E=require('../js/engine.js');
const R=require('./faction-tactical-rules.cjs');
const make=(typ,val)=>typ.map((type,id)=>type<0?null:{id,type,value:val[id]});
const types=b=>b.map(t=>t?.type??-1),values=b=>b.map(t=>t?.value??0);
const ids=b=>b.filter(Boolean).map(t=>t.id).sort((a,b)=>a-b);
const copy=b=>JSON.stringify(b);
let vowCases=0;
for(const hp of [1,10,50,100,500,1000,5000])for(let d=0;d<=hp*2;d++){
 let v=R.armVow(null,hp);
 const g=R.guardVow(v,d);
 assert.equal(g.damage+g.prevented,d);
 assert.ok(g.prevented<=Math.floor(hp*.1)&&g.prevented<=Math.floor(d*.3));
 assert.equal(R.armVow(v,hp),null);
 const c=R.strikeVow(g.vow,12);
 assert.equal(c.damage,12+g.prevented);
 if(g.prevented){assert.equal(c.vow,null);assert.equal(R.guardVow(g.vow,d).prevented,0);assert.equal(R.strikeVow(g.vow,0).vow,g.vow);}
 vowCases++;
}
assert.equal(R.tickVow(R.tickVow(R.tickVow(R.armVow(null,100)))),null);
const b=make(Array.from({length:36},(_,i)=>i%4),Array(36).fill(3));
const original=copy(b);
assert.equal(R.runeSeal(b,[3,3],'left',100,100),null);
assert.equal(R.runeSeal(b,[2],'left',100,100),null);
let sealed=R.runeSeal(b,[3,7],'left',100,100);
assert.equal(copy(b),original);
assert.equal(R.runeSeal(sealed,[11],'left',100,100),null);
assert.ok(sealed[3].rune.amount+sealed[7].rune.amount<=15);
let wave=Array(36).fill(0);wave[3]=10;wave[7]=1;
let hit=R.runeWave(sealed,wave,'left');assert.equal(hit.triggered,2);assert.equal(hit.bonus,14);assert.equal(R.runeWave(hit.board,wave,'left').bonus,0);
let enemy=R.runeWave(sealed,wave,'right');assert.equal(enemy.defused,2);assert.equal(enemy.bonus,0);
assert.equal(R.runeWave(sealed,wave,'left',()=>true).bonus,0);
assert.equal(R.tickRunes(R.tickRunes(R.tickRunes(sealed,'left'),'left'),'left')[3].rune,undefined);
let sparse=sealed.slice();sparse[9]=null;sparse[15]=null;sparse[21]=null;sparse[27]=null;sparse[33]=null;
const moved=R.compact(R.compact(sparse,E,'down'),E,'right');
assert.equal(moved.find(t=>t?.id===3).rune.owner,'left');
assert.equal(moved.find(t=>t?.id===7).rune.owner,'left');
assert.deepEqual(ids(moved),ids(sparse));
assert.equal(R.wind(b,5,1),null);assert.equal(R.wind(b,30,-1),null);assert.equal(R.wind(b,0,1,new Set([6])),null);
const rot=R.wind(sealed,2,1);assert.ok(rot);assert.deepEqual(ids(rot),ids(sealed));assert.deepEqual(R.wind(rot,2,-1),sealed);
assert.equal(copy(b),original);
// Compare legal clockwise/counterclockwise rotations on real stable boards.
let state=0x20261216;
const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
const n=Number(process.argv[2]||10000);
assert.ok(Number.isInteger(n)&&n>0);
let legal=0,withMatch=0,hasMatch=0,hasExtra=0,hasFive=0,hasDamage=0,deadAfter=0,runeBoards=0,runeImmediate=0,runeNoObsidian=0;
let bestMana=0,bestDamage=0;
for(let k=0;k<n;k++){
 const t=Array(36).fill(-1),v=Array(36).fill(0);
 E.fillEmpty(t,v,rand,{x5:.08,x3:.25});
 assert.equal(E.bonusMap(t),null);assert.ok(E.hasMoves(t));
 const board=make(t,v);let bm=0,bd=0,match=false,extra=false,five=false,damage=false;
 const onyx=board.filter(x=>x.type===3);
 if(onyx.length){
   runeBoards++;
   const moves=E.legalMoves(t.slice());
   const candidates=new Set();
   for(const {a,b} of moves){
    const tt=t.slice(),vv=v.slice(),ii=board.slice();
    [tt[a],tt[b]]=[tt[b],tt[a]];[vv[a],vv[b]]=[vv[b],vv[a]];[ii[a],ii[b]]=[ii[b],ii[a]];
    const bon=E.matchWave(tt,vv,3);
    if(bon)for(let i=0;i<36;i++)if(bon[i]&&ii[i].type===3)candidates.add(ii[i].id);
   }
   if(candidates.size)runeImmediate++;
 }else runeNoObsidian++;
 for(let r=0;r<5;r++)for(let c=0;c<5;c++)for(const dir of [-1,1]){
   const w=R.wind(board,r*6+c,dir);if(!w)continue;
   legal++;
   assert.deepEqual(ids(w),ids(board));
   const tt=types(w),vv=values(w),g=[0,0,0,0];
   if(E.bonusMap(tt)){withMatch++;match=true;}
   E.resolve(tt,vv,g,3,(_t,_v,bon)=>{if(bon.some(x=>x>=3))five=true;});
   bm=Math.max(bm,g[0]+g[1]+g[2]);bd=Math.max(bd,g[3]);
   extra||=!!g.extra;damage||=g[3]>0;
   if(!E.hasMoves(tt))deadAfter++;
 }
 bestMana+=bm;bestDamage+=bd;
 hasMatch+=+match;hasExtra+=+extra;hasFive+=+five;hasDamage+=+damage;
}
console.log(JSON.stringify({boards:n,vowCases,legalRotations:legal,rotationsWithMatch:withMatch,boardsWithMatch:hasMatch,boardsWithPotentialExtra:hasExtra,boardsWithFive:hasFive,boardsWithDamage:hasDamage,rotationsRequiringRefill:deadAfter,meanBestMana:bestMana/n,meanBestObsidian:bestDamage/n,runeBoards,runeImmediate,runeNoObsidian,policy:R.windPolicy},null,2));
