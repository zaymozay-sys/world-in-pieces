'use strict';
const assert=require('node:assert/strict');
const {rules}=require('./nation-balance.cjs');
const {card,wasmScore,jsScore,search}=require('./arena-masters.cjs');
const wasm=wasmScore(process.argv[2]),cases=[];
const left=card('elf',5,['heal','lightning'],true);
for(let seed=1;seed<=128;seed++){
 const s=rules.createBattle({left,right:left,first:'left',seed});
 const moves=rules.legalMoves(s);
 for(const move of moves){
   const args=[s.board,move,seed%4,3+seed%5,seed%3===0];
   assert.equal(wasm(...args),jsScore(...args));
   cases.push(args);
 }
 if(seed<=16)assert.deepEqual(search(s,jsScore),search(s,wasm));
}
function bench(fn){
 let sum=0;
 const t=performance.now();
 for(let i=0;i<50;i++){
   let board;
   for(const args of cases){
     if(fn.prepare&&board!==args[0])fn.prepare(board=args[0]);
     sum+=(fn.fast||fn)(...args);
   }
 }
 return {ms:performance.now()-t,sum};
}
bench(jsScore);bench(wasm);
const js=[],rs=[];
for(let i=0;i<5;i++){
 const [a,b]=(i%2?[wasm,jsScore]:[jsScore,wasm]).map(bench);
 assert.equal(a.sum,b.sum);
 js.push((i%2?b:a).ms);rs.push((i%2?a:b).ms);
}
const median=a=>a.sort((x,y)=>x-y)[2];
console.log({cases:cases.length,n:cases.length*50,js:median(js),rust:median(rs)});
