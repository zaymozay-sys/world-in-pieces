// Real Chromium, one JS/WASM boundary crossing per board, no production integration.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {launch}=require('./browser');
const Engine=require('../js/engine');
const count=1024;
let seed=294;
function rand(){seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;}
const boards=[];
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
  const magic=i%3===0;
  const locked=Array.from({length:36},(_,j)=>i%11===0|| (i%4===1&&((j+i)%7===0)) ? 1:0);
  const want=i%5===0?[0.25,0.7,1.5]:i%5===1?[1,-0.3,0.4]:i%5===2?[-1,-2,0]:[0,0,0];
  boards.push({t:Array.from(t),v:Array.from(v),level,depth,me:me+(i%4)/4,opp:opp+(i%7)/8,magic,locked,want});
}
const raw=fs.readFileSync(path.join(__dirname,'../js/ai.js'),'utf8');
const anchor='return { choose, settings, advise, layoutValue };';
assert.equal(raw.split(anchor).length,2);
const source=raw.replace(anchor,'return { rank: (typ,val,me,opp,level,depth,magic,want,locked) => { const cfg=settings(level); cfg.want=want.some(x=>x>0)?want:null; rootFilter=new Set(locked.flatMap((x,i)=>x?[i]:[])); return rankRoot(typ,val,me,opp,depth,cfg,Infinity,magic?MAGIC:NORMAL); } };');
const wasm=fs.readFileSync(process.argv[2]||'/tmp/rust-ai.wasm');
(async()=>{
  const browser=await launch();
  try {
    for(const mobile of [false,true]){
      const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:800},isMobile:mobile,hasTouch:mobile});
      try{
        const p=await ctx.newPage();
        await p.addScriptTag({content:fs.readFileSync(path.join(__dirname,'../js/engine.js'),'utf8')});
        await p.addScriptTag({content:source+'\nwindow.qaAI=AI;'});
        const result=await p.evaluate(async({boards,bytes})=>{
          const t0=performance.now();
          const {instance}=await WebAssembly.instantiate(Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)));
          const e=instance.exports,initMs=performance.now()-t0;
          const inp=e.input_ptr(),out=e.output_ptr();
          const prepared=boards.map(b=>({...b,t:Int8Array.from(b.t),v:Uint8Array.from(b.v)}));
          function js(b){return qaAI.rank(b.t.slice(),b.v.slice(),b.me,b.opp,b.level,b.depth,b.magic,b.want,b.locked).map(x=>[x.m.a,x.m.b,x.v]);}
          function rust(b){
            const input=new Uint8Array(e.memory.buffer,inp,152);
            for(let i=0;i<36;i++)input[i]=b.t[i]+1;
            input.set(b.v,36);input[72]=b.level;input[73]=b.depth;input[74]=b.magic?1:0;input[75]=0;
            const data=new DataView(e.memory.buffer,inp,152);
            data.setFloat64(76,b.me,true);data.setFloat64(84,b.opp,true);
            for(let i=0;i<3;i++)data.setFloat64(92+i*8,b.want[i],true);
            input.set(b.locked,116);
            const len=e.rank_record();if(len<1||len>601)throw Error('ABI length');
            // Refresh view after the call: allocator may grow linear memory.
            const view=new DataView(e.memory.buffer,out,len),n=view.getUint8(0);
            if(len!==1+n*10)throw Error('ABI count');
            const ranked=[];for(let j=0;j<n;j++){const k=1+j*10;ranked.push([view.getUint8(k),view.getUint8(k+1),view.getFloat64(k+2,true)]);}
            return ranked;
          }
          function measure(fn){const start=performance.now(),result=prepared.map(fn);return {ms:performance.now()-start,result};}
          function parity(a,b){if(a.length!==b.length)throw Error('board count');for(let i=0;i<a.length;i++){if(a[i].length!==b[i].length)throw Error('rank count '+i);for(let j=0;j<a[i].length;j++){const x=a[i][j],y=b[i][j];if(x[0]!==y[0]||x[1]!==y[1]||!Number.isFinite(y[2])||Math.abs(x[2]-y[2])>=1e-9)throw Error('rank mismatch '+i+':'+j);}}}
          const baseline=measure(js),warm=measure(rust);parity(baseline.result,warm.result);
          const runs=[];
          for(let i=0;i<3;i++){
            let a,b;if(i%2){b=measure(rust);a=measure(js);}else{a=measure(js);b=measure(rust);}
            parity(baseline.result,a.result);parity(a.result,b.result);
            runs.push({jsMs:a.ms,wasmMs:b.ms,speedup:a.ms/b.ms});
          }
          return {initMs,boards:prepared.length,magicCases:prepared.filter(b=>b.magic).length,lockedCases:prepared.filter(b=>b.locked.some(Boolean)).length,wantCases:prepared.filter(b=>b.want.some(x=>x>0)).length,rankParity:true,runs,memoryBytes:e.memory.buffer.byteLength};
        },{boards,bytes:wasm.toString('base64')});
        console.log(JSON.stringify({viewport:mobile?'mobile-emulated':'desktop',wasmBytes:wasm.length,...result},null,2));
      }finally{await ctx.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
