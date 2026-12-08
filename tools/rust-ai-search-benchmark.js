// Fixed-depth ranking benchmark of the real JS rankRoot function vs native Rust.
// No deadlines, random move selection, spell choice or production runtime changes.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createRequire}=require('node:module');
const {spawnSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
const Engine=require('../js/engine');
const count=Number(process.argv[2]||256), exe=process.argv[3]||'/tmp/rust-ai-search';
assert(Number.isInteger(count)&&count>=16&&count<=4096);
const aiPath=path.resolve(__dirname,'../js/ai.js');
const raw=fs.readFileSync(aiPath,'utf8');
const anchor='return { choose, settings, advise, layoutValue };';
assert.equal(raw.split(anchor).length,2);
const source=raw.replace(anchor,'return { rank: (typ,val,me,opp,level,depth) => rankRoot(typ,val,me,opp,depth,settings(level),Infinity,NORMAL) };');
function loadAI(engine){
  const m={exports:{}};
  new Function('Engine','module','require','performance',source)(engine,m,createRequire(aiPath),performance);
  return m.exports;
}
function hasLine(t){
  for(let a=0;a<36;a++){const c=t[a];if(c<0)continue;if(a%6<4&&t[a+1]===c&&t[a+2]===c)return true;if(a<24&&t[a+6]===c&&t[a+12]===c)return true;}
  return false;
}
function legalMoves(t){
  const moves=[];
  for(let a=0;a<36;a++)for(const b of [a%6<5?a+1:-1,a<30?a+6:-1]){
    if(b<0||t[a]===t[b])continue;
    [t[a],t[b]]=[t[b],t[a]];const ok=hasLine(t);[t[a],t[b]]=[t[b],t[a]];
    if(ok)moves.push({a,b});
  }
  return moves;
}
const baseline=loadAI(Engine), optimized=loadAI({...Engine,legalMoves});
let seed=294;
function rand(){seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;}
const boards=[],input=Buffer.alloc(count*76);
for(let i=0;i<count;i++){
  const t=new Int8Array(36).fill(-1),v=new Uint8Array(36);
  for(let j=0;j<36;j++){
    if(i%5===1&&rand()<0.25)continue;
    const opts=i%5===2?[0,1,2,3]:[0,1,2,3].filter(c=>!Engine.makesLine(t,j,c));
    t[j]=opts[Math.floor(rand()*opts.length)];const x=rand();v[j]=x<0.15?5:x<0.45?3:1;
  }
  if(i===0){t.fill(-1);v.fill(0);}
  if(i===1){t.fill(3);v.fill(5);}
  if(i===2){t.fill(-1);v.fill(0);for(const j of [0,1,8,9]){t[j]=3;v[j]=5;}}
  const level=[25,50,75,100][i%4],depth=1+i%4,me=20+Math.floor(rand()*180),opp=20+Math.floor(rand()*180);
  for(let j=0;j<36;j++){input[i*76+j]=t[j]+1;input[i*76+j+36]=v[j];}
  input[i*76+72]=level;input[i*76+73]=depth;input[i*76+74]=me;input[i*76+75]=opp;
  boards.push({t,v,level,depth,me,opp});
}
function js(ai){
  const start=performance.now();
  const result=boards.map(b=>ai.rank(b.t.slice(),b.v.slice(),b.me,b.opp,b.level,b.depth).map(x=>({a:x.m.a,b:x.m.b,v:x.v})));
  return {ms:performance.now()-start,result};
}
function rust(){
  const start=performance.now(),r=spawnSync(exe,[],{input,maxBuffer:count*601+65536}),ms=performance.now()-start;
  assert.equal(r.status,0,String(r.error||r.stderr));const match=String(r.stderr).match(/kernel_ms=([\d.]+)/);assert(match);
  const result=[];let offset=0;
  for(let i=0;i<count;i++){const n=r.stdout.readUInt8(offset++),ranked=[];for(let j=0;j<n;j++){ranked.push({a:r.stdout.readUInt8(offset),b:r.stdout.readUInt8(offset+1),v:r.stdout.readDoubleLE(offset+2)});offset+=10;}result.push(ranked);}
  assert.equal(offset,r.stdout.length);
  return {ms,kernelMs:Number(match[1]),result};
}
function parity(a,b){
  assert.equal(a.length,b.length);
  for(let i=0;i<a.length;i++){assert.equal(a[i].length,b[i].length,'rank count '+i);
    for(let j=0;j<a[i].length;j++){const x=a[i][j],y=b[i][j];assert.equal(x.a,y.a,'move a '+i+':'+j);assert.equal(x.b,y.b,'move b '+i+':'+j);assert(Math.abs(x.v-y.v)<1e-9,'score '+i+':'+j+' '+x.v+' vs '+y.v);}
  }
}
const warm=js(baseline),fast=js(optimized),native=rust();
parity(warm.result,fast.result);parity(warm.result,native.result);
const runs=[];
for(let i=0;i<3;i++){const a=js(baseline),b=js(optimized),c=rust();parity(warm.result,a.result);parity(a.result,b.result);parity(a.result,c.result);runs.push({originalMs:a.ms,optimizedJsMs:b.ms,rustTotalMs:c.ms,rustKernelMs:c.kernelMs});}
console.log(JSON.stringify({boards:count,depths:[1,2,3,4],seed:294,rankParity:true,scoreTolerance:1e-9,mode:'normal moves only, no spells or locks',runs},null,2));
