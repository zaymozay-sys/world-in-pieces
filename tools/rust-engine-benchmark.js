// Compare exact ordered move sets using a lossless bit mask for each identical board.
// Rust and the optimized JS comparator use the same early-exit algorithm.
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {performance} = require('node:perf_hooks');
const Engine = require('../js/engine');
const count = Number(process.argv[2] || 10000);
const exe = process.argv[3] || './rust-engine-bench';
assert(Number.isInteger(count) && count >= 100 && count <= 100000);
let seed=294;
function rand(){seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;}
const data=Buffer.alloc(count*36);
for(let i=0;i<count;i++){
  const b=new Int8Array(36).fill(-1);
  for(let j=0;j<36;j++){
    if(i%4===1 && rand()<0.25)continue;
    if(i%4===2){b[j]=Math.floor(rand()*4);continue;}
    const options=[0,1,2,3].filter(t=>!Engine.makesLine(b,j,t));
    b[j]=options[Math.floor(rand()*options.length)];
  }
  if(i===0)b.fill(-1);
  if(i===1)b.fill(0);
  if(i===2){b.fill(-1);b[0]=0;b[1]=0;b[8]=0;}
  for(let j=0;j<36;j++)data[i*36+j]=b[j]+1;
}
function original(){
  const out=Buffer.alloc(count*9);
  for(let i=0;i<count;i++){
    const b=Int8Array.from(data.subarray(i*36,i*36+36),v=>v-1);
    for(const {a,b:z} of Engine.legalMoves(b)){const k=a*2+(z-a===6?1:0);out[i*9+(k>>3)]|=1<<(k&7);}
  }
  return out;
}
function hasLine(b){
  for(let r=0;r<6;r++)for(let c=0;c<6;c++){const a=r*6+c,t=b[a];if(!t)continue;if(c<4&&b[a+1]===t&&b[a+2]===t)return true;if(r<4&&b[a+6]===t&&b[a+12]===t)return true;}
  return false;
}
function optimized(){
  const out=Buffer.alloc(count*9), b=new Uint8Array(36);
  for(let i=0;i<count;i++){
    b.set(data.subarray(i*36,i*36+36));
    for(let a=0;a<36;a++)for(let d=0;d<2;d++){
      if(d===0?a%6===5:a>=30)continue;
      const z=a+(d===0?1:6), x=b[a], y=b[z];
      if(x===y)continue;
      b[a]=y;b[z]=x;
      if(hasLine(b)){const k=a*2+d;out[i*9+(k>>3)]|=1<<(k&7);}
      b[a]=x;b[z]=y;
    }
  }
  return out;
}
function measure(fn){const t=performance.now(),out=fn();return {out,ms:performance.now()-t};}
function native(){const t=performance.now();const r=spawnSync(exe,[],{input:data,maxBuffer:count*9+65536});assert.equal(r.status,0,String(r.error||r.stderr));const match=String(r.stderr).match(/kernel_ms=([\d.]+)/);assert(match);return {out:r.stdout,ms:performance.now()-t,kernelMs:Number(match[1])};}
const baseline=measure(original), fast=measure(optimized), rust=native();
assert(baseline.out.equals(fast.out),'optimized JS parity failed');
assert(baseline.out.equals(rust.out),'Rust parity failed');
const runs=[];
for(let i=0;i<3;i++){const a=measure(original),b=measure(optimized),c=native();assert(a.out.equals(b.out)&&a.out.equals(c.out)&&a.out.equals(baseline.out),'repeat parity failed');runs.push({originalMs:a.ms,optimizedJsMs:b.ms,rustTotalMs:c.ms,rustKernelMs:c.kernelMs});}
console.log(JSON.stringify({boards:count,seed:294,exactParity:true,runs},null,2));
